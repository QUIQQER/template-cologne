import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


CLI = Path(__file__).resolve().parents[3] / "migration/compare_overrides.py"


class CompareOverridesTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.addCleanup(temporary.cleanup)
        self.old, self.new, self.child = [
            Path(temporary.name, name) for name in ("old", "new", "child")
        ]
        for root in (self.old, self.new, self.child):
            (root / "template").mkdir(parents=True)

    def invoke(self, *base):
        return subprocess.run(
            [sys.executable, CLI, *base, "--new", self.new, "--child", self.child],
            cwd=self.child,
            capture_output=True,
            text=True,
        )

    def test_comparison_matrix(self):
        cases = [
            ("unchanged", b"a", b"a", b"a", "try_inheritance"),
            ("copied", b"a", b"b", b"a", "try_inheritance"),
            ("custom", b"a", b"a", b"b", "keep_customization"),
            ("conflict", b"a", b"b", b"c", "manual_review"),
            ("converged", b"a", b"b", b"b", "manual_review"),
            ("local", None, None, b"", "check_loading"),
            ("added", None, b"a", b"a", "manual_review"),
            ("removed", b"a", None, b"a", "manual_review"),
            ("binary", b"\xff", b"\xff", b"\x00", "keep_customization"),
        ]
        expected = {}
        for name, old, new, child, action in cases:
            path = f"template/{name}.html"
            for root, data in zip((self.old, self.new, self.child), (old, new, child)):
                if data is not None:
                    (root / path).write_bytes(data)
            expected[path] = (action, new == child)

        (self.new / "parent.html").touch()
        result = self.invoke("--old", self.old)
        self.assertEqual(result.returncode, 0, result.stderr)
        rows = [json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual([row["path"] for row in rows], sorted(expected))
        for row in rows:
            self.assertEqual((row["action"], row["matches_target"]), expected[row["path"]])
        self.assertEqual((self.child / "template/custom.html").read_bytes(), b"b")

    def test_unknown_base_requires_review_even_for_matching_or_unique_files(self):
        (self.child / "local.html").touch()
        (self.child / "same.html").touch()
        (self.new / "same.html").touch()
        result = self.invoke("--unknown-base")
        self.assertEqual(result.returncode, 0, result.stderr)
        rows = [json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual(len(rows), 2)
        for row in rows:
            self.assertEqual(row["action"], "manual_review")
            self.assertEqual(row["reason"], "unknown_base")

    def test_parent_requirement_is_checked_independently_of_file_equality(self):
        manifest = self.child / "composer.json"
        for constraint, expected in (
            ("^2", "excludes_3x"),
            ("^2.24", "excludes_3x"),
            ("^3", "allows_3x"),
            ("^3.0.0", "allows_3x"),
            ("^3.2", "manual_review"),
            ("^2 || ^3", "manual_review"),
            ("dev-next-3.x", "manual_review"),
            ("*", "manual_review"),
            (None, "invalid_parent_constraint"),
        ):
            with self.subTest(constraint=constraint):
                data = json.dumps({
                    "name": "quiqqer/template-cologne",
                    "require": {"quiqqer/template-cologne": constraint},
                })
                for root in (self.old, self.new, self.child):
                    (root / "composer.json").write_text(data)
                result = self.invoke("--old", self.old)
                self.assertEqual(result.returncode, 0, result.stderr)
                row = json.loads(result.stdout)
                self.assertEqual(row["action"], "manual_review")
                self.assertEqual(row["parent_check"], expected)
                self.assertTrue(row["matches_target"])
                self.assertEqual(manifest.read_text(), data)

    def test_unknown_base_reports_manifest_problems_without_echoing_content(self):
        for data, expected in (
            (b'{"require-dev":{"quiqqer/template-cologne":"^3"}}', "missing_parent_requirement"),
            (b'{"require":{"other/template":"^3"}}', "missing_parent_requirement"),
            (b'{"require":[]}', "invalid_child_manifest"),
            (b'{"require":{},"require":{}}', "invalid_child_manifest"),
            (b'private fixture', "invalid_child_manifest"),
            (b'\xff', "invalid_child_manifest"),
        ):
            with self.subTest(data=data):
                (self.child / "composer.json").write_bytes(data)
                result = self.invoke("--unknown-base")
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertNotIn("private fixture", result.stdout + result.stderr)
                row = json.loads(result.stdout)
                self.assertEqual(row["reason"], "unknown_base")
                self.assertEqual(row["parent_check"], expected)

    def test_nonstandard_json_numbers_prevent_positive_parent_checks(self):
        child = self.child / "composer.json"
        target = self.new / "composer.json"
        manifests = {
            child: {"require": {"quiqqer/template-cologne": "^3"}},
            target: {"name": "quiqqer/template-cologne"},
        }
        for path, expected in (
            (child, "invalid_child_manifest"),
            (target, "unverified_parent_package"),
        ):
            for token in ("NaN", "Infinity", "-Infinity"):
                with self.subTest(path=path, token=token):
                    for file, data in manifests.items():
                        payload = data.copy()
                        if file == path:
                            payload["extra"] = float(token)
                        file.write_text(json.dumps(payload))
                    result = self.invoke("--unknown-base")
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertEqual(json.loads(result.stdout)["parent_check"], expected)

    def test_wrong_parent_snapshot_prevents_positive_result(self):
        (self.child / "composer.json").write_text(
            '{"require":{"quiqqer/template-cologne":"^3"}}'
        )
        for root in (self.old, self.new):
            manifest = root / "composer.json"
            manifest.write_text('{"name":"other/template"}')
            result = self.invoke("--old", self.old)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(result.stdout)["parent_check"], "unverified_parent_package")
            manifest.unlink()

    def test_empty_parent_argument_cannot_select_current_child_directory(self):
        (self.child / "header.html").write_bytes(b"custom")
        (self.new / "header.html").write_bytes(b"target")
        result = self.invoke("--old", "")
        self.assertEqual(result.returncode, 2, result.stdout)
        self.assertEqual(result.stdout, "")

    def test_invalid_inputs_fail_without_partial_output(self):
        (self.child / "valid.html").touch()
        for base in ((), ("--old", self.old / "missing"), ("--old", self.old, "--unknown-base")):
            result = self.invoke(*base)
            self.assertEqual(result.returncode, 2)
            self.assertEqual(result.stdout, "")
        (self.child / "link").symlink_to(self.old)
        result = self.invoke("--old", self.old)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stdout, "")
