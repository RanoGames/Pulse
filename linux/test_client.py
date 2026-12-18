"""Run with python3 -B linux/test_client.py on a builder without GTK."""

import importlib.util
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("pulse_track", Path(__file__).with_name("pulse-track.py"))
client = importlib.util.module_from_spec(spec)
spec.loader.exec_module(client)


class ClientTest(unittest.TestCase):
    def test_pulse_routes(self):
        for url in (client.HOME, "https://pulse-track.ru/hr", "https://pulse-track.ru:443/?hr-demo=1",
                    "https://PULSE-TRACK.RU/профиль", "blob:https://pulse-track.ru/123"):
            with self.subTest(url=url):
                self.assertEqual(client.route(url), "internal")
        self.assertEqual(client.route("about:blank"), "block")
        self.assertEqual(client.route("about:blank", allow_blank=True), "internal")

    def test_external_links_require_click(self):
        for url in ("http://example.org", "https://example.org/docs", "https://pulse-track.ru.example.org/"):
            with self.subTest(url=url):
                self.assertEqual(client.route(url), "block")
                self.assertEqual(client.route(url, gesture=True, redirect=True), "block")
                self.assertEqual(client.route(url, gesture=True), "browser")

    def test_reject_invalid_uris_and_untrusted_schemes(self):
        for url in ("", None, "file:///tmp/test", "javascript:void(0)", "data:text/plain,foo",
                    "http://pulse-track.ru", "https://pulse-track.ru:555", "https://[",
                    "https://pulse-track.ru@example.org", "https://user@pulse-track.ru/",
                    "blob:https://pulse-track.ru.example.org/123", "https://a\\b.org",
                    "https://pulse-track.ru/\n", "https://example.org:90000/"):
            with self.subTest(url=url):
                self.assertEqual(client.route(url, gesture=True, allow_blank=True), "block")

    def test_download_uses_filename_only(self):
        self.assertEqual(client.save_name("../../план.pdf"), "план.pdf")
        self.assertEqual(client.save_name("..\\pulse.ics"), "pulse.ics")
        self.assertEqual(client.save_name(".hidden.csv"), "hidden.csv")
        self.assertEqual(client.save_name("abc\u202edef.txt"), "abcdef.txt")
        for value in (None, " ", "../", ".", "a" * 250):
            self.assertEqual(client.save_name(value), "Pulse")

    def test_microphone_eligibility(self):
        audio = SimpleNamespace(is_for_audio_device=True, is_for_video_device=False)
        self.assertTrue(client.microphone_only(client.HOME, audio))
        for url in ("https://example.org/", "about:blank", "blob:https://pulse-track.ru/file", None):
            self.assertFalse(client.microphone_only(url, audio))
        audio.is_for_video_device = True
        self.assertFalse(client.microphone_only(client.HOME, audio))
        audio.is_for_video_device = False
        audio.is_for_display_device = True
        self.assertFalse(client.microphone_only(client.HOME, audio))

    def test_permission_requires_confirmation_and_same_origin(self):
        class Request:
            props = SimpleNamespace(is_for_audio_device=True, is_for_video_device=False)

            def __init__(self):
                self.allow = Mock()
                self.deny = Mock()

        window = client.PulseWindow.__new__(client.PulseWindow)
        window.window = Mock()
        window.window.is_active.return_value = True
        web = Mock()
        with patch.object(client, "WebKit2", SimpleNamespace(UserMediaPermissionRequest=Request), create=True), \
                patch.object(client, "message") as confirm:
            for answer, after, allowed in ((False, client.HOME, False), (True, "https://example.org", False),
                                           (True, client.HOME, True)):
                request = Request()
                web.get_uri.side_effect = [client.HOME, after]
                confirm.return_value = answer
                window.request_permission(web, request)
                self.assertEqual(request.allow.called, allowed)
                self.assertEqual(request.deny.called, not allowed)


if __name__ == "__main__":
    unittest.main()
