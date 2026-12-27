"""Offline regression for the recursive category menu's Smarty links."""
from html import escape
from pathlib import Path
import re
import unittest
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[2]
MENU = ROOT / "src/QUI/TemplateCologne/Controls/Menu/Categories.Menu.html"


class CategoryLinksTest(unittest.TestCase):
    def setUp(self):
        source = MENU.read_text(encoding="utf-8")
        loop = source.split("{foreach from=$children item=Child}", 1)[1]
        self.entry = loop.split("{/foreach}", 1)[0]

    def test_recursive_include_keeps_the_child_as_site(self):
        submenu = self.entry.split("</a>", 1)[1].strip()
        self.assertTrue(submenu.startswith("{if count($subChildren)}"))
        self.assertRegex(
            submenu,
            r'\{include file="`\$menuFile`"\s+Site=\$Child\s+'
            r'ActiveSite=\$ActiveSite\s+level=\$level\s*\}\s*\{/if\}',
        )

    def test_submenu_title_escapes_the_translated_category_name(self):
        submenu = self.entry.split("</a>", 1)[1].split("{include", 1)[0]
        self.assertRegex(
            submenu,
            r'\{locale group="quiqqer/template-cologne" var="categoryMenu\.button\.nextCat\.title"\s+'
            r"assign=nextCategoryTitle title=\$Child->getAttribute\('title'\)\}",
        )
        label = 'Kategorien von A" data-extra="B & <C> anzeigen'
        icon = submenu[submenu.index("<span"):]
        icon = ET.fromstring(icon.replace("{$nextCategoryTitle|escape:'html'}", escape(label)))
        self.assertEqual(set(icon.attrib), {"class", "title"})
        self.assertEqual(icon.get("title"), label)

    def render_link(self, url, has_children, title, short):
        # Substitute only the expressions in one category entry with a description.
        fragment = self.entry.split("{assign var=subChildren value=$Child->getNavigation()}", 1)[1]
        fragment = fragment.split("</a>", 1)[0]
        capture = re.compile(r"\{capture assign=(\w+)\}\{url site=\$Child\}\{/capture\}")
        names = capture.findall(fragment.split("<a ", 1)[0])
        self.assertEqual(len(names), 1, "Capture the current child's URL once before its link")
        fragment = capture.sub("", fragment)
        self.assertNotIn("{", fragment.split("<a ", 1)[0], "URL capture must run for every child")
        fragment = fragment.replace(
            "{if count($subChildren)}categories-menu-list-entry-link__hasChildren{/if}",
            "categories-menu-list-entry-link__hasChildren" if has_children else "",
        )
        fragment = fragment.replace("{if $Child->getAttribute('short') && $showDesc}", "")
        fragment = fragment.replace("{/if}", "", 1)
        fragment = fragment.replace("{$Child->getAttribute('title')|escape:'html'}", escape(title))
        fragment = fragment.replace("{$Child->getAttribute('short')|escape:'html'}", escape(short))
        fragment = fragment.replace("{$" + names[0] + "|escape:'html'}", escape(url, quote=True))
        return ET.fromstring(fragment + "</a></li>")

    def test_each_level_and_sibling_preserves_its_own_url(self):
        tree = [
            ("/parent?a=1&b=2", [
                ("""/child?name='A'&q=" data-extra="bad""", [
                    ('/leaf?value="><script>alert(1)</script>', []),
                ]),
                ("/sibling?literal=&amp;&tag=<b>", []),
            ]),
            ("/next", []),
        ]
        title = 'Category "A" & <b>sale</b>'
        short = "A & B <script>alert(1)</script>"

        def check_level(children):
            for url, nested in children:
                with self.subTest(url=url):
                    item = self.render_link(url, bool(nested), title, short)
                    self.assertEqual([node.tag for node in item.iter()], ["li", "a", "span", "p"])
                    link = item.find("a")
                    self.assertEqual(set(link.attrib), {"href", "class", "title"})
                    classes = link.get("class").split()
                    self.assertIn("categories-menu-list-entry-link", classes)
                    self.assertEqual("categories-menu-list-entry-link__hasChildren" in classes, bool(nested))
                    self.assertEqual(link.get("href"), url)
                    self.assertEqual(link.get("title"), title)
                    self.assertEqual(link.findtext("span").strip(), title)
                    self.assertEqual(link.findtext("p").strip(), short)
                check_level(nested)

        check_level(tree)


if __name__ == "__main__":
    unittest.main()
