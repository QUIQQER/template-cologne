"""Check the shipped layout, editor and theme contracts without a QUIQQER installation."""
from pathlib import Path
import json
import re
import unittest
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parents[2]


class PresentationControlsTest(unittest.TestCase):
    def test_cologne_demo_is_advertised(self):
        package = json.loads((ROOT / "composer.json").read_text())
        self.assertIs(package["extra"]["quiqqer"]["demodata"], True)
        demo = ElementTree.parse(ROOT / "demodata.xml")
        controls = demo.findall("./bricks/brick/attributes/attribute[@name='type']")
        self.assertIn(r"\QUI\PresentationBricks\Controls\WallpaperText", [item.text for item in controls])

    def test_demo_home_and_product_category_references(self):
        demo = ElementTree.parse(ROOT / "demodata.xml")
        home = demo.find("./project/sites/site[@identifier='home']")
        products = home.find("./children/site[@identifier='products']")
        self.assertEqual("quiqqer/products:types/category", products.findtext("./attributes/attribute[@name='type']"))
        category = (ROOT / "quiqqer/products/types/category.html").read_text()
        self.assertIn("$Site->getAttribute('image_emotion')", category)
        self.assertIn("$ProductList->create()", category)
        self.assertEqual("${media:categoryMain}", products.findtext("./attributes/attribute[@name='image_emotion']"))

        for media in demo.findall("./project/media/file"):
            self.assertTrue((ROOT / "bin/media" / media.get("path")).is_file(), media.get("identifier"))

        for area, identifier, target in (
            ("headerSuffix", "brick.startpageHeader", "products"),
            ("footer", "brick.footer.logoAndSocial", "home")
        ):
            placement = home.find(f"./bricks/area[@type='{area}']/brick[@identifier='{identifier}']")
            self.assertIsNotNone(placement)
            brick = demo.find(f"./bricks/brick[@identifier='{identifier}']/attributes")
            self.assertIn(area, brick.findtext("attribute[@name='areas']").split(","))
            content = brick.findtext("attribute[@name='content']")
            self.assertIn(f'href="${{siteurl:{target}}}"', content)
            if target == "home":
                self.assertIn('src="${media:logo}"', content)

    def test_editor_listener_requires_psr14_core(self):
        events = ElementTree.parse(ROOT / "events.xml")
        listener = events.find(r".//event[@listen='QUI\Events\Editor\EditorGetSettingsEvent']")
        self.assertIsNotNone(listener)
        self.assertEqual(r"\QUI\TemplateCologne\EventHandler::onEditorGetSettings", listener.get("fire"))
        package = json.loads((ROOT / "composer.json").read_text())
        self.assertEqual("^2.46", package["require"]["quiqqer/core"])

    def test_faq_is_optional_with_supported_core(self):
        package = json.loads((ROOT / "composer.json").read_text())
        self.assertNotIn("quiqqer/faq", package["require"])
        self.assertTrue(package["suggest"]["quiqqer/faq"].strip())

    def test_header_color_and_alignment_settings(self):
        project = ElementTree.parse(ROOT / "settings.xml")
        site = ElementTree.parse(ROOT / "site.xml")
        for key in ("header.textColor", "header.textAlign"):
            self.assertIsNotNone(project.find(f".//conf[@name='{key}']"))
        color = project.find(".//input[@conf='templateCologne.settings.header.textColor']")
        self.assertEqual("color", color.get("type"))
        alignment = project.find(".//select[@conf='templateCologne.settings.header.textAlign']")
        self.assertEqual(["left", "center", "right"], [item.get("value") for item in alignment.findall("option")])
        mode = site.find(".//select[@conf='templateCologne.header.textColor.enable']")
        self.assertEqual(["useTemplateSetting", "useSiteSetting", "useDefaultColor"],
                         [item.get("value") for item in mode.findall("option")])
        override = site.find(".//input[@conf='templateCologne.header.textColor.color']")
        self.assertEqual("useSiteSetting", override.get("data-dependency-options"))
        for file in (ROOT / "locale").glob("*.xml"):
            locale = ElementTree.parse(file)
            for field in (color, alignment, mode, override):
                for label in field.iter("locale"):
                    key = label.get("var")
                    self.assertTrue(locale.findtext(f".//locale[@name='{key}']/{file.stem}"), file.name)

    def test_topbar_gitlab_link_opens_cologne_source_safely(self):
        source = json.loads((ROOT / "composer.json").read_text())["support"]["source"]
        for language in ("de", "en", "es", "fr", "it", "pl", "pt"):
            with self.subTest(language=language):
                locale = ElementTree.parse(ROOT / "locale" / f"{language}.xml")
                content = locale.findtext(f".//locale[@name='template.topbar.content.left']/{language}")
                topbar = ElementTree.fromstring(f"<div>{content.replace('&nbsp;', '&#160;')}</div>")
                link, = topbar.findall(f"./a[@href='{source}']")
                self.assertEqual(source, link.get("href"))
                self.assertEqual("topbar-social-link", link.get("class"))
                self.assertEqual("_blank", link.get("target"))
                self.assertEqual({"noopener", "noreferrer"}, set(link.get("rel").split()))
                self.assertIn("GitLab", link.get("aria-label"))
                icon = link.find("span")
                self.assertEqual("fa-brands fa-gitlab", icon.get("class"))
                self.assertEqual("true", icon.get("aria-hidden"))

    def test_demo_advantages_use_font_awesome_six(self):
        demo = ElementTree.parse(ROOT / "demodata.xml")
        settings = demo.findtext(".//brick[@identifier='brick.advantages']/attributes/attribute[@name='settings']")
        entries = json.loads(json.loads(settings)["entries"])
        self.assertEqual(["fa fa-chart-area", "fa fa-clock", "fa fa-map"],
                         [entry["entryImage"] for entry in entries])

    def test_layout_previews_are_distinct_pngs(self):
        layouts = ElementTree.parse(ROOT / "site.xml").findall("./site/layouts/layout")
        images = {item.get("type"): item.get("image") for item in layouts}
        self.assertEqual(images["layout/fullWidth"], images["layout/noSidebar"])
        previews = [(ROOT / path).read_bytes() for path in set(images.values())]
        self.assertEqual(5, len(set(previews)))
        for preview in previews:
            self.assertTrue(preview.startswith(b"\x89PNG\r\n\x1a\n"))

    def test_brick_editor_dependencies_and_rendering(self):
        settings = ElementTree.parse(ROOT / "bricks.xml").find("./bricks/brick/settings")
        fields = {field.get("name"): field for field in settings}
        dependency = "package/quiqqer/core/bin/QUI/controls/settings/Dependency"
        project = ElementTree.parse(ROOT / "settings.xml")
        for color in ("BgColor", "TextColor"):
            mode = "enableBrick" + color
            self.assertEqual(dependency, fields[mode].get("data-qui"))
            self.assertEqual(["disable", "enable.useBrickSetting", "enable.useTemplateSetting"],
                             [option.get("value") for option in fields[mode].findall("option")])
            self.assertEqual("disable", fields[mode].find("option[@selected='selected']").get("value"))
            field = fields["brick" + color]
            self.assertEqual(mode, field.get("data-dependency"))
            self.assertEqual("enable.useBrickSetting", field.get("data-dependency-options"))
            key = "bricks." + color[0].lower() + color[1:]
            self.assertIsNotNone(project.find(f".//conf[@name='{key}']"))
            self.assertIsNotNone(project.find(f".//input[@conf='templateCologne.settings.{key}']"))
        template = (ROOT / "template/brick.html").read_text()
        for position in ("Top", "Bottom"):
            key = "brickSeparator" + position
            for dimension in ("width", "height"):
                self.assertEqual(key + ".enable", fields[key + "." + dimension].get("data-dependency"))
            self.assertIn(f"getSeparatorStyle($Brick, '{position}')", template)
            spacing = fields["verticalSpacing" + position]
            self.assertEqual("", spacing.find("option[@selected='selected']").get("value"))
            self.assertEqual(["", "disabled", "small", "base", "medium", "large", "extraLarge"],
                             [option.get("value") for option in spacing.findall("option")])
            self.assertEqual(dependency, fields[key + ".enable"].get("data-qui"))
            self.assertEqual(key + ".enable", fields[key + ".image"].get("data-dependency"))
            self.assertIn(f"getSetting('{key}.enable')", template)
        self.assertLess(template.index("{image src=$top}"), template.index("{$content}"))
        self.assertLess(template.index("{$content}"), template.index("{image src=$bottom}"))
        self.assertIn("{image src=$background}", template)
        for directory in ("layout", "template", "quiqqer"):
            for path in (ROOT / directory).rglob("*.html"):
                source = path.read_text()
                self.assertEqual(source.count("{$Brick->create()}"),
                                 source.count('{fetch template="template/brick.html"'), path.name)

    def test_light_badges_have_readable_default_and_project_colors(self):
        css = (ROOT / "bin/css/badges.css").read_text()

        def luminance(rgb):
            channels = [component / 255 for component in rgb]
            linear = [value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4
                      for value in channels]
            return sum(value * weight for value, weight in zip(linear, (0.2126, 0.7152, 0.0722)))

        for variant in ("primary", "secondary", "success", "danger", "warning", "info", "dark"):
            block = css.split(f".badge-{variant}-light,\n.chip-{variant}-light {{")[1].split("}")[0]
            fallback = re.search(rf"var\(--qui-colors-{variant}, #([0-9a-f]{{6}})\) 15%, transparent", block)
            self.assertIn("var(--qui-colors-text, inherit)", block)
            for base, text in ((fallback[1], "333333"), ("123456", "222222")):
                with self.subTest(variant=variant, base=base):
                    background = [channel * 0.15 + 255 * 0.85 for channel in bytes.fromhex(base)]
                    contrast = (luminance(background) + 0.05) / (luminance(bytes.fromhex(text)) + 0.05)
                    self.assertGreaterEqual(contrast, 4.5)

    def test_inherited_brick_order_for_each_layout(self):
        template = ElementTree.parse(ROOT / "bricks.xml").find("./bricks/templateAreas")
        shared = template.findall("./areas/area")
        layouts = template.findall("./layouts/layout")
        registered = ElementTree.parse(ROOT / "site.xml").findall("./site/layouts/layout")
        self.assertEqual({item.get("type") for item in registered}, {item.get("layout") for item in layouts})
        for layout in layouts:
            name = layout.get("layout").split("/")[-1]
            areas = shared + layout.findall("area")
            ordered = sorted(areas, key=lambda area: int(area.get("priority")))
            expected = ["topBanner", "navAction", "headerSuffix", "contentPrefix", "contentSuffix"]
            if name in ("leftSidebar", "rightSidebar"):
                expected.append(name)
            expected.extend(["productSidebarPrefix", "productSidebarSuffix", "productCategoryPrefix",
                             "productCategorySuffix", "footerPrefix", "footer"])
            with self.subTest(layout=name):
                self.assertEqual(expected, [area.get("name") for area in ordered])
                self.assertEqual(len(areas), len({area.get("priority") for area in areas}))
                self.assertTrue(all(area.get("inheritance") == "1" for area in areas))
                for area in areas:
                    if area.get("name").startswith("product"):
                        self.assertEqual("products/category", area.get("site-type"))

    def test_brick_order_within_page_and_product_templates(self):
        products = ROOT / "quiqqer/products"
        listing = products / "src/QUI/ERP/Products/Controls/Category/ProductList.html"
        sections = {
            ROOT / "template/page.html": (
                'area="headerSuffix"', "$Template->getLayout()",
                "template-brick-footerPrefix", "template/footer/footer.html"
            ),
            products / "types/category.html": (
                "template-brick-productSidebarPrefix", "$ProductList->createFilter()",
                "template-brick-productSidebarSuffix", "$ProductList->create()"
            ),
            listing: (
                "template-brick-productCategoryPrefix", "productList-products-container-real",
                "template-brick-productCategorySuffix"
            ),
        }
        for path, markers in sections.items():
            with self.subTest(template=path.name):
                source = path.read_text()
                positions = [source.index(marker) for marker in markers]
                self.assertEqual(sorted(positions), positions)

    def test_content_bricks_surround_body(self):
        for path in (ROOT / "layout").glob("*.html"):
            source = path.read_text()
            if path.stem == "fullWidth":
                self.assertIn('fullWidthLayout=true', source)
                source = (path.parent / "noSidebar.html").read_text()
                self.assertEqual(2, source.count("general.fullWidth"))
                self.assertEqual(2, source.count("general.noSpacing"))
            with self.subTest(layout=path.stem):
                for area in ("contentPrefix", "contentSuffix"):
                    self.assertIn("getBricksByArea('" + area + "', $Site)", source)
                prefix = source.index("template-brick-contentPrefix")
                suffix = source.index("template-brick-contentSuffix")
                self.assertLess(prefix, source.index("$Template->getBody()"))
                self.assertLess(source.index("$Template->getBody()"), suffix)
                if path.stem in ("leftSidebar", "rightSidebar"):
                    self.assertLess(suffix, source.index("template-brick-" + path.stem))

    def test_full_width_uses_one_grid_and_translated_layout_labels(self):
        page = (ROOT / "template/page.html").read_text()
        self.assertIn("layout/fullWidth'} cologne-grid-container--full-width", page)
        css = (ROOT / "bin/css/style.css").read_text()
        self.assertRegex(css, r"\.cologne-grid-container--full-width\s*\{\s*max-width: none;\s*padding-inline: 0;")
        for path in (ROOT / "locale").glob("*.xml"):
            locales = ElementTree.parse(path)
            for key in ("admin.layout.fullWidth", "admin.layout.fullWidth.description"):
                self.assertTrue(locales.findtext(f".//locale[@name='{key}']/{path.stem}"), path.name)

    def test_editor_examples_match_container_breakpoints(self):
        guide = (ROOT / "skills/content/quiqqer_template_cologne_css_classes.md").read_text()
        css = (ROOT / "bin/css/style.css").read_text()
        for name in ("flexbox-grid", "qui-columns-2", "qui-grid-3"):
            self.assertIn(f'class="{name}"', guide)
            self.assertIn("." + name, css)
        self.assertIn("flex-wrap: wrap", css)
        self.assertEqual(1, css.count("container-type: inline-size"))
        self.assertIn("repeat(2, minmax(0, 1fr))", css)
        self.assertIn("repeat(6, minmax(0, 1fr))", css)
        self.assertIn("@container (42rem <= width < 64rem)", css)
        self.assertIn("@container (width < 42rem)", css)
        self.assertIn("grid-column: 1 / -1", css)
        self.assertIn("gap: var(--qui-layout-gap, var(--spacing, 1.25rem))", css)

    def test_currency_switch_uses_standard_loader_with_theme_and_project_colors(self):
        switch = (ROOT / "bin/javascript/controls/LangCurrencySwitch.js").read_text()
        self.assertIn("'qui/controls/loader/Loader'", switch)
        self.assertIn("new QUILoader()", switch)
        css = (ROOT / "bin/css/variables.css").read_text()
        for key in ("color", "background"):
            self.assertRegex(css, rf"--quiqqer-loader-{key}: var\(--theme--quiqqer-loader-{key},\s*"
                                  rf"var\(--_q-loaderConf-{key},")

    def test_badge_modifiers_override_inherited_base_values(self):
        css = (ROOT / "bin/css/badges.css").read_text()
        for size in ("sm", "lg"):
            self.assertRegex(css, rf"\.chip-{size}\s*\{{\s*--qui-badge-fontSize: var\(--qui-badge-fontSize--{size},")
        for variant in ("neutral", "primary", "secondary", "danger", "success", "warning", "info"):
            block = css.split(f".chip-{variant} {{", 1)[1].split("}", 1)[0]
            for key in ("color", "bgColor"):
                self.assertIn(f"--qui-badge-{key}: var(--qui-badge-{variant}-{key},", block)

    def test_badges_and_chips_share_variants_without_affecting_user_info(self):
        css = (ROOT / "bin/css/badges.css").read_text()
        self.assertIn('@import "badges.css";', (ROOT / "bin/css/style.css").read_text())
        self.assertIn("border: 0;", css)
        self.assertIn("currentColor 8%", css)
        self.assertIn("--qui-radius-pill", css)
        for variant in ("sm", "lg", "neutral", "primary", "secondary", "danger", "success", "warning", "info"):
            self.assertRegex(css, rf"\.badge-{variant},\s*\.chip-{variant}\s*\{{")
        self.assertNotIn(".sui-badge", css)
        control = ROOT / "src/QUI/TemplateCologne/Controls/SimpleUserInfo"
        self.assertIn("cursor: help", control.with_suffix(".css").read_text())
        self.assertIn("data-tooltip=", control.with_suffix(".html").read_text())
