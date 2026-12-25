"""Offline checks for the Cologne manufacturer gallery, without a Smarty runtime."""
from html import escape
from pathlib import Path
import re
import unittest
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[2]
GALLERY = ROOT / (
    "quiqqer/products/src/QUI/ERP/Products/Controls/"
    "ManufacturerList/ManufacturerList.Gallery.html"
)
HANDLER = r"\QUI\ERP\Products\Handler\Manufacturers::"


class ManufacturerGalleryTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = GALLERY.read_text(encoding="utf-8")
        cls.prefix, cls.entry = cls.source.split("{foreach $manufacturerUsers as $userId}")
        cls.entry, _ = cls.entry.split("{/foreach}")

    def test_one_target_per_manufacturer(self):
        for variable, method in (("manufacturerUrl", "getManufacturerUrl"), ("title", "getManufacturerTitle")):
            call = HANDLER + method + "($userId)"
            assignment = "{assign var=" + variable + " value=" + call + "}"
            self.assertEqual(self.source.count(call), 1)
            self.assertIn(assignment, self.entry.split("<a ")[0])

    def test_two_balanced_links(self):
        article = ET.fromstring(self.entry)
        self.assertEqual(article.tag, "article")
        links = article.findall(".//a")
        self.assertEqual(len(links), 2)
        self.assertFalse(article.findall(".//a//a"))
        for link in links:
            self.assertEqual(link.get("href"), "{$manufacturerUrl|escape:'html'}")
        self.assertIn("cologne-products-manufacturerList-entry-image-link", links[0].get("class").split())
        self.assertIn("cologne-products-manufacturerList-entry-content-button", links[1].get("class").split())

    def test_special_characters_and_query_parameters(self):
        user_id = '42" data-extra="1&2'
        title = """O'Brien & Söhne"><script>alert(1)</script>"""
        target = """/marke/a%2Fb?name=O'Brien&item=1&item=2&q="A+B"&x=%26#details"""
        label = "Produkte & Angebote <ansehen>"
        self.assertIn(
            "{locale group='quiqqer/product-bricks' var='brick.control.categoryBox.viewProduct' "
            "assign=viewProductLabel}",
            self.prefix,
        )

        # Model only the image helper's attributes and explicitly HTML-escaped outputs.
        image, = re.findall(r"\{image\s+([^}]+)\}", self.entry)
        params = dict(item.split("=", 1) for item in image.split())
        self.assertEqual(params["image"], HANDLER + "getManufacturerImage($userId)")
        self.assertEqual(params["width"], "400")
        img = f'<img title="{{{params["title"]}}}" alt="{{{params["alt"]}}}"/>'
        markup = re.sub(r"\{image\s+[^}]+\}", img, self.entry)
        markup = re.sub(r"\{(?:assign [^}]*|/?strip)\}", "", markup)
        values = {"userId": user_id, "title": title, "manufacturerUrl": target, "viewProductLabel": label}
        for name, value in values.items():
            markup = markup.replace("{$" + name + "|escape:'html'}", escape(value))
        self.assertNotIn("{", markup)

        article = ET.fromstring(markup)
        self.assertEqual(article.get("data-mid"), user_id)
        self.assertEqual(article.findtext(".//h3").strip(), title)
        image_link, button = article.findall(".//a")
        for link in (image_link, button):
            self.assertEqual(link.get("href"), target)
            self.assertEqual(link.get("title"), title)
            self.assertEqual(set(link.attrib), {"href", "title", "class"})
        self.assertEqual(image_link.find("img").attrib, {"title": title, "alt": title})
        self.assertEqual(button.text.strip(), label)


if __name__ == "__main__":
    unittest.main()
