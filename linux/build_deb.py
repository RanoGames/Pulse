"""Build a pure Python Debian binary package on any host with Python 3.9+."""
import argparse
import gzip
import hashlib
import io
from pathlib import Path, PurePosixPath
import tarfile

HERE = Path(__file__).resolve().parent
VERSION = "0.1.1"
PKG = "pulse-track"


def archive(files):
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        # dpkg creates parents from explicit directory entries, in archive order.
        # Use POSIX paths even when the package is built on Windows.
        parents = {parent for name in files for parent in PurePosixPath(name).parents
                   if parent != PurePosixPath(".")}
        for parent in sorted(parents):
            entry = tarfile.TarInfo(f"./{parent}/")
            entry.type = tarfile.DIRTYPE
            entry.mode = 0o755
            entry.uid = entry.gid = 0
            entry.uname = entry.gname = "root"
            tar.addfile(entry)
        for path, (data, permissions) in sorted(files.items()):
            entry = tarfile.TarInfo("./" + path)
            entry.mode = permissions
            entry.size = len(data)
            entry.uid = entry.gid = 0
            entry.uname = entry.gname = "root"
            tar.addfile(entry, io.BytesIO(data))
    return gzip.compress(stream.getvalue(), mtime=0)


def member(name, data):
    header = f"{name + '/':<16}{0:<12}{0:<6}{0:<6}{'100644':<8}{len(data):<10}" + chr(96) + "\n"
    assert len(header) == 60
    return header.encode("ascii") + data + (b"\n" if len(data) % 2 else b"")


def text_file(name):
    return (HERE / name).read_text(encoding="utf-8").encode("utf-8")


def build(dest):
    launcher = b'#!/bin/sh\nexec /usr/bin/python3 -I -B /usr/lib/pulse-track/pulse-track.py\n'
    files = {
        "usr/bin/pulse-track": (launcher, 0o755),
        "usr/lib/pulse-track/pulse-track.py": (text_file("pulse-track.py"), 0o644),
        "usr/share/applications/pulse-track.desktop": (text_file("pulse-track.desktop"), 0o644),
    }
    for size in (192, 512):
        icon = HERE.parent / f"frontend/public/pulse-{size}.png"
        assert icon.read_bytes().startswith(b"\x89PNG")
        files[f"usr/share/icons/hicolor/{size}x{size}/apps/pulse-track.png"] = (icon.read_bytes(), 0o644)
    size = sum((len(data) + 1023) // 1024 for data, _ in files.values())
    control = f"""Package: {PKG}
Version: {VERSION}
Architecture: all
Maintainer: Pulse Track <support@pulse-track.ru>
Section: education
Priority: optional
Installed-Size: {size}
Depends: python3 (>= 3.8), python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1 (>= 2.40) | gir1.2-webkit2-4.0 (>= 2.40)
Homepage: https://pulse-track.ru/download/
Description: Pulse career and learning desktop client
 Study and practise with your existing Pulse account in a dedicated GTK
 window. Requires an internet connection and a system WebKitGTK runtime.
"""
    # Debian uses md5sums for locally installed files. The release digest is SHA-256.
    sums = "".join(f"{hashlib.md5(data, usedforsecurity=False).hexdigest()}  {name}\n"
                   for name, (data, _) in sorted(files.items()))
    meta = {"control": (control.encode(), 0o644), "md5sums": (sums.encode(), 0o644)}
    pkg = (b"!<arch>\n" + member("debian-binary", b"2.0\n")
           + member("control.tar.gz", archive(meta)) + member("data.tar.gz", archive(files)))
    dest.mkdir(parents=True, exist_ok=True)
    file = dest / f"{PKG}_{VERSION}_all.deb"
    digest = hashlib.sha256(pkg).hexdigest()
    with file.open("xb") as out:
        out.write(pkg)
    with file.with_suffix(".deb.sha256").open("xb") as out:
        out.write(f"{digest}  {file.name}\n".encode())
    print(file.name, len(pkg), digest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dest", type=Path)
    build(parser.parse_args().dest)
