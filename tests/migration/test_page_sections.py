"""Verify the shipped template boundaries and spacing without a QUIQQER runtime."""
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[2]


class PageSections(unittest.TestCase):
    def test_documented_events_follow_template_order(self):
        index = (ROOT / "index.html").read_text()
        page = (ROOT / "template/page.html").read_text()
        source = index.replace('{fetch template="template/page.html"', page)
        docs = (ROOT / "docs/template-events.md").read_text()
        self.assertEqual(
            re.findall(r'template_event name="([^"]+)"', source),
            re.findall(r"^\| `([^`]+)`", docs, re.MULTILINE)
        )

    def test_header_and_page_listener_order(self):
        index = (ROOT / "index.html").read_text()
        page = (ROOT / "template/page.html").read_text()
        styles = (ROOT / "template/head/styles.html").read_text()
        hook = '{template_event name="quiqqer::template::header::afterCSSVariables" Template=$Template}'
        self.assertEqual((index + styles).count(hook), 1)
        self.assertLess(styles.index("variables.css"), styles.index(hook))
        self.assertLess(styles.index(hook), styles.index("style.css"))
        self.assertNotIn('::body::after"', index + page)
        slot = (ROOT / "template/page/breadcrumbSlot.html").read_text()
        fetch = '{fetch template="template/page/breadcrumb.html" pageTitle=$pageTitle Site=$Site Template=$Template}'
        self.assertEqual(slot.count(fetch), 1)
        self.assertLess(slot.index("::beforeBreadcrumb"), slot.index("{$breadcrumbMarkup}"))
        self.assertLess(slot.index("{$breadcrumbMarkup}"), slot.index("::afterBreadcrumb"))
        self.assertNotIn("template_event", (ROOT / "template/page/breadcrumb.html").read_text())
        source = index.replace('{fetch template="template/page.html"', page)
        source = source.replace(fetch.replace("breadcrumb.html", "breadcrumbSlot.html"), slot)
        source = source.replace('{fetch template="template/head/styles.html" Template=$Template}', styles)
        source = source.replace("{$CategoriesMenu}", '{template_event name="categories"}')
        source = source.replace('{fetch template="template/mainMenu.html"', '{template_event name="menu"}')
        generic = "quiqqer::template::"
        cologne = "quiqqer::template-cologne::"
        for menu in (False, True):
            for position in ("afterMenu", "afterHeader", "hidden", "empty"):
                with self.subTest(menu=menu, position=position):
                    conditions = {
                        "$Template->getAttribute('showNav')": menu,
                        "$showBreadcrumb && $breadcrumbAfterMenu": position == "afterMenu",
                        "$showBreadcrumb && !$breadcrumbAfterMenu": position in ("afterHeader", "empty"),
                        "$showCategoryMenu": menu,
                        "$breadcrumbMarkup|trim !== ''": position != "empty"
                    }
                    expected = [
                        generic + "header::afterCSSVariables",
                        cologne + "header::afterCSSStyles", generic + "header::afterCSSstyles",
                        cologne + "header::afterSettingsCSS", generic + "header::afterSettingsCSS",
                        cologne + "body::afterMainMenu", generic + "body::afterMenu",
                        generic + "body::pageBegin", cologne + "body::afterHeader", generic + "body::afterHeader",
                        cologne + "body::afterBreadcrumb", generic + "body::beforeHeaderSuffix",
                        generic + "body::beforeMain", cologne + "body::beforeMain",
                        cologne + "body::afterMain", generic + "body::afterMain"
                    ]
                    if position in ("afterMenu", "afterHeader"):
                        offset = expected.index(generic + ("body::pageBegin" if position == "afterMenu" else "body::afterHeader")) + 1
                        expected[offset:offset] = [generic + "body::beforeBreadcrumb", generic + "body::afterBreadcrumb"]
                    if menu:
                        expected.insert(expected.index(cologne + "body::afterMainMenu"), "menu")
                        expected.insert(expected.index(generic + "body::afterMenu"), "categories")
                    calls = []
                    listeners = {name: lambda event=name: calls.append(event) for name in expected}
                    active = [True]
                    for tag in re.findall(r"\{(?:if |/if|template_event )[^{}]*\}", source):
                        if tag.startswith("{if "):
                            active.append(active[-1] and conditions.get(tag[4:-1], False))
                        elif tag == "{/if}":
                            active.pop()
                        elif active[-1]:
                            name = tag.split('"')[1]
                            if name in listeners:
                                listeners[name]()
                            elif name in (generic + "body::beforeBreadcrumb", generic + "body::afterBreadcrumb"):
                                self.fail(name)
                    self.assertEqual(active, [True])
                    self.assertEqual(calls, expected)

    def test_breadcrumb_label_visibility_keeps_the_legacy_default(self):
        entry = (ROOT / "index.php").read_text()
        template = (ROOT / "template/page/breadcrumb.html").read_text()
        css = (ROOT / "bin/css/style.css").read_text()
        self.assertIn("$templateSettings['breadcrumbShowTitle'] = $breadcrumbAttributes['showTitle'] ?? false;", entry)
        self.assertIn("{if $Template->getAttribute('breadcrumbShowTitle')} cologne-breadcrumb--with-title{/if}", template)
        self.assertNotIn(".cologne-breadcrumb .quiqqer-breadcrumb-title {", css)
        self.assertIn(".cologne-breadcrumb:not(.cologne-breadcrumb--with-title) .quiqqer-breadcrumb-title", css)

    def test_full_width_brick_insets_direct_control_bodies(self):
        css = (ROOT / "bin/css/style.css").read_text()
        start = css.index(".brick-full-width > [data-brickid] > .control-body,")
        rule = css[start:].split("}", 1)[0]
        for side in ("left", "right"):
            self.assertIn(f"padding-{side}: 20px;", rule)

    def test_footer_hooks_surround_both_footer_sizes(self):
        page = (ROOT / "template/page.html").read_text()
        footer = (ROOT / "template/footer/footer.html").read_text()
        source = page.replace('template="template/footer/footer.html"', footer)
        markers = [
            "body::beforeFooter", "body::footer::before", "<footer ",
            "body::footer::start", "getAttribute('showFooter')}",
            'template="template/footer/bricks.html"', 'template="template/footer/predefinedFooter.html"',
            'template="template/footer/copyright.html"', "body::footer::end",
            "</footer>", "body::footer::after", "body::afterFooter"
        ]
        body = source[source.index("body::footer::start"):]
        self.assertIn("{/if}", body.split("body::footer::end")[0].rsplit("toTopBar", 1)[1])
        positions = [source.index(marker, source.index("body::footer::start"))
                     if marker == "getAttribute('showFooter')}" else source.index(marker)
                     for marker in markers]
        self.assertEqual(positions, sorted(positions))
        for marker in markers:
            if marker == "body::beforeFooter":
                self.assertEqual(source.count(marker), 2)
            elif marker.startswith("body::"):
                self.assertEqual(source.count(marker), 1)
        self.assertIn("{$paymentsData['controlParsed']}", (ROOT / "template/footer/predefinedFooter.html").read_text())
        self.assertIn("$urlToRevocationForm", (ROOT / "template/footer/copyright.html").read_text())
        self.assertEqual(footer.count('template="template/socialLinks.html"'), 1)
        self.assertEqual(footer.count('template="template/footer/bricks.html"'), 1)
        self.assertEqual(footer.count("{$footerBricks}"), 1)
        self.assertLess(footer.index("{$footerBricks}"), footer.index("filterFooterSocialLinks("))
        self.assertIn('{if $footerLinks}\n                <div class="cologne-grid-container cologne-footer-social">', footer)

    def test_footer_event_paths_with_local_listeners(self):
        page = (ROOT / "template/page.html").read_text()
        footer = (ROOT / "template/footer/footer.html").read_text()
        fragment = page[page.index('{template_event name="quiqqer::template::body::beforeFooter"'):]
        fragment = re.sub(r'\{fetch template="template/footer/footer.html"[^}]*}', lambda _: footer, fragment)
        prefix = "quiqqer::template-cologne::body::"
        expected = ["quiqqer::template::body::beforeFooter", prefix + "beforeFooter"]
        expected.extend("quiqqer::template::body::footer::" + phase for phase in ("before", "start", "end", "after"))
        expected.extend([prefix + "afterFooter", "quiqqer::template::body::pageEnd"])

        # Track the outer footer switch only. Nested optional features must not gate any hook.
        for large in (False, True):
            with self.subTest(large=large):
                output = []
                listeners = {name: lambda event=name: output.append(event) for name in expected}
                active = [True]
                for tag in re.findall(r"\{[^{}]*}", fragment):
                    if tag.startswith("{if "):
                        condition = tag == "{if $Template->getAttribute('showFooter')}"
                        active.append(active[-1] and large and condition)
                    elif tag == "{/if}":
                        active.pop()
                    elif active[-1] and tag.startswith("{template_event "):
                        listeners[tag.split('"')[1]]()
                self.assertEqual(active, [True])
                self.assertEqual(output, expected)

    def test_header_events_and_image_tags(self):
        paths = [
            ROOT / "template/page/pageHeader.html",
            ROOT / "quiqqer/products/types/category.html",
            ROOT / "quiqqer/productsearch/types/search.html",
            *sorted((ROOT / "layout").glob("*.html"))
        ]
        for path in paths:
            source = path.read_text()
            if "image_emotion" not in source:
                continue
            with self.subTest(path=path.name):
                self.assertNotIn("background-image:", source)
                self.assertIn('alt="" title="" aria-hidden="true" class="cologne-emotion-image"', source)
                self.assertIn("$Site->getAttribute('short')|trim !== ''", source)
                self.assertNotIn("{$Site->getAttribute('short')|nl2br}", source)
                self.assertEqual(source.count('class="cologne-emotion-image"'), 1)
                self.assertIn("style=\"{$headerTextStyle|escape:'html'}\"", source)
                self.assertRegex(source, r'\{image src=[^}]+class="cologne-emotion-image"\}')
                self.assertEqual(source.count("body::header::end"), source.count("body::header::before"))
                headers = source[source.index("body::header::before"):]
                events = re.findall(r"body::header::(\w+)|(<header class=[^>]+>|</header>)", headers)
                order = [event or ("open" if tag.startswith("<header") else "close")
                         for event, tag in events]
                expected = ["before", "open", "start", "end", "close", "after"]
                if path.name == "pageHeader.html":
                    self.assertIn("isset($Template) && $Template", source)
                    self.assertEqual(source.count("{if $hasTemplate}{template_event"), 4)
                    self.assertIn("{if $emotion || ($allowFallback && ($showTitle || $showShort))}", source)
                    self.assertIn("!$Site->existsAttribute('content-header') || $Site->getAttribute('content-header')", source)
                else:
                    expected *= 2
                self.assertEqual(order, expected)
        css = (ROOT / "bin/css/style.css").read_text()
        self.assertIn("object-fit: cover;", css)
        self.assertIn("object-position: var(--qui-header-img-position);",
                      (ROOT / "src/QUI/TemplateCologne/settings.css.php").read_text())

    def test_brick_spacing_and_control_padding(self):
        css = (ROOT / "bin/css/style.css").read_text()
        areas = ":is(.template-brick-topBanner, .template-brick-headerSuffix, .template-brick-footerPrefix)"
        for wrapper in ("", " > .cologne-brick"):
            self.assertIn(areas + wrapper + " > .template-grid-row", css)
            self.assertIn(areas + wrapper + " > .template-grid-row.brick-no-spacing", css)
        self.assertIn("margin-block: 0;\n    padding-block: var(--qui-cologne-brick-spacing, 2em);", css)
        self.assertIn(".template-grid-row.brick-no-spacing {\n    padding-block: 0;", css)
        self.assertIn("--qui-cologne-row-spacer: 3rem;", css)
        self.assertIn("@media (max-width: 767px)", css)
        self.assertIn("--qui-cologne-row-spacer: 2rem;", css)
        page = (ROOT / "template/page.html").read_text()
        for area in ("headerSuffix", "footerPrefix"):
            if area == "headerSuffix":
                self.assertIn('bricks=$headerSuffix area="headerSuffix"', page)
                section = (ROOT / "template/brickBand.html").read_text()
            else:
                section = page.split("{foreach $" + area + " as $Brick}", 1)[1].split("{/foreach}", 1)[0]
            self.assertIn("getSetting( 'general.fullWidth' )", section)
            self.assertIn("getBrickSpacing($Brick)", section)
            self.assertIn("style=\"{$spacing|escape:'html'}\"", section)
            self.assertEqual(section.count("{$Brick->create()}"), 1)
            self.assertNotIn("SimpleGoogleMaps", section)
        self.assertIn(".brick-full-width .control-content {\n    padding-left: 20px;", css)
        for path in [ROOT / "template/page.html", *(ROOT / "layout").glob("*.html")]:
            source = path.read_text()
            self.assertEqual(source.count("getSetting('general.noSpacing')"), source.count("{$Brick->create()}"))
        buttons = (ROOT / "bin/css/buttons.css").read_text()
        for size, scale in (("sm", ".875em"), ("lg", "1.25em")):
            self.assertIn("font-size: " + scale, buttons.split(".btn-" + size + " {", 1)[1].split("}", 1)[0])
