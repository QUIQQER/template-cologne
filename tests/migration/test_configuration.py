"""Check the package configuration and template contracts without a running shop."""
from html import escape
import json
import re
from pathlib import Path
import unittest
from xml.etree import ElementTree as ET


ROOT = Path(__file__).resolve().parents[2]


class Configuration(unittest.TestCase):
    def test_demo_styles_are_opt_in_and_scoped_to_demo_bricks(self):
        settings = ET.parse(ROOT / "settings.xml")
        option = settings.find(".//conf[@name='includeDemoStyling']")
        self.assertEqual(option.findtext("type"), "bool")
        self.assertEqual(option.findtext("defaultvalue"), "0")
        demo = ET.parse(ROOT / "demodata.xml")
        css = (ROOT / "bin/css/demo.css").read_text()
        for brick, marker, control in [
            ("contact", "demo-contact", "quiqqer-simple-contact"),
            ("advantages", "demo-boxes", "quiqqer-boxContentAdvanced-entry"),
            ("startpageHeader", "demo-wallpaper", "wallpaperText")
        ]:
            attributes = demo.find(f"./bricks/brick[@identifier='brick.{brick}']/attributes")
            for name in ("settings", "classes"):
                data = json.loads(attributes.findtext(f"attribute[@name='{name}']"))
                self.assertIn(marker, data["classes"] if name == "settings" else data)
            self.assertIn(f".brick-container__{marker} .{control}", css)
        for selector in re.findall(r"^\s*(\.[^\n{]+)\s*\{", css, re.MULTILINE):
            self.assertTrue(selector.startswith(".brick-container__demo-"))

    def test_empty_breadcrumb_keeps_only_an_available_title(self):
        source = (ROOT / "template/page/breadcrumb.html").read_text()
        self.assertIn("{if $Breadcrumb}{$Breadcrumb->create()}{/if}", source)
        self.assertIn("{if $showBreadcrumbTitle || $breadcrumbHtml|trim !== ''}", source)
        self.assertRegex(source, r"\{if \$showBreadcrumbTitle\}\s*<h1")
        self.assertRegex(source, r"""\{if \$breadcrumbHtml\|trim !== ''\}\s*<div class="cologne-breadcrumb-nav """)
        self.assertRegex(source, r"\{\$breadcrumbHtml\}\s*</div>\s*\{/if\}")

    def test_header_banner_and_overline(self):
        header = (ROOT / "index.html").read_text()
        self.assertNotIn("SCROLL_OFFSET = 80", header)
        self.assertIn("getBricksByArea('topBanner', $Site)", header)
        self.assertIn("{if !empty($topBanner)}", header)
        self.assertLess(header.index('area="topBanner"'), header.index('template/topBar.html'))
        self.assertLess(header.index('template/topBar.html'), header.index('template/mainMenu.html'))
        self.assertIn('data-tpl-overline=', header)
        self.assertIn('data-tpl-overline-color=', header)
        self.assertIn('bin/css/overline.css', (ROOT / "template/head/styles.html").read_text())
        css = (ROOT / "bin/css/overline.css").read_text()
        settings = ET.parse(ROOT / "settings.xml")
        for value in settings.findall(".//select[@conf='templateCologne.settings.overline.style']/option"):
            variant = value.get("value")
            if variant != "plain":
                self.assertIn(".overline--" + variant, css)
                self.assertIn(f'[data-tpl-overline="{variant}"] .overline:not(', css)
        self.assertIn("counter-reset: tpl-overline", css)
        self.assertIn("counter-increment: tpl-overline", css)
        self.assertIn(".overline + :is(h1", css)
        self.assertIn(".overline.overline-neutral", css)
        self.assertIn(".overline.overline-primary", css)
        keys = [node.get("var") for node in settings.iter("locale") if "overline." in node.get("var", "")]
        keys += ["area.topBanner.title", "area.topBanner.description"]
        for field in ("text.fontSize", "text.fontWeight", "heading.fontWeight"):
            name = "typography." + field
            self.assertIsNotNone(settings.find(f".//conf[@name='{name}']"))
            control = settings.find(f".//*[@conf='templateCologne.settings.{name}']")
            self.assertEqual(control.find("text/locale").get("var"), "settings." + name)
            keys.append("settings." + name)
        for path in (ROOT / "locale").glob("*.xml"):
            locales = ET.parse(path)
            for key in keys:
                self.assertTrue(locales.findtext(f".//locale[@name='{key}']/{path.stem}"), path.name)

    def test_page_appearance_controls_and_locales(self):
        settings = ET.parse(ROOT / "settings.xml")
        prefix = "templateCologne.settings."
        fields = {
            "breadcrumb.appearance": ("default", ["none", "default", "subtle-surface", "pill-surface", "pill-border"]),
            "breadcrumb.spacing": ("normal", ["disabled", "small", "normal", "large"]),
            "footer.backgroundImageEnabled": ("0", []),
            "footer.backgroundImage": ("", []),
            "footer.backgroundImageFit": ("cover", ["cover", "contain"]),
            "footer.backgroundImagePosition": ("center center", [
                f"{x} {y}" for y in ("top", "center", "bottom") for x in ("left", "center", "right")
            ])
        }
        labels = set()
        for key, (default, options) in fields.items():
            self.assertEqual(settings.findtext(f".//conf[@name='{key}']/defaultvalue"), default)
            field = settings.find(f".//*[@conf='{prefix}{key}']")
            self.assertEqual([option.get("value") for option in field.findall("option")], options)
            if key.startswith("footer.") and not key.endswith("Enabled"):
                self.assertEqual(field.get("data-dependency"), prefix + "footer.backgroundImageEnabled")
                self.assertEqual(field.get("data-dependency-options"), "1")
            labels.update(node.get("var") for node in field.iter("locale"))
        self.assertEqual(settings.find(f".//input[@conf='{prefix}footer.backgroundImage']").get("class"), "media-image")
        for path in (ROOT / "locale").glob("*.xml"):
            locales = ET.parse(path)
            for label in labels:
                self.assertTrue(locales.findtext(f".//locale[@name='{label}']/{path.stem}"), path.name)

    def test_page_appearance_template_scope(self):
        footer = (ROOT / "template/footer/footer.html").read_text()
        visible = footer.split("{if $Template->getAttribute('showFooter')}", 1)[1]
        self.assertIn("{if !empty($footerImage)}", visible.split("{image src=$footerImage", 1)[0])
        self.assertIn("{image src=$footerImage", visible.split("{/if}", 1)[0])
        self.assertIn('alt="" loading="lazy"', footer)
        self.assertIn('aria-hidden="true"', footer)
        breadcrumb = (ROOT / "template/page/breadcrumb.html").read_text()
        self.assertLess(breadcrumb.index("</h1>"), breadcrumb.index("cologne-breadcrumb-nav"))
        utils = (ROOT / "src/QUI/TemplateCologne/Utils.php").read_text()
        self.assertIn("'paddingBlock' => 'var(--qui-cologne-breadcrumb-spacing)'", utils)
        self.assertEqual(breadcrumb.count("->create()"), 1)

    def test_config_cache_excludes_previous_layout_and_logo_settings(self):
        source = (ROOT / "src/QUI/TemplateCologne/Utils.php").read_text()
        key = source.split("$cacheName .=", 1)[1].split(";", 1)[0]
        self.assertIn("$showNav", key)
        self.assertIn("$showFooter", key)
        self.assertNotIn("'/palette-v1'", key)
        self.assertNotIn("'/settings-v10'", key)
        self.assertIn("'/settings-v11'", key)

    def test_navigation_settings_and_locales(self):
        settings = ET.parse(ROOT / "settings.xml")
        site = ET.parse(ROOT / "site.xml")
        threshold = "templateCologne.showNavAfterScroll"
        self.assertIsNotNone(site.find(f".//input[@conf='{threshold}']"))
        self.assertIn(threshold, [node.text for node in site.findall(".//attribute")])
        self.assertEqual(settings.find(".//conf[@name='showToTopBar']/defaultvalue").text, "0")
        styles = settings.find(".//select[@conf='templateCologne.settings.toTopBarStyle']")
        self.assertEqual(
            [option.get("value") for option in styles.findall("option")],
            ["default", "outline", "outline-light", "badge", "dashed", "stacked"]
        )
        keys = {node.get("var") for node in styles.iter("locale")}
        nav = settings.find(".//select[@conf='templateCologne.settings.navStyle']")
        self.assertEqual(["default", "defaultWithBigButtons", "pill"],
                         [option.get("value") for option in nav.findall("option")])
        width = settings.find(".//input[@conf='templateCologne.settings.navMaxWidth']")
        keys.update(node.get("var") for node in nav.iter("locale"))
        keys.update(node.get("var") for node in width.iter("locale"))
        keys.add("template.mobileSocial.title")
        keys.add("siteSettings.showNavAfterScroll.desc")
        for path in (ROOT / "locale").glob("*.xml"):
            locales = ET.parse(path)
            names = {node.get("name") for node in locales.iter("locale")}
            self.assertFalse(keys - names, path.name)

    def test_head_order_and_thin_layout(self):
        head = (ROOT / "index.html").read_text()
        markers = ["template/head/styles.html", "header::afterCSSStyles", "{$settingsCSS}",
                   "header::afterSettingsCSS", "template-cologne::header::end", "template::header::end"]
        positions = [head.index(marker) for marker in markers]
        self.assertEqual(positions, sorted(positions))
        self.assertIn("{$siteType}", head)
        source = (ROOT / "src/QUI/TemplateCologne/Utils.php").read_text()
        thin = source.split("case 'layout/noSidebarThin':", 1)[1].split("break;", 1)[0]
        wide = source.split("case 'layout/noSidebar':", 1)[1].split("break;", 1)[0]
        self.assertIn("'layout-no-sidebar layout-no-sidebar-thin'", thin)
        self.assertIn("'layout-no-sidebar'", wide)
        css = (ROOT / "bin/css/style.css").read_text()
        self.assertIn("max-width: 800px;", css.split(".main-no-sidebar-thin {", 1)[1].split("}", 1)[0])

    def test_editor_background_and_lead_scope(self):
        css = (ROOT / "bin/css/style.css").read_text()
        variables = (ROOT / "bin/css/variables.css").read_text()
        self.assertIn("--qui-colors-background: var(--theme--qui-colors-background, "
                      "var(--_q-controlConf-cologne-background, #fff));", variables)
        for selector in ("html", "body", ".slideout-panel"):
            rule = css.split("\n" + selector + " {", 1)[1].split("}", 1)[0]
            self.assertIn("var(--qui-colors-background, #fff)", rule)
        self.assertNotIn("background", (ROOT / "bin/css/editor/editor.css").read_text())
        scope = css.split("@scope (.default-content) to (", 1)[1]
        self.assertIn(".text-lead {", scope)
        self.assertIn("var(--qui-text-lead,", scope)
        self.assertEqual(css.count(".text-lead {"), 1)

    def test_editor_uses_the_editorial_scope(self):
        editor = ET.parse(ROOT / "settings.xml").find("./project/wysiwyg")
        self.assertIn("page-content", editor.get("class").split())
        self.assertIn("default-content", editor.get("class").split())
        self.assertTrue(any(css.get("src").endswith("/bin/css/style.css") for css in editor))
        css = (ROOT / "bin/css/style.css").read_text()
        scope = css.split("@scope (.default-content) to (", 1)[1]
        for selector in ("table {", "video {"):
            self.assertIn(selector, scope)
        for layout in (ROOT / "layout").glob("*.html"):
            source = layout.read_text()
            if "getBody()" not in source:
                self.assertIn('include file="./noSidebar.html"', source)
                continue
            with self.subTest(layout=layout.name):
                self.assertEqual(source.count("getBody()"), 1)
                self.assertIn("$cologneBody|trim !== ''", source)
                self.assertNotIn("default-content", source)
                self.assertLess(source.index("</header>"), source.index("{$cologneBody}"))
                self.assertEqual(source.count("<h1>{$Site->getAttribute('title')"), 2)
                self.assertEqual(source.count("$Site->getAttribute('title')|trim !== ''"), 3)

    def test_breadcrumb_slots_preserve_event_order_and_title(self):
        page = (ROOT / "template/page.html").read_text()
        before, after = page.split("template-cologne::body::afterHeader")
        for slot, condition in [(before, "$breadcrumbAfterMenu"), (after, "!$breadcrumbAfterMenu")]:
            self.assertIn("{if $showBreadcrumb && " + condition + "}", slot)
            self.assertEqual(slot.count('template="template/page/breadcrumbSlot.html" pageTitle=$pageTitle'), 1)
        self.assertLess(before.index("breadcrumbSlot.html"), before.index("pageHeader.html"))
        self.assertLess(after.index("breadcrumbSlot.html"), after.index("body::afterBreadcrumb"))
        self.assertEqual(page.count("body::afterBreadcrumb"), 1)
        self.assertIn(r"new QUI\Controls\Breadcrumb(", (ROOT / "index.php").read_text())
        entry = (ROOT / "index.php").read_text()
        self.assertLess(entry.index("Utils::getConfig("), entry.index("BreadcrumbSettings::apply("))
        self.assertLess(entry.index("BreadcrumbSettings::apply("), entry.index("$Template->setAttributes("))

    def test_logo_hover_title_preserves_the_accessible_name(self):
        for path in ["template/menu/menuPrefix.html", "template/page/titleBar.html"]:
            source = (ROOT / path).read_text()
            link = source.split('<a href="{$homeUrl', 1)[1].split('{if $logoHtml|trim}', 1)[0].strip().removesuffix('>')
            self.assertIn("getAttribute('logoTitle')|default:''", source)
            self.assertIn("getAttribute('title')|trim|default:$Project->getTitle()|escape:'html'", link)
            prefix, optional = link.split("{if $logoTitle !== ''}")
            attribute, suffix = optional.split("{/if}")
            self.assertEqual(suffix, "")
            self.assertIn('aria-label=', prefix)
            for title in ['„Laden“ & "Markt" <1>', 'Shop "A" & B', '', '0']:
                with self.subTest(path=path, title=title):
                    markup = attribute.replace("{$logoTitle|escape:'html'}", escape(title, quote=True))
                    node = ET.fromstring('<a aria-label="Home"' + (markup if title else '') + '/>')
                    self.assertEqual(node.get('aria-label'), 'Home')
                    self.assertEqual(node.get('title'), title or None)

    def test_home_link_survives_missing_logo(self):
        for path in ["template/menu/menuPrefix.html", "template/page/titleBar.html"]:
            source = (ROOT / path).read_text()
            self.assertLess(source.index("{assign var=logoHtml value=''}"), source.index("{if $Logo}"))
            self.assertLess(source.index("{/if}", source.index("{image image=$Logo")), source.index("{if $homeUrl}"))
            link = source.split('<a href="{$homeUrl', 1)[1].split('</a>', 1)[0]
            image, fallback = link.split("{if $logoHtml|trim}", 1)[1].split("{else}", 1)
            self.assertIn("{$logoHtml}", image)
            self.assertIn("{$Home->getAttribute('title')|trim|default:$Project->getTitle()|escape:'html'}", fallback)
        preview = ET.parse(ROOT / "package.xml").find("./package/preview/image")
        path = preview.get("src").removeprefix("URL_OPT_DIR/quiqqer/template-cologne/")
        self.assertTrue((ROOT / path).read_bytes().startswith(b"\x89PNG\r\n\x1a\n"))

    def test_navigation_controls_keep_their_template_guards(self):
        top = (ROOT / "template/topBar.html").read_text()
        footer = (ROOT / "template/footer/copyright.html").read_text()
        suffix = (ROOT / "template/menu/menuSuffix.html").read_text()
        account = (ROOT / "template/menu/account.html").read_text()
        self.assertEqual(account.count('Controls\\UserIcon'), 1)
        self.assertIn("getAttribute('accountPosition') === 'topbar'", top)
        self.assertLess(suffix.index("=== 'before'"), suffix.index("getBricksByArea('navAction'"))
        self.assertLess(suffix.index("getBricksByArea('navAction'"), suffix.index("=== 'after'"))
        self.assertIn("getAttribute('showFooterLanguageSwitch')", footer)
        self.assertIn("getAttribute('showFooter')", (ROOT / "template/footer/footer.html").read_text())
        self.assertIn("getAttribute('showTopbarLanguageSwitch') && "
                      "$Template->getAttribute('showTopbarCurrencySwitch')", top)
        self.assertEqual(top.count("LanguageSwitches"), 1)
        self.assertIn("buttonShowFlag=$Template->getAttribute('languageButtonShowFlag')", top)
        self.assertIn("buttonText=$Template->getAttribute('languageButtonText')", top)
        self.assertIn('template="template/socialLinks.html"', top)
        links = (ROOT / "template/socialLinks.html").read_text()
        self.assertIn('href="{$link.url|escape:\'html\'}"', links)
        self.assertIn('aria-label="{$name|escape:\'html\'}"', links)
        self.assertIn('rel="noopener noreferrer"', links)
        self.assertEqual(footer.count("LanguageSwitches"), 1)
        self.assertNotIn("CurrencySwitch", footer)
        self.assertIn('onQuiqqerMenuMobileMenuCreate', (ROOT / "events.xml").read_text())

    def test_logo_variants_require_a_rendered_image(self):
        menu = (ROOT / "template/menu/menuPrefix.html").read_text()
        checkout = (ROOT / "template/page/titleBar.html").read_text()
        self.assertIn("{if $variantHtml|trim}", menu)
        self.assertIn("{$logoHtml}", menu)
        self.assertNotIn("navigationLogoVariants", checkout)
        css = (ROOT / "bin/css/style.css").read_text()
        self.assertIn("min(100%, var(--qui-cologne-logo-max-width, 100%))", css)
        self.assertIn(".cologne-titleBar .logo {", css)
        self.assertIn("width: var(--qui-cologne-logo-width, auto);", css)
        for template in (menu, checkout):
            self.assertIn("getAttribute('logoWidth')", template)
            self.assertIn("getAttribute('logoHeight')", template)
        self.assertIn("object-fit: contain;", css)
        dark = css.split("@media (prefers-color-scheme: dark)", 1)[1]
        self.assertIn('.cologne-header-logo-link:has(> [data-logo-variant="dark"]) > [data-logo-variant="dark"]', dark)
        self.assertIn(".cologne-header:not(.cologne-header-fixed)", css)
        self.assertLess(css.index('data-logo-variant="dark"'), css.index('data-logo-variant="transparent"'))

    def test_new_settings_and_translations(self):
        settings = ET.parse(ROOT / "settings.xml")
        site = ET.parse(ROOT / "site.xml")
        for name, default in [("logoWidth", "0"), ("logoMaxWidth", "0"), ("breadcrumb.position", "afterHeader")]:
            self.assertEqual(settings.findtext(f".//conf[@name='{name}']/defaultvalue"), default)
        keys = set()
        for xml in (settings, site):
            for field in xml.findall(".//*[@conf]"):
                if ".social." in field.get("conf") or field.get("conf").endswith((
                                               ".currencyLangSwitch.languageDisplay",
                                               ".logoWidth", ".logoMaxWidth", ".logoDark", ".navInitialTransparentLogo",
                                               ".breadcrumb.position", ".breadcrumb.visibility")):
                    keys.update(label.get("var") for label in field.iter("locale"))
        for file in (ROOT / "locale").glob("*.xml"):
            locales = ET.parse(file)
            for key in keys:
                with self.subTest(language=file.stem, key=key):
                    labels = locales.findall(f".//locale[@name='{key}']")
                    self.assertEqual(len(labels), 1)
                    self.assertTrue(labels[0].findtext(file.stem))


if __name__ == "__main__":
    unittest.main()
