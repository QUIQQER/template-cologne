"""Static checks for Cologne's ProductList before Products binds its click handlers."""
from pathlib import Path
import re
import unittest
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "quiqqer/products/src/QUI/ERP/Products/Controls/Category/ProductList.html"
PREFIX = "quiqqer-products-productList-"


def classes(element):
    return element.get("class", "").split()


class ProductFiltersTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = TEMPLATE.read_text(encoding="utf-8")
        cls.source = re.sub(r"\{\*.*?\*\}", "", source, flags=re.S)
        # Products looks up its selectors across the entire control.
        markup = re.sub(r"\{/?(?:if|foreach|else)\b[^}]*\}", "", cls.source)
        cls.root = ET.fromstring(f"<root>{markup}</root>")

    def one(self, class_name, parent=None):
        scope = self.root if parent is None else parent
        matches = [node for node in scope.iter() if class_name in classes(node)]
        self.assertEqual(len(matches), 1, class_name)
        return matches[0]

    def label(self, key, variable):
        assignment = f'{{locale group="quiqqer/products" var="category.control.productlist.{key}" assign={variable}}}'
        escaped = "{$" + variable + "|escape:'html'}"
        self.assertEqual(self.source.count(assignment), 1, key)
        self.assertIn(escaped, self.source.split(assignment)[1])
        return escaped

    def test_native_click_targets(self):
        desktop = self.one(PREFIX + "sort-filter")
        self.assertEqual(desktop.tag, "div")
        clear = self.one(PREFIX + "resultInfo-clearbtn")
        actions = [
            self.one("button", desktop),
            self.one(PREFIX + "sort-filter-mobile"),
            self.one(PREFIX + "sort-display-gallery"),
            self.one(PREFIX + "sort-display-details"),
            self.one(PREFIX + "sort-display-list"),
            clear,
        ]
        self.assertEqual(len(set(actions)), 6)
        for action in actions:
            with self.subTest(target=action.get("class")):
                self.assertEqual(action.tag, "button")
                self.assertEqual(action.get("type"), "button")
                self.assertIn("button", classes(action))
                self.assertNotIn("disabled", classes(action))
                self.assertNotIn("role", action.attrib)
                self.assertNotIn("aria-labelledby", action.attrib)
                self.assertFalse(any(attr.startswith("on") for attr in action.attrib))
                if action is not clear:
                    self.assertNotIn("style", action.attrib)
                self.assertFalse(action.findall(".//button"))

        # Only the existing sort select may be an additional control in these bars.
        bars = [self.one(PREFIX + "sort"), self.one(PREFIX + "fl")]
        controls = [
            node for bar in bars for node in bar.iter()
            if node.tag in {"button", "a", "input", "textarea", "select"}
            or "button" in classes(node)
            or node.get("role") == "button"
            or "tabindex" in node.attrib
        ]
        sort = self.root.find(".//select[@name='sort']")
        self.assertCountEqual(controls, actions + [sort])
        for node in self.root.iter():
            if any(child in actions for child in node.iter()):
                self.assertFalse({"hidden", "inert", "disabled", "tabindex"} & node.attrib.keys())
                self.assertNotEqual(node.get("aria-disabled"), "true")
                self.assertNotEqual(node.get("aria-hidden"), "true")

    def test_filters_and_reset(self):
        desktop = self.one(PREFIX + "sort-filter")
        trigger = self.one("button", desktop)
        mobile = self.one(PREFIX + "sort-filter-mobile")
        clear = self.one(PREFIX + "resultInfo-clearbtn")
        label = self.label("filter", "filterLabel")
        # A forced mobile filter can be rendered without the desktop filter.
        desktop_condition = "{if $this->getAttribute('showFilter') && !empty($filter)}"
        mobile_condition = "{if !empty($filter) || $this->getAttribute('forceMobileFilter')}"
        self.assertLess(self.source.index("assign=filterLabel"), self.source.index(desktop_condition))
        desktop_block, after_desktop = self.source.split(desktop_condition, 1)[1].split("{/if}", 1)
        self.assertIn(f'class="{PREFIX}sort-filter"', desktop_block)
        self.assertIn(mobile_condition, after_desktop)
        mobile_block = after_desktop.split(mobile_condition, 1)[1].split("{/if}", 1)[0]
        self.assertIn(PREFIX + "sort-filter-mobile", mobile_block)
        self.assertEqual(mobile.get("aria-label"), label)
        clear_label = self.label("clearFilter", "clearFilterLabel")
        for button, text in ((trigger, label), (clear, clear_label)):
            self.assertNotIn("aria-label", button.attrib)
            labels = [span for span in button.findall("span") if span.get("aria-hidden") != "true"]
            self.assertEqual([span.text for span in labels], [text])
            self.assertFalse({"hidden", "inert", "style"} & labels[0].attrib.keys())
        opener = self.one(PREFIX + "sort-filter-opener", trigger)
        self.assertIn("fa-angle-down", classes(opener))
        icons = [self.one("fa-filter", trigger), opener, self.one("fa-filter", mobile), self.one("fa-remove", clear)]
        for icon in icons:
            self.assertIn("fa", classes(icon))
            self.assertEqual(icon.get("aria-hidden"), "true")
        self.assertEqual(desktop.get("style"), "display: none")
        self.assertEqual(clear.get("style"), "opacity: 0; display: none")

    def test_empty_results_hide_sort_bar_independently_of_reset(self):
        products = self.one(PREFIX + "products")
        bar = self.one(PREFIX + "sort", products)
        clear = self.one(PREFIX + "resultInfo-clearbtn", products)
        self.assertNotIn(clear, bar.iter())
        initial = '{if !$count}style="display: none;"{/if}'
        self.assertIn(f'class="{PREFIX}sort" {initial}', self.source)

        # Products sets inline display: none on empty results and clears it on hits.
        css = (ROOT / "bin/css/products.css").read_text(encoding="utf-8")
        css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
        sort_display = re.escape("." + PREFIX + "sort") + r"\s*\{[^}]*\bdisplay\s*:"
        self.assertNotRegex(css, sort_display + r"[^;}]*!\s*important")
        self.assertRegex(css, rf"\.{PREFIX}products\s+" + sort_display + r"\s*flex\s*[;}]")

    def test_view_names_and_tooltips(self):
        display = self.one(PREFIX + "sort-display")
        self.assertEqual(display.get("style"), "display: none")
        for view, icon in (("gallery", "fa-th"), ("details", "fa-list-ul"), ("list", "fa-align-justify")):
            with self.subTest(view=view):
                button = self.one(PREFIX + "sort-display-" + view, display)
                self.assertIn("fa", classes(button))
                self.assertIn(icon, classes(button))
                label = self.label("view." + view, "view" + view.title())
                self.assertEqual(button.get("aria-label"), label)
                self.assertEqual(button.get("data-tooltip"), label)


if __name__ == "__main__":
    unittest.main()
