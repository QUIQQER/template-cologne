"""Verify local runtime references against the package export."""
from pathlib import Path
import re
import unittest
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parents[2]
EXCLUDED = {
    line.split()[0].lstrip("/")
    for line in (ROOT / ".gitattributes").read_text().splitlines()
    if line.split()[1:] == ["export-ignore"]
}


def references(source):
    content = (ROOT / source).read_text(encoding="utf-8")
    if source == Path("site.xml"):
        for layout in ElementTree.fromstring(content).findall("./site/layouts/layout"):
            yield Path(layout.attrib["type"] + ".html")
            yield Path(layout.attrib["image"])

    if source.suffix == ".css":
        content = re.sub(r"/\*.*?\*/", "", content, flags=re.S)
        for url in re.findall(r"""(?:url\(\s*|@import\s+)['"]?([^'"\s)]+)""", content):
            if not url.startswith(("/", "#")) and ":" not in url:
                yield source.parent / re.split(r"[?#]", url)[0]

    for path in re.findall(r"""(?:dirname\(__FILE__\)|__DIR__)\s*\.\s*['"]/([^'"]+)""", content):
        yield source.parent / path
    for path in re.findall(r"""\binclude\s+['"]([^'"]+)""", content):
        yield source.parent / path
    for path in re.findall(r"""\{(?:fetch|include)\s+(?:template|file)=['"]([\w./-]+)['"]""", content):
        yield source.parent / path if path.startswith("./") else Path(path)
    for path in re.findall(r"""(?:getTemplateUrl\(\s*['"]|quiqqer/template-cologne/)(bin/[\w./-]+)""", content):
        target = Path(path)
        yield target.with_suffix(".js") if not target.suffix and path.startswith("bin/javascript/") else target


class PackageReferences(unittest.TestCase):
    def test_local_references_are_shipped(self):
        shipped = {
            path.relative_to(ROOT)
            for entry in ROOT.iterdir()
            if not entry.name.startswith(".") and entry.name not in EXCLUDED
            for path in (entry.rglob("*") if entry.is_dir() else [entry])
            if path.is_file()
        }
        checked = set()
        for source in sorted(shipped):
            if source.suffix not in {".html", ".php", ".xml", ".css", ".js"}:
                continue
            for target in references(source):
                resolved = (ROOT / target).resolve().relative_to(ROOT)
                checked.add(resolved)
                with self.subTest(source=source, target=resolved):
                    self.assertTrue(resolved in shipped, f"{source} references missing {resolved}")
        self.assertTrue(checked)


if __name__ == "__main__":
    unittest.main()
