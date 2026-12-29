"""Offline checks for the language list's Smarty branches, attributes and contrast."""
from html import escape
from pathlib import Path
import re
import unittest
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "ajax/template/LangList.html"
ATTACK = """' & " onerror="x"><script>alert(1)</script>"""


class LanguageListTest(unittest.TestCase):
    def test_initial_switch_escapes_the_same_child_flag_path_and_currency(self):
        source = (ROOT / "src/QUI/TemplateCologne/Controls/LangCurrencySwitch.html").read_text(encoding="utf-8")
        path = f"/kind/{ATTACK}/"
        values = {
            "imgAltText": ATTACK,
            "flagFolderPath": path,
            "projectLang": "fr",
            "DefaultCurrency->getText()": ATTACK,
            "DefaultCurrency->getSign()": ATTACK,
            "DefaultCurrency->getCode()": ATTACK,
        }
        for expression, value in values.items():
            modifier = "|escape:'html'"
            if expression == "DefaultCurrency->getSign()":
                modifier += ":'UTF-8':false"
            source = source.replace("{$" + expression + modifier + "}", escape(value, quote=True))

        root = ET.fromstring("<root>" + source + "</root>")
        self.assertEqual(root.find(".//img").attrib, {"alt": ATTACK, "src": path + "fr.png"})
        currency = root.find(".//span[@class='lcs-button-currency']")
        self.assertEqual(currency.attrib, {"class": "lcs-button-currency", "title": ATTACK})
        self.assertEqual([item.text for item in currency], [ATTACK, ATTACK])
        self.assertIsNone(root.find(".//script"))

    def render_entry(self, path, lang, current, translated, *, url_available=True):
        # Model one iteration, substituting only the URL helper and simple outputs.
        source = TEMPLATE.read_text(encoding="utf-8")
        source = source.replace("{strip}", "").replace("{/strip}", "")
        prefix, loop = source.split("{foreach from=$langs item=lang}")
        entry, suffix = loop.split("{/foreach}")
        # Resolve both inner conditions before the wrapper's {else} and {/if}.
        entry = re.sub(
            r"\{if \$languageUrl !== ''\}(.*?)\{/if\}",
            lambda match: match[1] if url_available else "",
            entry,
            flags=re.DOTALL,
        )
        for condition, result in (
            ("$Site->existLang($lang)", translated),
            ("$projectLang === $lang", current == lang),
        ):
            entry = re.sub(
                r"\{if " + re.escape(condition) + r"\}(.*?)\{else\}(.*?)\{/if\}",
                lambda match: match[1] if result else match[2],
                entry,
                flags=re.DOTALL,
            )

        values = {"path": path, "lang": lang}

        def capture_url(match):
            page_id = {"$Site->getId($lang)": 23, "1": 1}[match[2]]
            values[match[1]] = f"/{lang}/{page_id}?a=1&b={ATTACK}" if url_available else ""
            return ""

        entry, captures = re.subn(
            r"\{capture assign=(\w+)\}\{url id=(\S+) lang=\$lang\}\{/capture\}",
            capture_url,
            entry,
        )
        self.assertEqual(captures, 0 if current == lang else 1)

        def output(match):
            value = values[match[1]]
            return escape(value, quote=True) if match[2] else value

        fragment = prefix + entry + suffix
        self.assertNotRegex(fragment, r"\{/?(?:if|else|elseif|foreach)\b")
        markup = re.sub(r"\{\$(\w+)(\|escape:'html')?\}", output, fragment)
        # The fragment is XML-compatible. Parsing rejects raw ampersands and
        # duplicate attributes and decodes entities once for the value checks.
        return ET.fromstring(markup)

    def check_entry(self, path, lang, *, translated=True, expected_id=23):
        root = self.render_entry(path, lang, current="de", translated=translated)
        item, = root
        entry, = item
        self.assertEqual([root.tag, item.tag], ["ul", "li"])
        self.assertEqual(root.attrib, {"class": "lcs-menu-list"})
        self.assertEqual(item.attrib, {"class": "lcs-menu-list-entry", "style": "color: #333"})
        if expected_id is None:
            self.assertEqual([node.tag for node in entry.iter()], ["span", "span", "img", "span", "span"])
            self.assertEqual(entry.attrib, {
                "class": "lcs-menu-list-entry-link current-lang",
                "aria-current": "true",
            })
            icon, label, mark = entry
            self.assertEqual(mark.attrib, {"aria-hidden": "true"})
            self.assertEqual(mark.text.strip(), "✓")
        else:
            self.assertEqual([node.tag for node in entry.iter()], ["a", "span", "img", "span"])
            self.assertEqual(entry.attrib, {
                "class": "lcs-menu-list-entry-link",
                "href": f"/{lang}/{expected_id}?a=1&b={ATTACK}",
            })
            icon, label = entry
        self.assertEqual(icon.attrib, {"class": "lcs-menu-list-entry-link-icon"})
        self.assertEqual(icon.find("img").attrib, {"alt": "", "src": f"{path}{lang}.png"})
        self.assertEqual(set(label.attrib), {"class"})
        self.assertEqual(label.get("class").split(), ["lcs-menu-list-entry-link-text"])
        self.assertEqual(label.text.strip(), '{locale group="quiqqer/core" var="language.$lang"}')

    def test_current_language_is_static_with_custom_flag_path(self):
        self.check_entry("/kind/Grün & Blau/'klein'/", "de", expected_id=None)

    def test_current_language_never_links_to_home(self):
        self.check_entry("/flags/", "de", translated=False, expected_id=None)

    def test_current_language_contrast(self):
        root = self.render_entry("/flags/", "de", current="de", translated=True)
        control = (ROOT / "src/QUI/TemplateCologne/Controls/LangCurrencySwitch.css").read_text(encoding="utf-8")
        style = (ROOT / "bin/css/style.css").read_text(encoding="utf-8")
        self.assertNotIn(".lcs-menu-list-entry-link.current-lang", style)

        def rule(selector):
            match = re.search(r"^" + re.escape(selector) + r"\s*\{([^}]+)\}", control, re.MULTILINE)
            self.assertIsNotNone(match, selector)
            return dict(re.findall(r"([\w-]+):\s*([^;]+);", match[1]))

        base = rule(".lcs-menu-list-entry-link")
        current = rule('.lcs-menu-list-entry-link.current-lang[aria-current="true"]')
        self.assertEqual(current.get("color", base["color"]), "inherit")
        self.assertNotIn("pointer-events", current)
        opacity = float(current["opacity"])

        def rgb(color):
            digits = color.removeprefix("#")
            if len(digits) == 3:
                digits = "".join(c * 2 for c in digits)
            return [channel / 255 for channel in bytes.fromhex(digits)]

        def luminance(channels):
            linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
            return sum(c * weight for c, weight in zip(linear, (0.2126, 0.7152, 0.0722)))

        foreground = rgb(root.find("li").get("style").removeprefix("color: "))
        background = rgb(rule(".lcs-menu")["background"])
        text = [fg * opacity + bg * (1 - opacity) for fg, bg in zip(foreground, background)]
        dark, light = sorted((luminance(text), luminance(background)))
        self.assertGreaterEqual((light + 0.05) / (dark + 0.05), 4.5)
        self.assertEqual(opacity, 1, "Keep full opacity even with the legacy child stylesheet")

    def test_available_translation_links_to_translated_page(self):
        self.check_entry("/flags/", "en", expected_id=23)

    def test_quotes_and_markup_in_flag_path(self):
        self.check_entry(f"/flags/{ATTACK}/", "en")

    def test_quotes_and_markup_in_language(self):
        self.check_entry("/flags/", "en" + ATTACK)

    def test_missing_translation_links_to_language_home(self):
        self.check_entry("/kind/flags/", "fr", translated=False, expected_id=1)

    def test_unresolved_url_is_not_a_link(self):
        for translated in (True, False):
            with self.subTest(translated=translated):
                root = self.render_entry("/flags/", "fr", "de", translated, url_available=False)
                entry, = root.find("li")
                self.assertEqual(entry.attrib, {"class": "lcs-menu-list-entry-link"})
                self.assertIsNone(root.find(".//*[@href]"))
                self.assertEqual(entry.find(".//img").get("src"), "/flags/fr.png")


if __name__ == "__main__":
    unittest.main()
