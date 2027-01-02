import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from migration.compare_overrides import snapshot_path


CLI = Path(__file__).resolve().parents[3] / "migration/compare_overrides.py"


class SnapshotBoundariesTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.addCleanup(temporary.cleanup)
        self.workspace = Path(temporary.name)
        for name in ("old", "new", "child", "outside"):
            (self.workspace / name / "template").mkdir(parents=True)
        (self.workspace / "child/index.html").touch()
        (self.workspace / "outside/page.html").write_bytes(b"private fixture")

    def run_cli(self, old="old", cwd=None):
        return subprocess.run(
            [sys.executable, CLI, "--old", old, "--new", "new", "--child", "child"],
            cwd=cwd or self.workspace,
            capture_output=True,
            text=True,
        )

    def assert_rejected(self, old="old"):
        result = self.run_cli(old)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stdout, "")
        self.assertNotIn("private fixture", result.stderr)

    def test_only_package_sources_are_reported(self):
        child = self.workspace / "child"
        for name in ("vendor", "src/node_modules", "template/cache", "bin/dist",
                     "bin/generated", "build", "tests", ".hidden"):
            folder = child / name
            folder.mkdir(parents=True)
            (folder / "page.html").touch()
        for name in ("bin/init.js", "bin/init.min.js", "bin/app.bundle.js", "bin/bundle.js",
                     "bin/init.js.map", "template/page.html", "src/Listener.php",
                     "events.xml", "composer.json", "composer.lock", "notes.txt"):
            (child / name).touch()
        result = self.run_cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        paths = [json.loads(row)["path"] for row in result.stdout.splitlines()]
        self.assertEqual(paths, [
            "bin/init.js", "composer.json", "events.xml", "index.html",
            "src/Listener.php", "template/page.html",
        ])

    def test_rejects_redirected_root_and_parent_traversal(self):
        (self.workspace / "alias").symlink_to("outside")
        for old in ("alias", "alias/template", "old/../outside", "child", "child/template",
                    "/" + str(self.workspace / "child")):
            with self.subTest(old=old):
                self.assert_rejected(old)

    def test_rejects_hidden_root_components(self):
        (self.workspace / ".hidden/old").mkdir(parents=True)
        self.assert_rejected(".hidden/old")

    def test_report_contains_only_comparison_metadata(self):
        source = self.workspace / "child/index.html"
        source.write_bytes(b"private fixture")
        result = self.run_cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Missing child composer.json", result.stderr)
        self.assertEqual(json.loads(result.stdout), {
            "path": "index.html",
            "action": "check_loading",
            "reason": "child_only",
            "matches_target": False,
        })
        self.assertEqual(source.read_bytes(), b"private fixture")

    def test_absolute_snapshot_paths_under_system_temp_are_valid(self):
        for path in ("/tmp/snapshots/old", "/var/tmp/snapshots/old"):
            self.assertEqual(snapshot_path(path), Path(path))

    def test_relative_roots_inside_dependencies_are_rejected(self):
        dependency = self.workspace / "vendor"
        for name in ("old", "new", "child"):
            (dependency / name).mkdir(parents=True)
        result = self.run_cli(cwd=dependency)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stdout, "")

    def test_rejects_file_directory_and_hard_links(self):
        outside = self.workspace / "outside"
        link = self.workspace / "child/template/page.html"
        link.symlink_to(outside / "page.html")
        self.assert_rejected()
        link.unlink()
        link.symlink_to(outside, target_is_directory=True)
        self.assert_rejected()
        link.unlink()
        os.link(outside / "page.html", link)
        self.assert_rejected()

    def test_rejects_fifo_without_opening_it(self):
        os.mkfifo(self.workspace / "new/template/page.html")
        self.assert_rejected()
