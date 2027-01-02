"""Model per-file child overrides against the current Cologne parent."""
from html.parser import HTMLParser
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[2]
PRODUCTS = "quiqqer/products/src/QUI/ERP/Products/Controls/Products"
TABS = r"QUI\TemplateCologne\Controls\ProductTabs"


def effective(path, child):
    source = child[path] if path in child else (ROOT / path).read_text(encoding="utf-8")
    return re.sub(r"{\*.*?\*}", "", source, flags=re.S)


def fetches(source):
    return re.findall(r'{fetch\s+template="([^"]+)"([^}]*)}', source)


class StylesheetLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "link" and "stylesheet" in (attributes.get("rel") or "").lower().split():
            self.urls.append(attributes.get("href"))


class ChildInheritanceTest(unittest.TestCase):
    def test_stylesheet_order_override_and_fallback(self):
        head = "template/head/styles.html"
        child = {"bin/css/buttons.css": ".child-button { color: blue }"}
        expected = [
            "variables", "style", "overline", "buttons", "form", "faq", "products",
            "frontend-users", "order", "controls", "mini-basket", "product-bricks", "cologne.blue",
        ]
        index = effective("index.html", child)
        calls = [args for path, args in fetches(index) if path == head]
        self.assertEqual(len(calls), 1)
        self.assertIn("Template=$Template", calls[0].split())
        links = StylesheetLinks()
        styles = effective(head, child)
        regular, optional = styles.split("{if $Template->getAttribute('includeDemoCss')}")
        links.feed(regular)
        links.close()
        paths = [f"bin/css/{name}.css" for name in expected]
        self.assertEqual(links.urls, [f"{{$Template->getTemplateUrl('{path}')}}" for path in paths])
        self.assertIn("getTemplateUrl('bin/css/demo.css')|escape:'html'", optional)
        self.assertEqual(styles.count("bin/css/demo.css"), 1)
        self.assertTrue(optional.strip().endswith("{/if}"))
        inherited = [effective(path, {}) for path in paths]
        self.assertTrue(all(source.strip() for source in inherited))
        overridden = inherited.copy()
        overridden[paths.index("bin/css/buttons.css")] = child["bin/css/buttons.css"]
        self.assertEqual([effective(path, child) for path in paths], overridden)
        del child["bin/css/buttons.css"]
        self.assertEqual([effective(path, child) for path in paths], inherited)

    def test_child_palette_keeps_parent_tab_button_rules(self):
        palette = "bin/css/cologne.blue.css"
        products = "bin/css/products.css"
        active = ".product-data-more button.product-data-more-tabs-tab.active"
        child = {palette: active + " { color: navy; }"}
        parent_palette = effective(palette, {})
        styles = effective("template/head/styles.html", child)
        self.assertLess(styles.index(products), styles.index(palette))
        self.assertEqual(effective(palette, child), child[palette])
        css = effective(products, child)
        self.assertEqual(css, effective(products, {}))
        self.assertIn(active + " {", css)
        self.assertIn("button.product-data-more-tabs-tab {", css)
        self.assertIn("button.product-data-more-tabs-tab:focus-visible", css)
        del child[palette]
        self.assertEqual(effective(palette, child), parent_palette)

    def test_sidebar_layout_and_brick_override(self):
        page = effective("template/page.html", {})
        self.assertIn("{fetch template=\"template/page.html\"", effective("index.html", {}))
        wrapper = page.split("{if $hasSidebarLayout}", 1)[1].split("{/if}", 1)[0]
        sidebar, regular = wrapper.split("{else}")
        self.assertNotIn("<main", sidebar)
        self.assertIn('id="cologne-main"', regular)
        self.assertEqual(page.count("{$Template->getLayout()}"), 1)

        brick = "template/brick.html"
        child = {brick: '<div class="child-brick">{$content}</div>'}
        for side in ("left", "right"):
            with self.subTest(side=side):
                area = f"{side}Sidebar"
                path = f"layout/{area}.html"
                self.assertIn(f"$layoutType == 'layout/{area}'", page)
                layout = effective(path, child)
                self.assertEqual(layout.count("<main"), 1)
                self.assertEqual(layout.count('id="cologne-main" tabindex="-1"'), 1)
                assignments = re.findall(
                    r"var=(\w+)\s+value=\$BricksManager->getBricksByArea\('(\w+Sidebar)', \$Site\)", layout
                )
                self.assertEqual(assignments, [(f"{side}SideBar", area)])
                aside = layout.split("<aside", 1)[1].split("</aside>", 1)[0]
                self.assertIn(f"template-brick-{area}", aside)
                self.assertIn(f"{{foreach from=${side}SideBar item=Brick}}", aside)
                self.assertEqual(aside.count("{$Brick->create()}"), 1)
                self.assertEqual(fetches(aside), [(brick, " Brick=$Brick content=$brickContent")])
                self.assertEqual(effective(brick, child), child[brick])
                self.assertIn("getSetting('general.noSpacing')", aside)
                self.assertEqual(aside.count(r"$Brick->getType() != 'QUI\Bricks\Controls\Children\Listing'"), 2)

        del child[brick]
        wrapper = effective(brick, child)
        self.assertIn("getBrickColors($Brick)", wrapper)
        self.assertIn("{$content}", wrapper)

    def test_menu_parts_resolve_independently(self):
        main = "template/mainMenu.html"
        prefix = "template/menu/menuPrefix.html"
        suffix = "template/menu/menuSuffix.html"
        overrides = {
            prefix: '<button data-name="menu-toggle" class="shop-category-menu-button">Menu</button>',
            suffix: '{if $createBasketButton}<span class="quiqqer-order-basketButton"></span>{/if}',
        }
        for child in ({}, {prefix: overrides[prefix]}, {suffix: overrides[suffix]}):
            with self.subTest(overrides=list(child)):
                index = effective("index.html", child)
                calls = [args for path, args in fetches(index) if path == main]
                self.assertEqual(len(calls), 1)
                self.assertIn("Menu=$Menu", calls[0].split())
                menu = effective(main, child)
                parts = fetches(menu)
                self.assertEqual([path for path, _ in parts], [prefix, suffix])
                self.assertEqual(menu.count("{$Menu->create()}"), 1)
                self.assertLess(menu.index(prefix), menu.index("{$Menu->create()}"))
                self.assertLess(menu.index("{$Menu->create()}"), menu.index(suffix))
                for (_, args), names in zip(parts, [
                    ("Logo", "showCategoryMenu", "Template"),
                    ("createBasketButton", "basketStyle", "initialBasketPrice"),
                ]):
                    for name in names:
                        self.assertIn(f"{name}=${name}", calls[0].split())
                        self.assertIn(f"{name}=${name}", args.split())
                self.assertIn('data-name="menu-toggle"', effective(prefix, child))
                self.assertIn("{if $createBasketButton}", effective(suffix, child))
                for path in (prefix, suffix):
                    self.assertEqual(effective(path, child), child.get(path, effective(path, {})))

    def test_product_and_variant_share_tabs_with_one_child_notice(self):
        self.assertIn('class="product-data-more-tabs-tab', effective(
            "src/QUI/TemplateCologne/Controls/ProductTabs.html", {}
        ))
        for name in ("Product", "ProductVariant"):
            path = f"{PRODUCTS}/{name}.html"
            notice = "{if $showNotice}Child notice{/if}"
            child = {
                path: f"""{{template_event name="quiqqer::products::product::buttons::after" Product=$Product}}
                {notice}
                {{control control="{TABS}" Product=$Product details=$details Files=$Files detailFields=$detailFields}}
                {{template_event name="quiqqer::products::product::middle" Product=$Product}}
                {{template_event name="quiqqer::products::product::middle-2" Product=$Product}}"""
            }
            for product in ("Product", "ProductVariant"):
                with self.subTest(override=name, product=product):
                    source = effective(f"{PRODUCTS}/{product}.html", child)
                    self.assertEqual(source.count(notice), int(name == product))
                    calls = re.findall(r'{control\s+control="' + re.escape(TABS) + r'"([^}]*)}', source)
                    self.assertEqual(len(calls), 1)
                    self.assertCountEqual(calls[0].split(), [
                        "Product=$Product", "details=$details", "Files=$Files", "detailFields=$detailFields",
                    ])
                    before, after = source.split(TABS)
                    for event, section in (("buttons::after", before), ("middle", after), ("middle-2", after)):
                        tag = f'{{template_event name="quiqqer::products::product::{event}" Product=$Product}}'
                        self.assertEqual(source.count(tag), 1)
                        self.assertIn(tag, section)


if __name__ == "__main__":
    unittest.main()
