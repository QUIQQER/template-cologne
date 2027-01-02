"""Check CSS contracts and palette arithmetic without a running shop."""
from pathlib import Path
import re
import unittest


CSS = Path(__file__).resolve().parents[2] / "bin/css"


def stylesheet(name):
    return " ".join((CSS / name).read_text().split())


VARIABLES = stylesheet("variables.css")
PRODUCTS = stylesheet("products.css")


def resolve_token(name, overrides, declarations=VARIABLES):
    """Follow whole-value var() chains, leaving CSS functions such as color-mix intact."""
    tokens = dict(re.findall(r"(--[\w-]+): ([^;{}]+);", declarations))
    tokens.update(overrides)
    value = tokens[name]
    seen = set()
    while match := re.fullmatch(r"var\((--[\w-]+)(?:, (.*))?\)", value):
        key, fallback = match.groups()
        if value in seen:
            raise ValueError(f"Circular token reference for {name}")
        seen.add(value)
        value = tokens[key] if key in tokens else fallback
        if value is None:
            raise KeyError(key)
    return value


def contrast(foreground, background):
    def luminance(rgb):
        channels = [
            value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4
            for value in (channel / 255 for channel in rgb)
        ]
        return sum(weight * value for weight, value in zip((0.2126, 0.7152, 0.0722), channels))

    low, high = sorted(map(luminance, (foreground, background)))
    return (high + 0.05) / (low + 0.05)


class ThemeColorsTest(unittest.TestCase):
    def test_product_tabs_follow_themed_surface_text_and_border(self):
        tabs = PRODUCTS.split("article .product-data-more {", 1)[1]
        root = tabs.split("}", 1)[0]
        buttons = tabs.split("button.product-data-more-tabs-tab {", 1)[1].split("}", 1)[0]
        active = tabs.split("button.product-data-more-tabs-tab.active {", 1)[1].split("}", 1)[0]
        panels = tabs.split(".product-data-more .product-data-more-sheets {", 1)[1].split("}", 1)[0]
        self.assertIn("color: var(--qui-colors-text, var(--theme--qui-colors-text, inherit));", root)
        for rule in (buttons, panels):
            self.assertIn("background: var(--qui-colors-surface);", rule)
        self.assertIn("border-bottom-color: var(--qui-colors-surface);", active)
        self.assertIn("border: 1px solid var(--qui-border-color);", active)
        self.assertIn("border-color: var(--qui-border-color);", panels)
        self.assertIn("border-bottom: 1px solid var(--qui-border-color);", tabs)
        self.assertIn("color: var(--qui-colors-text, var(--theme--qui-colors-text, #333));", tabs)
        self.assertEqual(resolve_token("--qui-colors-surface", {}), "#fff")
        self.assertEqual(resolve_token("--qui-border-color", {}), "#ddd")
        dark = {"--theme--qui-colors-surface": "#202938", "--theme--qui-border-color": "#94a3b8"}
        self.assertEqual(resolve_token("--qui-colors-surface", dark), "#202938")
        self.assertEqual(resolve_token("--qui-border-color", dark), "#94a3b8")
        self.assertGreaterEqual(contrast((255, 255, 255), (32, 41, 56)), 4.5)

    def test_product_tab_arrows_contrast_on_dark_surface_over_light_page(self):
        arrows = PRODUCTS.split("button.product-data-more-prev, button.product-data-more-next {", 1)[1].split("}", 1)[0]
        self.assertIn("color: inherit;", arrows)
        background = re.search(r"background: ([^;]+);", arrows).group(1)
        palette = {
            "--theme--qui-colors-surface": "#202938",
            "--theme--qui-colors-text": "#ffffff",
            "--arrow-background": background,
        }
        surface = resolve_token("--arrow-background", palette)
        if surface in ("none", "transparent"):
            surface = resolve_token("--qui-colors-background", palette)
        foreground = bytes.fromhex(palette["--theme--qui-colors-text"][1:])
        rgb = (255, 255, 255) if surface == "#fff" else bytes.fromhex(surface[1:])
        self.assertGreaterEqual(contrast(foreground, rgb), 3)
        self.assertEqual(surface, palette["--theme--qui-colors-surface"])

    def test_button_border_width_follows_theme(self):
        self.assertEqual(resolve_token("--qui-btn-borderWidth", {}), "1px")
        self.assertEqual(resolve_token("--qui-btn-borderWidth", {"--theme--qui-btn-borderWidth": "3px"}), "3px")
        base = stylesheet("buttons.css").split("}", 1)[0]
        self.assertIn("border: var(--qui-btn-borderWidth, 1px) solid transparent;", base)
        self.assertIn("gap: 0.75em;", base)

    def test_short_sizes_match_button_and_input_specificity(self):
        buttons = stylesheet("buttons.css")
        for size in ("btn-sm", "btn-lg"):
            rule = (
                f'.{size}, .qui-button.{size}, '
                f'input:where([type="submit"], [type="button"], [type="reset"]).{size} {{'
            )
            self.assertIn(rule, buttons)
            self.assertLess(buttons.index(rule), buttons.index('input:is(.btn-icon, .btn-close)'))

    def test_form_appearance_reset_is_scoped(self):
        form = stylesheet("form.css")
        self.assertIn('input[type="submit"], textarea { -moz-appearance: none; '
                      '-webkit-appearance: none; appearance: none; }', form)
        self.assertNotIn("appearance:", form.split('input[type="submit"], textarea', 1)[0])

    def test_primary_contrast_priority(self):
        primary = "--qui-colors-primary-contrast"
        card = "--_qui-cologne-card-action-text"
        buttons = stylesheet("buttons.css")
        base = buttons.split("--_btn-primary:", 1)[1].split("}", 1)[0]
        overrides = {"--_q-controlConf-cologne-primary-contrast": "#111"}
        for token, button_color, card_color in [
            (None, "#111", "#111"),
            ("--_q-controlConf-cologne-buttonColor", "#222", "#111"),
            ("--theme--qui-colors-primary-contrast", "#222", "#333"),
            ("--qui-cologne-card-action-text", "#222", "#444"),
            ("--theme--qui-btn-primary-color", "#555", "#444")
        ]:
            if token:
                overrides[token] = button_color if "button" in token or "btn-" in token else card_color
            self.assertEqual(resolve_token("--_btn-color", overrides, VARIABLES + base), button_color)
            self.assertEqual(resolve_token(card, overrides), card_color)
        self.assertEqual(resolve_token(primary, {}), "#fff")
        self.assertIn("color: var(--_qui-cologne-card-action-text);", PRODUCTS)

    def test_variant_contrasts_and_control_overrides(self):
        buttons = stylesheet("buttons.css")
        for role in ("secondary", "success", "danger", "warning", "info", "light", "dark", "white"):
            token = f"--qui-colors-{role}-contrast"
            variant = buttons.split(f".btn-{role}-outline {{", 1)[1].split("}", 1)[0]
            self.assertEqual(resolve_token("--_btn-color", {"--theme" + token: "navy"}, VARIABLES + variant), "navy")
        self.assertIn("width: var(--qui-btn-icon-size, 2.75em);", buttons)
        self.assertIn("border-radius: var(--qui-btn-icon-radius, .25rem);", buttons)
        self.assertIn("box-shadow: var(--qui-shadow-btn, none);", buttons)
        self.assertIn("opacity: 0.6; box-shadow: none;", buttons)
        self.assertIn("width: 1em; height: 1em;", buttons)
        self.assertIn("background-color: transparent; color: inherit; font-size: inherit;", PRODUCTS)
        self.assertIn("border-color: transparent; color: inherit;", stylesheet("order.css"))

    def test_field_states_and_select_geometry(self):
        form = stylesheet("form.css")
        self.assertEqual(resolve_token("--qui-input-color", {"--theme--qui-input-color": "navy"}), "navy")
        self.assertEqual(resolve_token("--qui-input-color", {}), "#393f46")
        for state in ("--hover", "--focus"):
            token = "--qui-input-color" + state
            self.assertIn(f"{token}: var(--theme{token});", VARIABLES)
            self.assertEqual(resolve_token(token, {"--theme" + token: "teal"}), "teal")
            self.assertIn(f"color: var({token}, var(--qui-input-color, inherit));", form)
        self.assertIn(":where(&) { box-shadow: var(--qui-shadow-input, none); }", form)
        self.assertIn("width: calc(100% - 28px); min-width: 0; overflow: hidden;", form)
        self.assertIn("width: 28px; flex-shrink: 0;", form)
        self.assertRegex(form, r"(?:^|\} )select, div\.qui-select \{[^{}]*\bheight: 40px;")
        self.assertRegex(form, r"(?:^|\} )div\.qui-select \{[^{}]*\bdisplay: flex;")
        self.assertIn("&:focus-visible", form)
        self.assertIn(":has(> select:disabled)", form)
        self.assertIn("var(--qui-controls-windows-popup-bg-actions, var(--qui-colors-modal-actions, transparent))",
                      stylesheet("style.css"))

    def test_link_states_and_shop_controls(self):
        blue = stylesheet("cologne.blue.css")
        self.assertIn("color: var(--_cologne-link);", blue)
        self.assertIn("a:hover { color: var(--_cologne-link-hover); }", blue)
        controls = blue.split("a:hover {", 1)[1].split("}", 1)[1].split("}", 1)[0]
        for selector in ("basket-style-compact:hover", ".search-button:hover", "megaMenu-list-item > a:hover"):
            self.assertIn(selector, controls)
        self.assertIn("color: #3986dd;", controls)
        self.assertNotRegex(blue, r"\b(?:ul|ol)\b")
        buttons = stylesheet("buttons.css")
        plain = buttons.split(":where(a.btn, a.button) {", 1)[1].split("}", 1)[0]
        legacy = buttons.split(":where(a.button:not(.btn)) {", 1)[1].split("}", 1)[0]
        self.assertIn("--_btn-hover-color: var(--_btn-normal-color);", plain)
        for overrides, normal, hover in [
            ({}, "#3986dd", "#3986dd"),
            ({"--theme--qui-link-color": "navy"}, "navy", "navy"),
            ({"--theme--qui-link-color": "navy", "--theme--qui-link-color--hover": "purple"}, "navy", "purple"),
            ({"--qui-colors-link": "green", "--qui-colors-link--hover": "teal"}, "green", "teal"),
        ]:
            self.assertEqual(resolve_token("--_cologne-link", overrides, blue), normal)
            self.assertEqual(resolve_token("--_cologne-link-hover", overrides, blue), hover)
            self.assertEqual(resolve_token("--_btn-color", overrides, blue + plain), normal)
            self.assertEqual(resolve_token("--_btn-hover-color", overrides, blue + plain + legacy), hover)

    def test_modal_and_card_surface_overrides(self):
        for overrides, card, subtle, modal in [
            ({}, "#fff", "#f5f5f5", "#fff"),
            ({"--theme--qui-colors-surface": "ivory"}, "ivory", "#f5f5f5", "ivory"),
            ({"--theme--qui-colors-surface-subtle": "silver"}, "#fff", "silver", "#fff"),
            ({"--theme--qui-colors-modal": "linen"}, "#fff", "#f5f5f5", "linen"),
        ]:
            self.assertEqual(resolve_token("--_qui-cologne-card-bg", overrides), card)
            self.assertEqual(resolve_token("--qui-colors-surface-card-subtle", overrides), subtle)
            self.assertEqual(resolve_token("--qui-colors-modal-actions", overrides), modal)
        style = stylesheet("style.css")
        self.assertIn(".qui-window-popup { background-color: var(--qui-controls-windows-popup-bg, "
                      "var(--qui-colors-modal, #fff));", style)
        self.assertIn("var(--qui-colors-modal-actions, transparent)", style)

    def test_popup_sheet_and_text_follow_the_dialog_palette(self):
        style = stylesheet("style.css")
        self.assertIn(".qui-window-popup > .qui-window-popup-sheet { background-color: inherit; }", style)
        self.assertIn(":where(.qui-window-popup) { color: var(--qui-controls-windows-popup-color, "
                      "var(--qui-colors-text, inherit)); }", style)
        close = style.split(".qui-window-popup-title .qui-window-popup-title-close {", 1)[1].split("}", 1)[0]
        self.assertIn("color: var(--qui-colors-text-muted, var(--text-muted));", close)
        self.assertIn(".qui-window-popup-title .qui-window-popup-title-close:hover { "
                      "background-color: transparent !important; color: inherit;", style)
        for key in ("--theme--qui-colors-modal-action", "--theme--qui-colors-modal-actions"):
            self.assertEqual(resolve_token("--qui-colors-modal-actions", {key: "linen"}), "linen")

    def test_layout_and_radius_overrides(self):
        for token, default, custom in [
            ("--qui-body-container-max-width", "1200px", "960px"),
            ("--qui-radius-input", "0.25rem", "2px"),
            ("--qui-radius-card", "0.5rem", "1rem"),
        ]:
            self.assertEqual(resolve_token(token, {}), default)
            self.assertEqual(resolve_token(token, {"--theme" + token: custom}), custom)
        self.assertEqual(resolve_token("--qui-input-borderRadius", {"--theme--qui-radius-input": "2px"}), "2px")
        self.assertIn("max-width: var(--qui-body-container-max-width, 1200px);", stylesheet("style.css"))
        self.assertIn("width: var(--qui-body-container-max-width, 1200px) !important;", stylesheet("style.css"))
        self.assertIn("border-radius: var(--qui-input-borderRadius, 0.25rem);", stylesheet("form.css"))
        self.assertIn("border-radius: var(--qui-radius-card, 0.5rem);", PRODUCTS)

    def test_project_and_theme_overrides(self):
        for key in ("background", "color"):
            token = "--quiqqer-loader-" + key
            overrides = {"--_q-loaderConf-" + key: "green"}
            self.assertEqual(resolve_token(token, overrides), "green")
            overrides["--theme" + token] = "blue"
            self.assertEqual(resolve_token(token, overrides), "blue")

        overrides = {
            "--theme--qui-layout-gap": "18px",
            "--theme--qui-colors-text-soft": "navy",
            "--theme--qui-colors-surface-card": "ivory",
            "--theme--qui-colors-surface-card-subtle": "silver",
        }
        self.assertEqual(resolve_token("--qui-layout-gap", overrides), "18px")
        self.assertEqual(resolve_token("--qui-colors-text-soft", overrides), "navy")
        self.assertEqual(resolve_token("--_qui-cologne-card-bg", overrides), "ivory")
        overrides["--qui-cologne-card-bg"] = "white"
        self.assertEqual(resolve_token("--_qui-cologne-card-bg", overrides), "white")
        self.assertEqual(resolve_token("--qui-colors-surface-card-subtle", overrides), "silver")

    def test_loader_overlay_and_spinner_contrast(self):
        self.assertIn("var(--qui-colors-text, var(--theme--qui-colors-text, "
                      "var(--qui-project-color-text, #202938)))", VARIABLES)
        self.assertIn("var(--_qui-cologne-loader-overlay, rgba(255, 255, 255, 0.7))", VARIABLES)
        self.assertIn("color-mix(in srgb, var(--qui-colors-background) 70%, transparent)", VARIABLES)
        for spinner, surface, behind in [
            ((32, 41, 56), 255, 0),
            ((245, 245, 245), 24, 255),
        ]:
            overlay = (0.7 * surface + 0.3 * behind,) * 3
            self.assertGreaterEqual(contrast(spinner, overlay), 3)

    def test_gallery_gaps_and_column_breaks(self):
        self.assertIn("--qui-layout-gap: var(--theme--qui-layout-gap, "
                      "clamp(1rem, 0.5rem + 3cqi, 3rem));", VARIABLES)
        self.assertIn(' .quiqqer-products-productList-products-container { container-type: inline-size;', PRODUCTS)
        self.assertIn(".quiqqer-products-productList-categories:has(> .cologne-products-categoryGallery-categories),",
                      PRODUCTS)
        for selector in ("categoryGallery-categories,", "productList-products-container-real {"):
            rule = PRODUCTS.split(selector, 1)[1].split("}", 1)[0]
            self.assertIn("grid-gap: var(--qui-layout-gap, 20px);", rule)
            self.assertIn("minmax(min(240px, 100%), 1fr)", rule)
        for width, columns in [(220, 1), (500, 1), (503, 2), (800, 3)]:
            gap = max(14, min(7 + width * 0.03, 42))
            self.assertEqual(int((width + gap) // (min(240, width) + gap)), columns)
        self.assertEqual(re.findall(r"--spacing[^:]*: ([\d.]+rem);", VARIABLES),
                         ["0.875rem", "1rem", "1.25rem", "1.5rem", "2rem"])

    def test_gallery_gap_fallback_without_container_units(self):
        baseline, responsive = VARIABLES.split("@supports (width: 1cqi)")
        for suffix in ("-sm", "", "-lg"):
            token = "--qui-layout-gap" + suffix
            self.assertIn(f"{token}: var(--theme{token}, 20px);", baseline)
            self.assertIn(f"{token}: var(--theme{token}, clamp(", responsive)
        self.assertIn("manufacturerList-entries-container-real { grid-gap: 20px;", PRODUCTS)

    def test_field_state_backgrounds_and_login_shadow(self):
        form = stylesheet("form.css")
        for state in ("hover", "focus"):
            token = f"--qui-input-backgroundColor--{state}"
            self.assertEqual(resolve_token(token, {"--theme" + token: "linen"}), "linen")
            rule = form.split(f"&:{state}" + ("-within" if state == "focus" else "") + " {", 1)[1]
            self.assertIn(f"--_input-background: var({token}, var(--qui-input-backgroundColor, #fff));",
                          rule.split("}", 1)[0])
        self.assertIn("background: var(--_input-background, var(--qui-input-backgroundColor, #fff));", form)
        login = stylesheet("style.css").split(":is(.quiqqer-auth-login-container, .quiqqer-fu-login-email)", 1)[1]
        self.assertIn("var(--_input-background, var(--_login-background)) inset;", login)
        self.assertIn("--_login-background: var(--qui-input-backgroundColor, #fff);", login)
        for state in ("hover", "focus"):
            self.assertIn(f"--_login-background: var(--qui-input-backgroundColor--{state}, "
                          "var(--qui-input-backgroundColor, #fff));", login)
        self.assertIn("background-image: url(", form)
        self.assertIn(":has(> select:disabled)", form)

    def test_form_theme_hooks_and_full_width_button(self):
        form = stylesheet("form.css")
        for name, default in (("borderWidth", "1px"), ("borderStyle", "solid"),
                              ("placeholder-color", "#99a6b5")):
            token = "--qui-input-" + name
            theme = "--theme--qui-input-" + name.replace("placeholder-color", "placeholderColor")
            self.assertEqual(resolve_token(token, {}), default)
            self.assertEqual(resolve_token(token, {theme: "custom"}), "custom")
            self.assertIn(f"var({token}, {default})", form)
        self.assertIn(".btn-full { width: 100%; }", stylesheet("buttons.css"))
        self.assertIn('.qui-form input[type="submit"]:where(:not(.btn-full)) { width: auto; }', form)
        submit = form.split('.qui-form input[type="submit"] {', 1)[1].split("}", 1)[0]
        self.assertNotIn("width:", submit)

    def test_link_body_surface_is_scoped_to_the_variant(self):
        buttons = stylesheet("buttons.css")
        body = buttons.split(".btn-link-body {", 1)[1].split("}", 1)[0]
        self.assertIn("var(--qui-btn-link-body-bg--hover,", body)
        self.assertIn("var(--theme--qui-btn-link-body-bg--hover,", body)
        self.assertIn("color-mix(in srgb, currentColor 10%, transparent)", body)
        self.assertIn(".btn-link-dark, .btn-link-body, .btn-close {", buttons)
        self.assertIn("--_btn-hover-bg: transparent;", buttons.split(".btn-link-dark, .btn-link-body,", 1)[1])

    def test_white_button_state_overrides(self):
        buttons = stylesheet("buttons.css")
        variant = buttons.split(".btn-white-outline {", 1)[1].split("} }", 1)[0]
        normal, outlined = variant.split("&:where(.btn-outline, .btn-white-outline)", 1)
        for outline in ("", "outline-"):
            for state, prefix in [("", ""), ("--hover", "hover-"), ("--disabled", "disabled-")]:
                for prop, name in [("color", "color"), ("bg", "bg"), ("borderColor", "border")]:
                    token = f"--qui-btn-white-{outline}{prop}{state}"
                    internal = f"--_btn-{outline if state != '--disabled' else ''}{prefix}{name}"
                    self.assertEqual(resolve_token(internal, {token: "navy"}, outlined if outline else normal), "navy")

    def test_shade_overrides_preserve_section_colors(self):
        palette = stylesheet("color-utilities.css")
        utilities = dict(re.findall(
            r"\.bg-([a-z]+-\d+) \{ background-color: var\(--qui-colors-\1, ([^;]+)\);", palette
        ))
        self.assertEqual(len(utilities), 108)
        for name, fallback in utilities.items():
            token = "--qui-colors-" + name
            # A computed root default would mask the utility's local base color.
            self.assertIn(f"{token}: var(--theme{token});", palette)
            self.assertEqual(resolve_token(token, {"--theme" + token: "teal"}, palette), "teal")
            self.assertIn(f".text-{name} {{ color: var({token}, {fallback}); }}", palette)

        for shade, expected in [(300, "color-mix(in srgb, navy 60%, white)"), (500, "navy"),
                                (700, "color-mix(in srgb, navy 80%, black)")]:
            value = utilities[f"primary-{shade}"]
            self.assertEqual(value.replace("var(--qui-colors-primary, #2164ae)", "navy"), expected)

    def test_soft_text_and_link_states(self):
        utilities = stylesheet("color-utilities.css")
        self.assertIn(".bg-body { background-color: var(--qui-colors-background); }", utilities)
        self.assertIn(".text-soft, .link-soft { color: var(--qui-colors-text-soft); }", utilities)
        self.assertIn(".link-soft:is(:hover, :focus) { color: var(--qui-colors-text-muted); "
                      "text-decoration: underline;", utilities)
        self.assertIn("var(--theme--qui-colors-text-soft,", VARIABLES)
        self.assertIn("var(--qui-colors-text-muted) 90%, var(--qui-colors-background)", VARIABLES)
        soft = tuple(round(channel * 0.9 + 25.5) for channel in (85, 94, 104))
        for background in (255, 245):
            self.assertGreaterEqual(contrast(soft, (background,) * 3), 4.5)

    def test_card_surfaces_are_independent(self):
        self.assertIn("var(--qui-cologne-card-bg, var(--qui-colors-surface-card))", VARIABLES)
        self.assertIn("var(--theme--qui-colors-surface, #fff)", VARIABLES)
        self.assertIn("var(--theme--qui-colors-surface-subtle, var(--bg-secondary))", VARIABLES)
        self.assertIn("background: var(--_qui-cologne-card-bg);", PRODUCTS)
        self.assertIn("products-product--subtle { background: var(--qui-colors-surface-card-subtle);", PRODUCTS)
        for background in (255, 245):
            self.assertGreaterEqual(contrast((32, 41, 56), (background,) * 3), 4.5)

    def test_border_priority_and_consumers(self):
        for key, default in [("color", "#ddd"), ("width", "1px"), ("style", "solid")]:
            self.assertIn(f"--qui-border-{key}: var(--theme--qui-border-{key}, {default});", VARIABLES)
            self.assertIn(f"var(--qui-cologne-theme-border-{key}, var(--qui-border-{key}))", VARIABLES)
        for name, selector in [("order.css", ".quiqqer-order-basket-end"),
                               ("frontend-users.css", ".quiqqer-fupc-userinfo")]:
            rule = stylesheet(name).split(selector + " {", 1)[1].split("}", 1)[0]
            self.assertIn(f"border: var(--_qui-cologne-{Path(name).stem}-border);", rule)

    def test_inherited_styles_keep_borders_with_legacy_child_variables(self):
        for name in ("order", "frontend-users"):
            self.assertIn(
                f"--_qui-cologne-{name}-border: var(--_qui-cologne-theme-border-width) "
                "var(--_qui-cologne-theme-border-style, solid) var(--_qui-cologne-theme-border-color);",
                stylesheet(name + ".css")
            )
        self.assertIn("border: var(--_qui-cologne-theme-border-width) "
                      "var(--_qui-cologne-theme-border-style, solid) var(--_qui-cologne-card-border);", PRODUCTS)
