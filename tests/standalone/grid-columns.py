"""Check the grid and shop CSS contracts without a running shop."""
from pathlib import Path
import re
import unittest

CSS = Path(__file__).resolve().parents[2] / 'bin/css'
STYLE = re.sub(r" +", " ", (CSS / "style.css").read_text())
PRODUCTS = (CSS / 'products.css').read_text()
BUTTONS = (CSS / 'buttons.css').read_text()


def rule(css, selector):
    pattern = rf'^{re.escape(selector)}(?:,\s*[^{{}}]+)?\s*\{{([^}}]*)\}}'
    match = re.search(pattern, css, re.M)
    if not match:
        raise AssertionError(f'Missing rule for {selector}')
    return match.group(1)


class GridColumnsTest(unittest.TestCase):
    def test_column_and_span_rules(self):
        auto = 'grid-template-columns: repeat(auto-fit, minmax(0%, 1fr));'
        self.assertIn('display: grid;', rule(STYLE, '.cols'))
        self.assertIn(auto, rule(STYLE, '.cols'))
        for prefix, minimum in [('', 0), ('sm', 640), ('md', 768), ('lg', 1024)]:
            block = STYLE.split('.cols {', 1)[1].split('@media', 1)[0]
            selector = '.'
            if minimum:
                block = STYLE.split(f'@media (min-width: {minimum}px) {{', 1)[1].split('\n}', 1)[0]
                selector += prefix + r'\:'
                self.assertIn(selector + 'cols-auto { ' + auto, block)
            for count in range(1, 13):
                with self.subTest(prefix=prefix, count=count):
                    self.assertIn(f'{selector}cols-{count} {{ grid-template-columns: '
                                  f'repeat({count}, minmax(0%, 1fr)); }}', block)
                    self.assertIn(f'{selector}col-span-{count} {{ grid-column: '
                                  f'span {count} / span {count}; }}', block)

    def test_responsive_track_and_span_widths(self):
        grid = STYLE.split('.cols {', 1)[1].split('.hide-on-desktop', 1)[0]
        for width, columns, span in [(639, 2, 1), (640, 3, 2), (767, 3, 2),
                                    (768, 4, 3), (1023, 4, 3), (1024, 6, 4)]:
            active = grid.split('@media', 1)[0]
            for minimum, block in re.findall(r'@media \(min-width: (\d+)px\) \{(.*?)\n}', grid, re.S):
                if width >= int(minimum):
                    active += block
            counts = re.findall(r'\.(?:cols-2|sm\\:cols-3|md\\:cols-4|lg\\:cols-6) \{ grid-template-columns: repeat\((\d+),', active)
            spans = re.findall(r'\.(?:col-span-1|sm\\:col-span-2|md\\:col-span-3|lg\\:col-span-4) \{ grid-column: span (\d+)', active)
            track = width / int(counts[-1])
            self.assertAlmostEqual(track, width / columns)
            self.assertAlmostEqual(track * int(spans[-1]), width * span / columns)

    def test_gallery_spacing_and_track_fit(self):
        category = rule(PRODUCTS, '.cologne-products-categoryGallery-categories')
        shared = rule(PRODUCTS, '.quiqqer-products-manufacturerList-entries-container-real')
        self.assertEqual(category, shared)
        self.assertIn('display: grid;', category)
        manufacturer = rule(PRODUCTS.split(shared, 1)[1], '.quiqqer-products-manufacturerList-entries-container-real')
        self.assertIn('grid-gap: var(--qui-layout-gap, 20px);', category)
        self.assertIn('margin-bottom: 40px;', category)
        self.assertIn('minmax(min(240px, 100%), 1fr)', category)
        self.assertIn('grid-gap: 20px;', manufacturer)
        self.assertIn('minmax(350px, 1fr)', manufacturer)
        for width in (639, 640, 767, 768, 1023, 1024):
            for minimum, gap in ((240, 20), (240, 32), (350, 20)):
                count = (width + gap) // (minimum + gap)
                track = (width - (count - 1) * gap) / count
                self.assertGreaterEqual(track, minimum)
                self.assertAlmostEqual(count * track + (count - 1) * gap, width)

    def test_basket_button_spacing(self):
        default = rule(BUTTONS, 'button')
        small = rule(BUTTONS, '.btn-sm')
        large = rule(BUTTONS, '.btn-lg')
        self.assertEqual(default, rule(BUTTONS, '.btn'))
        inputs = 'input:where([type="submit"], [type="button"], [type="reset"])'
        self.assertEqual(small, rule(BUTTONS, inputs + '.btn-sm'))
        self.assertEqual(large, rule(BUTTONS, inputs + '.btn-lg'))
        self.assertIn('padding: .375rem .75rem;', default)
        self.assertIn('gap: 0.75em;', default)
        self.assertIn('padding-block: 0.5em;', small)
        self.assertIn('padding-inline: 1em;', small)
        self.assertIn('gap: 1em;', large)
        self.assertNotIn('padding', large)
        basket = rule(PRODUCTS, '.product-data-actionButtons-buyNow button')
        self.assertIn('margin: 0 0 0 20px;', basket)
        self.assertIn('min-width: 150px;', basket)
        self.assertNotIn('padding', basket)


if __name__ == '__main__':
    unittest.main()
