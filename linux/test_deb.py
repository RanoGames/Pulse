"""Check the actual DEB without installing it. Run python3 -B linux/test_deb.py."""
import hashlib
import io
from pathlib import Path, PurePosixPath
import tarfile
import tempfile
import unittest

if __package__:
    from . import build_deb
else:
    import build_deb


class DebTest(unittest.TestCase):
    def read_member(self, stream, name):
        header = stream.read(60)
        self.assertEqual(header[:16].rstrip().rstrip(b"/"), name.encode())
        self.assertEqual(header[58:], b"`\n")
        size = int(header[48:58])
        content = stream.read(size)
        self.assertEqual(len(content), size)
        if size % 2:
            self.assertEqual(stream.read(1), b"\n")
        return content

    def test_installable_archive(self):
        with tempfile.TemporaryDirectory() as folder:
            dest = Path(folder)
            build_deb.build(dest)
            package, = dest.glob("*.deb")
            raw = package.read_bytes()
            checksum = package.with_suffix(".deb.sha256").read_text(encoding="ascii")
            self.assertEqual(checksum, f"{hashlib.sha256(raw).hexdigest()}  {package.name}\n")

        stream = io.BytesIO(raw)
        self.assertEqual(stream.read(8), b"!<arch>\n")
        self.assertEqual(self.read_member(stream, "debian-binary"), b"2.0\n")
        control = self.read_member(stream, "control.tar.gz")
        data = self.read_member(stream, "data.tar.gz")
        self.assertEqual(stream.read(), b"")

        # dpkg creates directories in archive order. tar.extractall would hide missing parents.
        dirs = {PurePosixPath(".")}
        sums = {}
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
            for entry in archive:
                path = PurePosixPath(entry.name)
                self.assertIn(path.parent, dirs, f"Missing parent before {path}")
                self.assertEqual((entry.uid, entry.gid), (0, 0), entry.name)
                if entry.isdir():
                    self.assertEqual(entry.mode, 0o755, entry.name)
                    dirs.add(path)
                else:
                    self.assertTrue(entry.isfile(), entry.name)
                    self.assertEqual(entry.mode, 0o755 if str(path) == "usr/bin/pulse-track" else 0o644, entry.name)
                    body = archive.extractfile(entry).read()
                    sums[str(path)] = hashlib.md5(body, usedforsecurity=False).hexdigest()
        self.assertSetEqual(set(sums), {
            "usr/bin/pulse-track", "usr/lib/pulse-track/pulse-track.py",
            "usr/share/applications/pulse-track.desktop",
            "usr/share/icons/hicolor/192x192/apps/pulse-track.png",
            "usr/share/icons/hicolor/512x512/apps/pulse-track.png",
        })
        with tarfile.open(fileobj=io.BytesIO(control), mode="r:gz") as archive:
            self.assertTrue(archive.getmember("./control").isfile())
            listed = archive.extractfile("./md5sums").read().decode().splitlines()
        self.assertCountEqual(listed, [f"{value}  {name}" for name, value in sums.items()])


if __name__ == "__main__":
    unittest.main()
