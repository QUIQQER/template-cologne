import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class VerifyRollbackTest(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.addCleanup(workspace.cleanup)
        self.child = Path(workspace.name) / "child"
        (self.child / "template").mkdir(parents=True)
        (self.child / "template/page.html").write_bytes(b"original\r\n")
        (self.child / "index.html").touch()
        (self.child / "ignored.txt").touch()

    def run_cli(self, mode, baseline=b"", expected=0):
        result = subprocess.run(
            [sys.executable, "-B", "-m", "migration.verify_rollback", mode, self.child],
            cwd=Path(__file__).resolve().parents[3],
            input=baseline,
            capture_output=True,
        )
        self.assertEqual(result.returncode, expected, result.stderr)
        return result.stdout

    def test_reproducible_baseline_across_directories(self):
        baseline = self.run_cli("record")
        self.assertEqual(json.loads(baseline), {
            "index.html": hashlib.sha256(b"").hexdigest(),
            "template/page.html": hashlib.sha256(b"original\r\n").hexdigest(),
        })
        self.child = self.child.rename(self.child.with_name("restored"))
        self.assertEqual(self.run_cli("record"), baseline)
        self.assertEqual(json.loads(self.run_cli("verify", baseline)), {
            "matches": True,
            "differences": [],
        })

    def test_reports_changed_missing_and_added_files_without_writing(self):
        baseline = self.run_cli("record")
        page = self.child / "template/page.html"
        page.write_bytes(b"original\n")
        (self.child / "index.html").unlink()
        (self.child / "extra.css").touch()
        current = self.run_cli("record")
        report = json.loads(self.run_cli("verify", baseline, expected=1))
        self.assertFalse(report["matches"])
        self.assertEqual(report["differences"], [
            {
                "path": "extra.css",
                "status": "added",
                "before": None,
                "after": hashlib.sha256(b"").hexdigest(),
            },
            {
                "path": "index.html",
                "status": "missing",
                "before": hashlib.sha256(b"").hexdigest(),
                "after": None,
            },
            {
                "path": "template/page.html",
                "status": "changed",
                "before": json.loads(baseline)["template/page.html"],
                "after": hashlib.sha256(b"original\n").hexdigest(),
            },
        ])
        self.assertEqual(page.read_bytes(), b"original\n")
        self.assertEqual(self.run_cli("record"), current)

    def test_invalid_baselines_fail_without_report(self):
        digest = hashlib.sha256(b"").hexdigest()
        duplicate = f'{{"a":"{digest}","a":"{digest}"}}'.encode()
        for data in (b"", b"{}", b"[]", duplicate, b'{"a":"bad"}'):
            with self.subTest(data=data):
                self.assertEqual(self.run_cli("verify", data, expected=2), b"")

    def test_rejects_baseline_paths_outside_file_selection(self):
        baseline = json.loads(self.run_cli("record"))
        for path in ("src/Vendor/page.html", "ignored.txt", "bundle.js", "src/composer.json"):
            with self.subTest(path=path):
                data = json.dumps({**baseline, path: baseline["index.html"]}).encode()
                self.assertEqual(self.run_cli("verify", data, expected=2), b"")

    def test_rejects_links_without_partial_output(self):
        baseline = self.run_cli("record")
        (self.child / "link.html").symlink_to("index.html")
        self.assertEqual(self.run_cli("record", expected=2), b"")
        self.assertEqual(self.run_cli("verify", baseline, expected=2), b"")
