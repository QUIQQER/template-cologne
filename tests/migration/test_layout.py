"""Check the layout contracts independently of browser availability."""
from pathlib import Path
import re
import unittest
from urllib.parse import urljoin, urlsplit
import xml.etree.ElementTree as ET


CSS = Path(__file__).resolve().parents[2] / "bin/css"
STYLE = (CSS / "style.css").read_text() + (CSS / "footer.css").read_text()
EDITORIAL = STYLE.split("@scope (.default-content) to (", 1)[1]
LIMITS, CONTENT = EDITORIAL.split(") {", 1)


def rule(selector, source=STYLE):
    match = re.search(r"^\s*" + re.escape(selector) + r"\s*\{([^{}]*)\}", source, re.M)
    if not match:
        raise AssertionError(f"Missing CSS rule for {selector}")
    return match[1]


class Layout(unittest.TestCase):
    def test_font_size_utilities_preserve_cologne_defaults(self):
        variables = (CSS / "variables.css").read_text()
        self.assertIn("--qui-fs-xs: var(--theme--qui-fs-xs, 0.75rem);", variables)
        self.assertIn("var(--theme--qui-fs-xs, var(--font-size-sm))", rule(".fs-xs", variables))
        for size in ("xl", "2xl", "3xl", "4xl", "5xl", "6xl"):
            self.assertIn(f"font-size: var(--qui-fs-{size});", rule(".fs-" + size, variables))
            self.assertIn(f"--qui-fs-{size}: var(--theme--qui-fs-{size},", variables)
            self.assertRegex(variables, rf"--qui-fs-{size}: [^;]*clamp\([^;]*vw")
        self.assertIn("font-size: var(--font-size);", rule(".fs-body", variables))
        self.assertIn("var(--_q-controlConf-cologne-text-size, 14px)", variables)
        self.assertIn("--font-size-sm: 12px;", variables)
        self.assertIn("--font-size-lg: 16px;", variables)
        self.assertIn("var(--theme--qui-fs-md, var(--font-size-lg))", rule(".fs-md", variables))
        self.assertIn("var(--theme--qui-fs-lg, 1.25rem)", rule(".fs-lg", variables))
        self.assertIn("--qui-fs-md: var(--theme--qui-fs-md, 1.25rem);", variables)
        legends = re.findall(r"^legend\s*\{([^{}]*)\}", (CSS / "form.css").read_text(), re.M)
        self.assertIn("font-size: var(--qui-fs-md, 1.25rem);", legends[-1])

    def test_full_width_content_tiers_and_appearance_layers(self):
        full = rule(".cologne-grid-container--full-width .qui-content-grid")
        self.assertIn("var(--qui-page-contentSize, 1160px)", full)
        self.assertIn("var(--qui-page-wideSize, 1260px)", full)
        self.assertIn("calc(100% - 40px)", full)
        narrow = rule(".qui-content-grid > .qui-content-narrow")
        self.assertIn("max-width: var(--qui-page-narrowSize, 800px);", narrow)
        self.assertIn("width: 100%;", narrow)
        self.assertIn("margin-inline: auto;", rule(".qui-content-grid > *"))
        self.assertIn("display: grid;", rule(".qui-content-grid"))
        self.assertIn("width: 100%;", rule(".qui-content-grid > .qui-content-full"))
        self.assertIn("var(--qui-page-wideSize,", rule(".qui-content-grid"))
        self.assertIn("var(--_wide-width)", rule(".qui-content-grid > .qui-content-wide"))
        self.assertIn("var(--qui-page-narrowSize, 800px)", rule(".qui-content-grid.qui-content-grid--narrow"))
        self.assertNotIn("isolation:", rule(".template-footer"))
        self.assertNotIn("position:", rule(".template-footer"))
        layered = rule(".template-footer:has(> .template-footer-background)")
        self.assertIn("isolation: isolate", layered)
        self.assertIn("position: relative", layered)
        self.assertIn("pointer-events: none", rule(".template-footer-background"))
        self.assertIn("var(--_footerBackground)", rule(".template-footer-background::after"))
        self.assertIn("min-height: 100px", rule(".cologne-breadcrumb"))
        self.assertIn("var(--qui-cologne-breadcrumb-spacing, var(--_q-controlConf-breadcrumb-spacing, 1rem))",
                      rule(".cologne-breadcrumb-nav"))
        self.assertIn("--qui-cologne-breadcrumb-spacing: var(--_breadcrumbSpacing)",
                      rule(".cologne-breadcrumb-nav .quiqqer-core-controls-breadcrumb"))

    def test_footer_spacing_preserves_defaults_and_independent_overrides(self):
        self.assertIn("padding-top: var(--qui-cologne-footer-padding-top, 2em);", rule(".template-footer"))
        brick = rule(".template-footer-bricks-entry")
        for side in ("top", "bottom"):
            self.assertIn(
                f"margin-{side}: var(--qui-tpl-spacing--{side}, "
                "var(--qui-cologne-footer-brick-margin, var(--spacing-sm, 1rem)));",
                brick,
            )

    def test_native_scroll_padding_reserves_space_before_the_menu_pins(self):
        self.assertNotIn("scroll-padding", rule("html"))
        height = "var(--qui-cologne-fixed-header-height, 60px)"
        self.assertIn(f"--_qui-cologne-header-height: {height};", rule(".cologne-header-fixed"))
        self.assertIn("height: var(--_qui-cologne-header-height, 100px);", rule(".cologne-header"))
        menu = (CSS.parents[1] / "template/mainMenu.html").read_text()
        self.assertIn('class="cologne-header ', menu)
        padding = rule("html:has(.cologne-header:not([hidden]))")
        self.assertIn("scroll-padding-top: var(--qui-scroll-padding,", padding)
        self.assertIn(f"var(--qui-template-scrollMarginTop, calc({height} + 10px))", padding)

    def test_address_shares_paragraph_spacing_without_a_top_gap(self):
        spacing = rule("p,\naddress")
        self.assertIn("margin-bottom: 1.3rem;", spacing)
        self.assertNotIn("margin-top", spacing)
        self.assertIn("font-style: normal;", rule("address"))

    def test_page_header_measure_and_padding(self):
        measure = re.search(r":where\(([^{}]+)\) > :is\(h1, \.page-content-emotion-short\)\s*\{([^{}]+)\}", STYLE)
        self.assertIsNotNone(measure)
        for selector in (".page-header-container .template-grid-container",
                         ".page-content-header-emotion-container",
                         ".page-content-header:not(.product-data *)"):
            self.assertIn(selector, measure[1])
        for declaration in ("width: 100%;", "max-width: 50rem;", "overflow-wrap: anywhere;"):
            self.assertIn(declaration, measure[2])

        products = (CSS / "products.css").read_text()
        for container in (rule(".page-header-container"), rule(".page-content-header-emotion-container", products)):
            self.assertIn("padding-block: var(--qui-cologne-page-header-padding-block, 1em);", container)
            self.assertIn("padding-inline: 1em;", container)

    def test_image_header_color_and_alignment_survive_heading_theme_and_width_limit(self):
        selector = (":is(.page-header-container .template-grid-container, .page-content-header-emotion-container)"
                    " > :is(h1, .page-content-emotion-short)")
        block = rule(selector)
        self.assertIn("color: inherit;", block)
        for side in ("left", "right"):
            self.assertIn(f"margin-{side}: var(--_q-controlConf-header-margin-{side}, 0);", block)

    def test_header_text_in_shop_templates(self):
        package = CSS.parents[1]
        page = (package / "template/page.html").read_text()
        self.assertIn("$header == 'afterNav'", page)
        self.assertIn('template="template/page/pageHeader.html"', page)
        after_nav = (package / "template/page/pageHeader.html").read_text()
        self.assertIn('class="page-header-container"', after_nav)
        self.assertIn('class="template-grid-container"', after_nav)
        for path in ("quiqqer/products/types/category.html", "quiqqer/productsearch/types/search.html"):
            with self.subTest(template=path):
                source = (package / path).read_text()
                self.assertIn("$header == 'beforeContent'", source)
                image = source.split('class="page-content-header-emotion-container"', 1)[1]
                self.assertIn("{$headerTextStyle|escape:'html'}", image.split(">", 1)[0])
                plain = source.split('<header class="page-content-header">', 1)[1]
                for header in (after_nav, image, plain):
                    content = header.split("</header>", 1)[0]
                    self.assertIn("<h1>", content)
                    self.assertIn('class="page-content-emotion-short"', content)

    def test_copyright_divider_tracks_footer_background(self):
        footer = rule(".template-footer")
        self.assertIn("--_footerBackground: var(--qui-cologne-footer-background, #f8f8f8);", footer)
        self.assertIn("background: var(--_footerBackground);", footer)
        copyright = rule(".cologne-footer-copyright")
        self.assertIn("border-top: 1px solid var(--qui-cologne-footer-copyright-border-color, #ddd);", copyright)
        supported = STYLE.split("@supports (color: color-mix(in srgb, white, black)) {", 1)[1]
        divider = rule(".cologne-footer-copyright", supported)
        self.assertIn("border-top-color: var(--qui-cologne-footer-copyright-border-color,", divider)
        self.assertIn("color-mix(in srgb, var(--_footerBackground) 90%, black 10%)", divider)
        template = (CSS.parents[1] / "template/footer/footer.html").read_text()
        self.assertEqual(template.count('template="template/footer/copyright.html"'), 1)

    def test_submenu_background_prefers_control_hook(self):
        menu = rule(".quiqqer-menu-megaMenu")
        self.assertIn("var(--qui-megaMenu-submenu-bgColor, var(--qui-cologne-nav-submenu-background, #fff))", menu)
        self.assertIn("background: var(--_submenuBackground);", rule(".quiqqer-menu-megaMenu-children-simple"))
        variants = ",\n".join(".quiqqer-menu-megaMenu-children-" + name
                              for name in ("standard", "icons-list", "iconsDesc", "image"))
        self.assertIn("background: var(--_submenuBackground);", rule(variants))

    def test_muted_color_and_breadcrumb_inheritance(self):
        variables = rule(":root", (CSS / "variables.css").read_text())
        self.assertIn("--_qui-cologne-muted-default: #555e68;", variables)
        self.assertIn("--text-muted: var(--theme--qui-colors-text-muted, "
                      "var(--_qui-cologne-muted-mix, var(--_qui-cologne-muted-default)));", variables)
        supported = (CSS / "variables.css").read_text().split("@supports (color: color-mix(in srgb, black, white)) {", 1)
        self.assertEqual(len(supported), 2)
        self.assertIn("var(--qui-colors-text, var(--_qui-cologne-muted-default)) 80%", rule(":root", supported[1]))
        self.assertIn("--qui-colors-text-muted: var(--text-muted);", variables)
        self.assertIn("--qui-colors-muted: var(--qui-colors-text-muted);", variables)
        for filename, selector in [
            ("style.css", ".qui-products-price-display-vat"),
            ("style.css", ".quiqqer-breadcrumb ul li"),
            ("form.css", ".form-text"),
            ("style.css", ".qui-window-popup-title .qui-window-popup-title-close"),
            ("../../src/QUI/TemplateCologne/Controls/LangCurrencySwitch.css",
             ".lcs-button.lcs-button__no-hover:hover .lcs-button-currency-code.text-muted"),
            ("order.css", ".quiqqer-order-basket-articles-article-productno"),
        ]:
            self.assertIn("color: var(--qui-colors-text-muted, var(--text-muted));",
                          rule(selector, (CSS / filename).read_text()))
        self.assertIn(".text-muted,\n.qui-products-price-display-vat", STYLE)
        self.assertIn("color: inherit;", rule(".quiqqer-breadcrumb ul li:last-child"))
        self.assertIn("color: inherit;", rule(".quiqqer-breadcrumb-link"))

    def test_color_utilities_and_centered_buttons(self):
        palette = (CSS / "color-utilities.css").read_text()
        self.assertIn('@import "color-utilities.css";', STYLE)
        for name in ("primary", "secondary", "success", "danger", "warning", "info", "gray", "light", "dark"):
            for shade in (25, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950):
                token = f"var(--qui-colors-{name}-{shade},"
                for prefix, prop in (("bg", "background-color"), ("text", "color")):
                    declaration = rule(f".{prefix}-{name}-{shade}", palette)
                    self.assertIn(f"{prop}: {token}", declaration)
                    self.assertIn(f"var(--qui-colors-{name},", declaration)
        self.assertIn("flex-wrap: wrap;", rule(".btn-container"))
        self.assertIn("justify-content: center;", rule(".btn-container--center"))
        self.assertIn("width: 100%;", rule(".btn-container > .btn"))

    def test_layout_settings_use_localized_admin_controls(self):
        package = CSS.parents[1]
        settings = ET.parse(package / "settings.xml")
        catalogs = [ET.parse(package / "locale" / f"{language}.xml") for language in ("de", "en")]
        names = ("navAlignment", "navBackground", "navFixedBackground", "navLink", "navLinkHover",
                 "navHoverBackground", "navInitialTransparent", "navInitialLink", "navInitialLinkHover",
                 "navInitialHoverBackground", "colorFooterLink", "colorFooterLinkHover")
        for name in names:
            with self.subTest(setting=name):
                self.assertIsNotNone(settings.find(f".//conf[@name='{name}']"))
                group = settings.find(f".//settings/*[@conf='templateCologne.settings.{name}']/..")
                self.assertIsNotNone(group)
                self.assertIsNone(group.find("text"))
                control = group.find(f"./*[@conf='templateCologne.settings.{name}']")
                keys = [label.get("var") for label in control.iter("locale")]
                self.assertTrue(keys)
                for key in keys:
                    for catalog in catalogs:
                        label = catalog.find(f".//locale[@name='{key}']")
                        self.assertIsNotNone(label)
                        self.assertEqual(label.get("context"), "administration")

    def test_footer_and_navigation_scopes(self):
        footer = rule(".template-footer")
        self.assertIn("--_q-controlConf-footer-link,", footer)
        self.assertIn("--_q-controlConf-footer-link-hover,", footer)
        links = STYLE.split("@scope (.template-footer)", 1)[1].split("/* bricks */", 1)[0]
        for exclusion in (".btn", ".button", ".qui-button", "[data-qui]", ".footer-featuredProducts-control"):
            self.assertIn(exclusion, links)
        self.assertIn(":is(:hover, :focus-visible)", links)
        self.assertIn("var(--_q-controlConf-nav-alignment, center)", rule(".cologne-header-nav .quiqqer-menu-megaMenu-list"))
        self.assertIn("--_q-controlConf-nav-fixed-background", rule(".cologne-header-fixed"))
        self.assertIn("60px", rule(".cologne-header-fixed"))
        initial = rule(".cologne-header-menu-wrapper--transparent:has(~ .page-header) > .cologne-header:not(.cologne-header-fixed)")
        self.assertIn("background: transparent;", initial)
        self.assertIn("--_q-controlConf-nav-initial-link", initial)
        self.assertIn("padding-top: var(--_qui-cologne-header-height, 100px);",
                      rule(".cologne-header-menu-wrapper--transparent ~ .page-header"))

    def test_pill_navigation_keeps_dropdowns_visible_and_shop_controls_separate(self):
        menu = (CSS.parents[1] / "template/mainMenu.html").read_text()
        self.assertIn('data-nav-style="{$Template->getAttribute(\'navStyle\')|escape:\'html\'}"', menu)
        self.assertLess(menu.index("menuPrefix.html"), menu.index("$Menu->create()"))
        self.assertLess(menu.index("$Menu->create()"), menu.index("menuSuffix.html"))
        header = rule(".cologne-header") + rule(".cologne-header-fixed")
        header += rule('.cologne-header[data-nav-style]')
        pill = rule('.cologne-header[data-nav-style="pill"]')
        self.assertIn("max-width: var(--qui-cologne-nav-max-width", header)
        self.assertIn("border-radius:", pill)
        self.assertNotIn("overflow:", header + pill)

    def test_mega_menu_respects_control_colors_and_inherits_configured_links(self):
        item = ".cologne-header-nav .quiqqer-menu-megaMenu-list > li > :is(a, .quiqqer-menu-megaMenu-list-item-inner)"
        self.assertIn("var(--qui-megaMenu-link-color, var(--_navLink, inherit))", rule(item))
        hover = rule(item + ":is(:hover, :focus, :active)")
        self.assertIn("var(--qui-megaMenu-link-color--hover, var(--_navHover,", hover)
        self.assertIn("var(--qui-megaMenu-link-bgColor--hover, var(--_navHoverBg,", hover)
        self.assertIn("var(--_navLink, var(--qui-colors-link--hover,", hover)
        dropdown = rule(".cologne-header-nav .quiqqer-menu-megaMenu-list-item-menu")
        self.assertIn("var(--qui-megaMenu-submenu-link-color,", dropdown)

    def test_footer_excludes_standalone_button_variants(self):
        links = STYLE.split("@scope (.template-footer)", 1)[1].split("/* bricks */", 1)[0]
        self.assertIn('[class^="btn-"]', links)
        self.assertIn('[class*=" btn-"]', links)

    def test_muted_article_number_and_default_contrast(self):
        products = (CSS / "products.css").read_text()
        self.assertIn("color: var(--qui-colors-text-muted, var(--text-muted));",
                      rule(".quiqqer-productList-product-list-artno-value", products))
        channels = [int(value, 16) / 255 for value in ("55", "5e", "68")]
        luminance = sum(weight * ((value + 0.055) / 1.055) ** 2.4
                        for value, weight in zip(channels, (0.2126, 0.7152, 0.0722)))
        self.assertGreaterEqual(1.05 / (luminance + 0.05), 4.5)

    def test_heading_color_and_existing_sizes(self):
        headings = ", ".join(prefix + str(level) for prefix in ("h", ".h") for level in range(1, 7))
        self.assertIn(f":where({headings}),\n.color-heading", STYLE)
        self.assertIn("color: var(--qui-colors-heading, inherit);", rule(".color-heading"))
        self.assertIn(".text-small,\n.small,\nsmall", STYLE)
        self.assertIn("font-size: 0.9em;", rule("small"))
        self.assertIn("font-size: 1.1em;", rule(".quiqqer-order-basket-small-articles-article-content-header",
                                                (CSS / "mini-basket.css").read_text()))
        buttons = (CSS / "buttons.css").read_text()
        self.assertIn("var(--qui-colors-warning-contrast, #333)", buttons)
        self.assertIn("var(--qui-btn-warning-color--disabled, var(--_btn-normal-color))", buttons)

    def test_editorial_list_spacing(self):
        self.assertIn("[data-qui]", LIMITS)
        lists = CONTENT.split("@scope (.default-content) to (", 1)[1]
        list_limits, rules = lists.split(") {", 1)
        for boundary in ("[data-qui]", "[data-brickid]", ".control-template", ".quiqqer-menu-megaMenu",
                         ".quiqqer-products-category-menu-navigation", ".quiqqer-products-productList-filter-container",
                         ".quiqqer-products-productList-filterList",
                         ".quiqqer-breadcrumb", ".product-data-more-tabs"):
            self.assertIn(boundary, list_limits)
        self.assertIn("margin-bottom: 16px;", rule("ul, ol"))
        self.assertIn("margin-bottom: 0;", rule(":is(ul, ol)", rules))
        self.assertIn("margin-bottom: var(--qui-spacing, var(--spacing, 1.25rem));",
                      rule(".template-table-scroll", rules))
        self.assertIn(":is(p, address, ul, ol):where(:not(:last-child)),", rules)
        self.assertIn("margin-block: 0.25em 0;", rule("li > :is(ul, ol)", rules))
        self.assertIn("padding-inline-start: 0.25em;", rule("li", rules))
        self.assertIn("margin-block-start: 0.375em;", rule("li + li", rules))
        self.assertIn("var(--qui-colors-primary,", rule("li::marker", rules))
        self.assertNotIn("li::marker", STYLE.split("@scope (.default-content) to (", 2)[0])

    def test_relative_weight_preserves_fixed_weight_and_payment_title(self):
        self.assertIn("font-weight: bolder;", rule(".font-weight-bolder"))
        self.assertIn("font-weight: 700;", rule(".font-weight-bold"))
        payments = CSS.parents[1] / "src/QUI/TemplateCologne/Controls/Payments.List.css"
        self.assertIn("font-weight: bolder;", rule(".quiqqer-control-payments-list-entry-data-title",
                                                  payments.read_text()))

    def test_inline_and_bundled_asset_paths(self):
        prefix = "/packages/quiqqer/template-cologne/"
        form = (CSS / "form.css").read_text()
        fonts = (CSS / "fonts.css").read_text()
        self.assertEqual(STYLE.count('@import "fonts.css";'), 1)
        self.assertNotIn("@font-face", STYLE)
        head = (CSS.parents[1] / "template/head/styles.html").read_text()
        preloads = re.findall(r"getTemplateUrl\('(bin/fonts/[^']+\.woff2)'\)", head)
        faces = re.findall(r"@font-face\s*\{([^}]+)\}", fonts)
        self.assertEqual(len(faces), 3)
        for weight, suffix in (("400", "regular"), ("500", "500"), ("700", "700")):
            path = f"bin/fonts/maven-pro-v11-latin-{suffix}.woff2"
            self.assertEqual(preloads.count(path), 1)
            face = next(face for face in faces if f"font-weight: {weight};" in face)
            self.assertIn("font-family: 'Maven Pro';", face)
            self.assertIn(prefix + path, face)
        assets = re.findall(r"url\(['\"]([^'\"]+)['\"]\)", STYLE + form + fonts)
        paths = {urlsplit(asset).path for asset in assets}
        self.assertIn(prefix + "bin/images/arrow-select.svg", paths)
        for weight in ("regular", "500", "700"):
            self.assertIn(prefix + f"bin/fonts/maven-pro-v11-latin-{weight}.woff2", paths)
        for asset in assets:
            for base in ("/shop/category/product/", "/cache/bundle.css", prefix + "bin/css/style.css"):
                path = urlsplit(urljoin(base, asset)).path
                self.assertTrue(path.startswith(prefix), path)
                self.assertTrue((CSS.parents[1] / path.removeprefix(prefix)).is_file(), path)

    def test_box_model_and_hidden_states(self):
        universal = rule("*,\n*::before,\n*::after")
        self.assertIn("box-sizing: border-box;", universal)
        self.assertNotRegex(universal, r"margin|padding")
        self.assertIn("display: none !important;", rule('[hidden]:not([hidden="until-found" i])'))

    def test_heading_top_spacing_uses_the_targeted_reset(self):
        reset = rule(":where(h1, h2, h3, h4, h5, h6, p, address, ul, ol, figure, blockquote, pre, dl, dd, "
                     "fieldset, legend)")
        self.assertIn("margin: 0;", reset)
        self.assertIn("margin: 0;", rule(".control-header h1"))
        self.assertIn("margin-top: 0;", rule(".product-data .page-content-header h1"))
        self.assertNotIn("margin-top:", rule("h1, h2, h3, h4"))
        self.assertNotIn("margin-top:", rule(".quiqqer-fu-registrationSignUp-registration h2",
                                              (CSS / "frontend-users.css").read_text()))

    def test_search_layout_and_outline_hooks(self):
        mobile = STYLE.split("@media screen and (max-width: 767px) {")
        search = next(block for block in mobile if block.lstrip().startswith(".qui-search-result form {"))
        topbar = next(block for block in mobile if block.lstrip().startswith(".template-search {"))
        self.assertIn("display: flex;", rule(".qui-search-result form"))
        self.assertIn("flex-direction: column;", rule(".qui-search-result form", search))
        self.assertIn("flex-grow: 1;", rule(".template-search", topbar))
        self.assertIn("width: 100%;", rule(".template-search .quiqqer-products-search-suggest-form-input"))
        self.assertIn("width: 100%;", rule(".quiqqer-products-search-field .qui-select",
                                           (CSS / "products.css").read_text()))
        self.assertIn("display: flex;", rule("div.qui-select", (CSS / "form.css").read_text()))
        buttons = (CSS / "buttons.css").read_text()
        for token in ("color", "bg", "borderColor"):
            self.assertIn(f"--qui-btn-primary-outline-{token}", buttons)
            self.assertIn(f"--qui-btn-primary-outline-{token}--hover", buttons)
        self.assertIn(":is(:hover, :active, :focus-visible)", buttons)

    def test_editorial_caption_inherits_content_color(self):
        limits, rules = CONTENT.split("@scope (.default-content) to (", 1)[1].split(") {", 1)
        caption = rule("figcaption", rules)
        self.assertIn("font-size: var(--qui-fs-sm, 0.75rem);", caption)
        self.assertNotIn("color:", caption)
        for boundary in ("[data-brickid]", "[data-qui]", ".control-template"):
            self.assertIn(boundary, limits)

    def test_editorial_heading_bounds(self):
        for level, maximum in enumerate([2.369, 2, 1.777, 1.333], 1):
            heading = f"h{level}"
            original = ".product-data .page-content-header h1" if level == 1 else heading
            self.assertIn(f"font-size: {maximum}em;", rule(original, STYLE.split("@scope")[0]))
            minimum, base, slope, ceiling = map(float, re.search(
                r"clamp\(([\d.]+)em, ([\d.]+)em \+ ([\d.]+)vw, ([\d.]+)em\)",
                rule(heading, CONTENT)
            ).groups())
            self.assertEqual(ceiling, maximum)
            for em in (14, 28):
                sizes = [min(ceiling * em, max(minimum * em, base * em + slope * width / 100))
                         for width in (360, 768, 1440)]
                self.assertLessEqual(sizes[0], sizes[1])
                self.assertLess(sizes[1], sizes[2])
                self.assertLessEqual(sizes[2], maximum * em)
        product = rule(".product-data .page-content-header h1")
        self.assertIn("line-height: 1.2;", product)
        self.assertIn("font-size: 2.369em;", product)
        self.assertIn("calc(1.1em + 0.2rem)", CONTENT)

    def test_heading_utilities(self):
        for name, property_name, token in [
            ("fw", "font-weight", "--qui-heading-fontWeight"),
            ("lh", "line-height", "--qui-heading-line-height"),
            ("color", "color", "--qui-colors-heading"),
        ]:
            self.assertIn(f"{property_name}: var({token},", rule(f".{name}-heading"))

    def test_line_height_utilities_respect_theme_values(self):
        for size, fallback in [("xs", "1.25"), ("sm", "1.5"), ("base", "1.45"),
                               ("md", "2"), ("lg", "2.5")]:
            suffix = "" if size == "base" else "-" + size
            self.assertIn(f"line-height: var(--qui-line-height{suffix}, {fallback});",
                          rule(f".lh-{size}"))

    def test_table_width_is_opt_in(self):
        for boundary in ("[data-qui]", "[data-brickid]", "quiqqer-order-", "articles-article",
                         "articles-sum", "product-data-more-details-table"):
            self.assertIn(boundary, LIMITS)
        self.assertEqual(rule("table.table-full", CONTENT).strip(), "width: 100%;")
        self.assertNotIn("width: 100%;", rule("table").replace("max-width:", "max:"))
        self.assertNotIn("width:", rule(".template-table-scroll", CONTENT))

    def test_editorial_spacing_and_code_stay_inside_content(self):
        rules = CONTENT.split("@scope (.default-content) to (", 1)[1]
        headings = "* + :is(h1, h2, h3, h4, h5, h6),\n    * + section > :is(h1, h2, h3, h4, h5, h6):first-child"
        self.assertIn("margin-block-start: 1.5em;", rule(headings, rules))
        self.assertIn("margin-bottom: 0.375em;", rule("p:has(+ :where(ul, ol))", rules))
        self.assertIn("font-style: italic;", rule("blockquote", rules))
        self.assertIn("overflow-x: auto;", rule("pre", rules))
        self.assertIn("padding: 0;", rule("pre code", rules))
        self.assertIn(".template-table-scroll:where(:last-child),", rules)
        self.assertIn("margin-bottom: 0;", rule(".template-table-scroll > table", rules))

    def test_editor_scrolls_only_unwrapped_editorial_tables(self):
        editor = (CSS / "editor/editor.css").read_text()
        self.assertIn("display: block !important;", rule("body", editor))
        limits, tables = editor.split("table:where(:not(", 1)
        for boundary in (".default-content", "[data-brickid]", "[data-qui]", ".quiqqer-brick-footer"):
            self.assertIn(boundary, limits)
        excluded, declarations = tables.split(")) {", 1)
        for selector in ("table table", ".template-table-scroll table", ".no-table-scroll",
                         '[data-qui-disable-table-scroll="1"]', '[class*="quiqqer-order-"]',
                         ".articles-article", ".articles-sum", ".product-data-more-details-table"):
            self.assertIn(selector, excluded)
        self.assertIn("overflow-x: auto;", declarations)
        self.assertIn("display: block;", declarations)

    def test_editorial_table_borders_preserve_shop_cells(self):
        self.assertIn("border-collapse: collapse;", rule("table", CONTENT))
        self.assertIn("border-bottom-width: 1px;", rule("table th", CONTENT))
        self.assertNotIn("border-collapse", rule("table"))
        self.assertIn("padding: .75rem;", rule("table td"))
        self.assertIn("border-bottom-width: 0;", rule("table td"))

    def test_control_end_spacing(self):
        ends = ".control-content:last-child,\n.control-body:last-child"
        children = (".control-content p:last-child,\n.control-body > p:last-child,\n"
                    ":is(.control-body, .control-content) > :where(h1, h2):only-child")
        for selectors in (ends, children):
            self.assertIn("margin-bottom: 0;", rule(selectors))
        self.assertGreater(STYLE.index(ends), STYLE.index(".control-body {"))

    def test_control_body_preserves_nested_paragraph_spacing(self):
        self.assertNotIn(".control-body p:last-child", STYLE)
        self.assertIn("margin-bottom: 1.3rem;", rule("p,\naddress"))

    def test_back_to_top(self):
        for declaration in ("width: 44px;", "min-height: 44px;", "line-height: 44px;"):
            self.assertIn(declaration, rule(".toTop"))
        state = rule(".toTop__show:is(:hover, :focus-visible)")
        self.assertIn("--qui-btn-toTop-color--hover", state)
        self.assertIn("--qui-btn-toTop-bgColor--hover", state)
        self.assertIn("a.toTop:focus-visible,", (CSS / "buttons.css").read_text())

    def test_button_default_contrast(self):
        button = rule(".toTop")

        def luminance(token):
            value = re.search(r"var\(--qui-btn-toTop-" + token + r", #([a-f0-9]+)\)", button)[1]
            if len(value) == 3:
                value = "".join(channel * 2 for channel in value)
            channels = [int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
            linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
            return sum(c * weight for c, weight in zip(linear, (0.2126, 0.7152, 0.0722)))

        dark, light = sorted([luminance("color"), luminance("bgColor")])
        self.assertGreaterEqual((light + 0.05) / (dark + 0.05), 4.5)

    def test_list_footer_ignores_only_invisible_trailing_nodes(self):
        selector = ('& > .qui-control-list > .control-template'
                    ':nth-last-child(1 of :not(script, [data-name="pagination"]:empty))')
        self.assertIn("margin-bottom: 0;", rule(selector))

    def test_appended_footer_spacing(self):
        parents = ":where(.template-grid-row, .cologne-brick, .template-footer-bricks)"
        self.assertIn("margin-top: 3rem;", rule(parents + " > .quiqqer-brick-footer"))
        self.assertIn("+ script + .quiqqer-brick-footer", STYLE)
        self.assertIn("margin-bottom: 0;", rule("& > .control-header:last-child"))
        self.assertIn("margin: 0 0 3rem;", rule(".control-body"))
        self.assertNotIn(".control-footer {", STYLE)


if __name__ == "__main__":
    unittest.main()
