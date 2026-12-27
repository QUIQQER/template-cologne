"""Offline regression for Cologne's FAQ text, links and editorial output."""
from html import escape
from pathlib import Path
import re
import unittest
import xml.etree.ElementTree as ET


FAQ = Path(__file__).resolve().parents[2] / "quiqqer/faq/types"
CATEGORY = (FAQ / "category.html").read_text(encoding="utf-8")
LIST = (FAQ / "list.html").read_text(encoding="utf-8")
SPECIAL = """'A' & &amp; <b>Text</b> " data-extra="bad"><script>alert(1)</script>"""
SITE_URL = "/site?q=1&name=" + SPECIAL
CATEGORY_URL = "/category?q=2&name=" + SPECIAL
CHILD_URL = "/child?q=3&name=" + SPECIAL


class FaqOutputTest(unittest.TestCase):
    def render_opening_tags(self, source, faq_id):
        # Substitute URL captures in document order, without running a Smarty engine.
        values = {"Site": SITE_URL, "Category": CATEGORY_URL, "Faq": CHILD_URL}
        outputs = {"$Faq->getId()": faq_id}
        capture = r"\{capture assign=(\w+)\}\{url site=\$(\w+)\}\{/capture\}"
        opening = r'<(a|article)\s+.*?">'
        for match in re.finditer(capture + "|" + opening, source, re.DOTALL):
            name, site, tag = match.groups()
            if name:
                outputs["$" + name] = values[site]
                continue
            markup = match[0]
            for variable, value in outputs.items():
                markup = markup.replace("{" + variable + "|escape:'html'}", escape(value))
            self.assertNotIn("{", markup)
            node = ET.fromstring(markup + f"</{tag}>")
            self.assertEqual(len(node), 0)
            yield node

    def test_links_and_matching_fragment_targets(self):
        for faq_id in ("42", "7" + SPECIAL):
            with self.subTest(faq_id=faq_id):
                target = "faq" + faq_id
                nav, entry, top = self.render_opening_tags(CATEGORY, faq_id)
                self.assertEqual(nav.attrib, {"href": SITE_URL + "#" + target})
                self.assertEqual(entry.attrib, {"id": target, "class": "quiqqer-faq__entry"})
                self.assertEqual(top.attrib, {"href": "#faqList", "class": "quiqqer-faq-list-linkToTop"})
                category_loop = LIST.split("{foreach from=$categories item=Category}", 1)[1]
                links = self.render_opening_tags(category_loop, faq_id)
                self.assertEqual([link.attrib for link in links], [
                    {"itemprop": "mainEntityOfPage", "href": CATEGORY_URL},
                    {"itemprop": "url", "href": CATEGORY_URL, "class": "btn btn-link"},
                    {"itemprop": "url", "href": CATEGORY_URL + "#" + target},
                    {"itemprop": "url", "href": CHILD_URL},
                ])

    def test_titles_are_plain_text(self):
        nav = CATEGORY.split("</a>", 1)[0].rsplit("</span>", 1)[1]
        heading = CATEGORY.split("</h2>", 1)[0].rsplit("</span>", 1)[1]
        names = re.findall(r'<span itemprop="name">(.*?)</span>', LIST)
        self.assertEqual(len(names), 2)
        for expression, owner in zip([nav, heading, *names], ["Faq", "Faq", "Category", "Faq"]):
            with self.subTest(expression=expression.strip()):
                title = "{$" + owner + "->getAttribute('title')|escape:'html'}"
                rendered = expression.strip().replace(title, escape(SPECIAL))
                node = ET.fromstring("<title>" + rendered + "</title>")
                self.assertEqual(len(node), 0)
                self.assertEqual(node.text, SPECIAL)

    def test_short_text_escapes_before_line_breaks(self):
        short = SPECIAL + "\nZweite Zeile"
        for source, owner in ((CATEGORY, "Faq"), (LIST, "Category")):
            with self.subTest(owner=owner):
                body = source.split('<div class="content-short">')[1].split("</div>")[0].strip()
                expression = "{$" + owner + "->getAttribute('short')|escape:'html'"
                value = escape(short)
                if owner == "Faq":
                    expression += "|nl2br"
                    value = value.replace("\n", "<br />\n")
                rendered = body.replace(expression + "}", value)
                node = ET.fromstring("<div>" + rendered + "</div>")
                self.assertEqual([item.tag for item in node], ["br"] if owner == "Faq" else [])
                self.assertEqual("".join(node.itertext()), short)

    def test_editorial_html_and_structured_data_stay_raw(self):
        for source in (CATEGORY, LIST):
            self.assertIn("{$Site->getAttribute('content')}", source)
        self.assertIn("{$Faq->getAttribute('content')}", CATEGORY)
        self.assertIn("{$faqStructuredData}", CATEGORY)
        self.assertIn("{$FAQControl->create()}", CATEGORY)
        self.assertIn('<meta itemprop="position" content="{$position}"', LIST)


if __name__ == "__main__":
    unittest.main()
