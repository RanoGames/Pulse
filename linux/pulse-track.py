#!/usr/bin/python3
"""Pulse desktop client for Ubuntu and Linux Mint."""

import sys
from urllib.parse import urlsplit

HOME = "https://pulse-track.ru/?desktop=linux"


def route(uri, gesture=False, redirect=False, allow_blank=False):
    """Only the live Pulse origin can render a document inside the client."""
    if uri == "about:blank" and allow_blank:
        return "internal"
    if not uri or "\\" in uri or any(c.isspace() or not c.isprintable() for c in uri):
        return "block"
    if uri.startswith("blob:https://pulse-track.ru/"):
        return "internal"
    try:
        target = urlsplit(uri)
        if (target.scheme not in ("http", "https") or not target.hostname
                or target.username is not None or target.port == 0):
            return "block"
    except ValueError:
        return "block"
    if target.scheme == "https" and target.netloc.lower() in ("pulse-track.ru", "pulse-track.ru:443"):
        return "internal"
    if gesture and not redirect and target.hostname != "pulse-track.ru":
        return "browser"
    return "block"


def save_name(suggested):
    # The server may suggest a filename, never a path or a hidden file.
    name = (suggested or "").replace("\\", "/").rsplit("/", 1)[-1]
    name = "".join(c for c in name if c.isprintable()).strip(" .")
    return name if name and len(name.encode("utf-8")) <= 240 else "Pulse"


def microphone_only(uri, props):
    return (route(uri) == "internal" and uri.startswith("https://")
            and props.is_for_audio_device and not props.is_for_video_device
            and not getattr(props, "is_for_display_device", False))


def message(parent, text, question=False):
    dialog = Gtk.MessageDialog(
        transient_for=parent, modal=True, destroy_with_parent=True,
        message_type=Gtk.MessageType.QUESTION if question else Gtk.MessageType.ERROR,
        buttons=Gtk.ButtonsType.NONE if question else Gtk.ButtonsType.CLOSE, text=text)
    if question:
        dialog.add_button("Запретить", Gtk.ResponseType.CANCEL)
        dialog.add_button("Разрешить", Gtk.ResponseType.YES)
        dialog.set_default_response(Gtk.ResponseType.CANCEL)
    try:
        return dialog.run() == Gtk.ResponseType.YES
    finally:
        dialog.destroy()


def choose_destination(download, suggested, parent):
    chooser = Gtk.FileChooserNative.new(
        "Сохранить файл", parent, Gtk.FileChooserAction.SAVE, "Сохранить", "Отмена")
    chooser.set_local_only(True)
    chooser.set_do_overwrite_confirmation(True)
    folder = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD)
    if folder:
        chooser.set_current_folder(folder)
    chooser.set_current_name(save_name(suggested))
    try:
        target = chooser.get_uri() if chooser.run() == Gtk.ResponseType.ACCEPT else None
        if target and target.startswith("file://"):
            download.connect("failed", lambda *_: message(parent, "Не удалось сохранить файл."))
            download.set_allow_overwrite(True)  # GTK confirms replacement in the save dialog.
            download.set_destination(target)
        else:
            download.cancel()
    finally:
        chooser.destroy()
    return True


def download_started(context, download):
    view = download.get_web_view()
    if view is None or route(download.get_request().get_uri()) != "internal":
        download.cancel()
        return
    download.connect("decide-destination", choose_destination, view.get_toplevel())


class PulseWindow:
    def __init__(self, app, opener=None):
        self.app = app
        self.popup = opener is not None
        self.retry_uri = HOME
        self.window = Gtk.ApplicationWindow(application=app, title="Пульс")
        display = self.window.get_display()
        monitor = display.get_primary_monitor() or display.get_monitor(0)
        if monitor:
            area = monitor.get_workarea()
            self.window.set_default_size(min(1320, int(area.width * .94)), min(850, int(area.height * .91)))

        header = Gtk.HeaderBar(title="Пульс", show_close_button=True)
        self.window.set_titlebar(header)
        self.back = self.button("go-previous-symbolic", "Назад (Alt+←)", self.go_back)
        self.back.set_sensitive(False)
        header.pack_start(self.back)
        header.pack_start(self.button("view-refresh-symbolic", "Обновить (F5)", self.refresh))
        self.window.connect("key-press-event", self.key_pressed)

        if self.popup:
            # The HR demo uses window.open('about:blank') to pass a single-use student session.
            self.web = WebKit2.WebView.new_with_related_view(opener)
            self.web.connect("ready-to-show", lambda *_: self.window.show_all())
            self.web.connect("close", lambda *_: self.window.destroy())
        else:
            self.web = WebKit2.WebView.new()
            settings = self.web.get_settings()
            settings.set_enable_webgl(True)
            settings.set_enable_media_stream(True)
            settings.set_javascript_can_open_windows_automatically(False)
        self.web.connect("create", self.create_window)
        self.web.connect("decide-policy", self.decide_policy)
        self.web.connect("permission-request", self.request_permission)
        self.web.connect("load-changed", self.load_changed)
        self.web.connect("load-failed", self.load_failed)
        self.web.connect("web-process-terminated", lambda *_: self.show_error("Окно Пульса закрылось."))
        self.web.get_back_forward_list().connect("changed", self.update_back)
        # WebKit's native run-file-chooser supports single and multiple uploads.
        self.stack = Gtk.Stack()
        self.window.add(self.stack)
        self.stack.add_named(self.web, "web")
        panel = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=18,
                        halign=Gtk.Align.CENTER, valign=Gtk.Align.CENTER, margin=18)
        panel.add(Gtk.Image.new_from_icon_name("pulse-track", Gtk.IconSize.DIALOG))
        self.reason = Gtk.Label(wrap=True, justify=Gtk.Justification.CENTER)
        panel.add(self.reason)
        retry = Gtk.Button(label="Повторить", halign=Gtk.Align.CENTER)
        retry.get_style_context().add_class("suggested-action")
        retry.connect("clicked", self.refresh)
        panel.add(retry)
        self.stack.add_named(panel, "error")
        self.stack.set_visible_child_name("web")
        if not self.popup:
            self.window.show_all()
            self.web.load_uri(HOME)

    @staticmethod
    def button(icon, hint, callback):
        button = Gtk.Button.new_from_icon_name(icon, Gtk.IconSize.BUTTON)
        button.set_tooltip_text(hint)
        button.get_accessible().set_name(hint)
        button.connect("clicked", callback)
        return button

    def go_back(self, *_):
        if self.web.can_go_back():
            self.web.go_back()

    def update_back(self, *_):
        self.back.set_sensitive(self.web.can_go_back())

    def refresh(self, *_):
        if self.stack.get_visible_child_name() == "error":
            self.web.load_uri(self.retry_uri)
        else:
            self.web.reload()

    def key_pressed(self, window, event):
        if event.keyval == Gdk.KEY_F5 or (event.state & Gdk.ModifierType.CONTROL_MASK
                                         and event.keyval in (Gdk.KEY_r, Gdk.KEY_R)):
            self.refresh()
        elif event.state & Gdk.ModifierType.MOD1_MASK and event.keyval == Gdk.KEY_Left:
            self.go_back()
        else:
            return False
        return True

    def allow_action(self, action, new_window):
        if new_window and not action.is_user_gesture():
            return False
        uri = action.get_request().get_uri()
        mode = route(uri, action.is_user_gesture(), action.is_redirect(), new_window or self.popup)
        if mode == "browser":
            try:
                Gtk.show_uri_on_window(self.window, uri, Gdk.CURRENT_TIME)
            except GLib.Error:
                message(self.window, "Не удалось открыть ссылку. Проверь браузер по умолчанию.")
        return mode == "internal"

    def create_window(self, web, action):
        if self.allow_action(action, True):
            return PulseWindow(self.app, web).web
        return None

    def decide_policy(self, web, decision, kind):
        policy = WebKit2.PolicyDecisionType
        if kind in (policy.NAVIGATION_ACTION, policy.NEW_WINDOW_ACTION):
            if not self.allow_action(decision.get_navigation_action(), kind == policy.NEW_WINDOW_ACTION):
                decision.ignore()
                return True
        elif kind == policy.RESPONSE and decision.is_main_frame_main_resource():
            response = decision.get_response()
            if response.get_status_code() >= 500:
                decision.ignore()
                self.show_error("Сервис временно недоступен. Попробуй ещё раз.")
                return True
            if not decision.is_mime_type_supported():
                decision.download()
                return True
        return False

    def request_permission(self, web, request):
        if (isinstance(request, WebKit2.UserMediaPermissionRequest)
                and microphone_only(web.get_uri(), request.props)
                and self.window.is_active()
                and message(self.window, "Разрешить сайту pulse-track.ru использовать микрофон?", True)
                and microphone_only(web.get_uri(), request.props)):
            request.allow()
        else:
            request.deny()
        return True

    def show_error(self, reason):
        self.reason.set_text(reason)
        self.stack.set_visible_child_name("error")

    def load_changed(self, web, event):
        if event == WebKit2.LoadEvent.STARTED:
            uri = web.get_uri()
            if route(uri) == "internal" and uri.startswith("https://"):
                self.retry_uri = uri
            self.stack.set_visible_child_name("web")

    def load_failed(self, web, event, uri, error):
        # Cancellations and links converted to downloads are not connection errors.
        policy = WebKit2.PolicyError
        network = WebKit2.NetworkError
        if (error.matches(network.quark(), network.CANCELLED)
                or error.matches(policy.quark(), policy.FRAME_LOAD_INTERRUPTED_BY_POLICY_CHANGE)):
            return True
        if route(uri) == "internal" and uri.startswith("https://"):
            self.retry_uri = uri
        self.show_error("Не удалось открыть Пульс. Проверь подключение к интернету.")
        return True


def activate(app):
    window = app.get_active_window()
    if window:
        window.present()
    else:
        PulseWindow(app)


def main():
    # Keep URI and filename policy tests runnable on builders without a graphical session.
    global Gdk, GLib, Gtk, WebKit2
    import gi
    gi.require_version("Gtk", "3.0")
    gi.require_version("Gdk", "3.0")
    try:
        gi.require_version("WebKit2", "4.1")
    except ValueError:
        gi.require_version("WebKit2", "4.0")
    from gi.repository import Gdk, GLib, Gtk, WebKit2

    GLib.set_prgname("pulse-track")
    GLib.set_application_name("Пульс")
    Gdk.set_program_class("pulse-track")
    Gtk.Window.set_default_icon_name("pulse-track")
    context = WebKit2.WebContext.get_default()
    context.set_sandbox_enabled(True)
    context.connect("download-started", download_started)
    app = Gtk.Application(application_id="ru.pulsetrack.Pulse")
    app.connect("activate", activate)
    return app.run([sys.argv[0]])


def display_start_error():
    # WebKit's subprocess launcher can terminate the client before a page exists,
    # for example when the desktop policy refuses its sandbox. Keep that policy.
    import gi
    gi.require_version("Gtk", "3.0")
    from gi.repository import Gtk, Gdk, GLib
    dialog = Gtk.MessageDialog(
        modal=True, message_type=Gtk.MessageType.WARNING, buttons=Gtk.ButtonsType.NONE,
        text="Не удалось запустить окно Пульса")
    dialog.format_secondary_text(
        "Проверь системные пакеты WebKitGTK и доступность его песочницы. "
        "Можно продолжить в обычном браузере с тем же логином.")
    dialog.add_button("Закрыть", Gtk.ResponseType.CANCEL)
    dialog.add_button("Открыть в браузере", Gtk.ResponseType.ACCEPT)
    try:
        if dialog.run() == Gtk.ResponseType.ACCEPT:
            Gtk.show_uri_on_window(dialog, "https://pulse-track.ru/", Gdk.CURRENT_TIME)
    except GLib.Error as error:
        print(error, file=sys.stderr)
    finally:
        dialog.destroy()
    return 1


def launch():
    import subprocess
    if sys.argv[1:] == ["--client"]:
        return main()
    child = subprocess.run([sys.executable, "-I", "-B", __file__, "--client"])
    return 0 if child.returncode == 0 else display_start_error()


if __name__ == "__main__":
    sys.exit(launch())
