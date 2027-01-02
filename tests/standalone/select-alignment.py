"""Check the Cologne select box model and the product control overrides."""
from pathlib import Path
import re
import unittest


CSS = Path(__file__).resolve().parents[2] / 'bin/css'


def rule(filename, selector):
    source = (CSS / filename).read_text()
    match = re.search(r'^' + re.escape(selector) + r'\s*\{([^{}]*)\}', source, re.M)
    if not match:
        raise AssertionError(f'Missing rule for {selector}')
    return match.group(1)


class SelectAlignmentTest(unittest.TestCase):
    def test_select_line_fits_inside_configurable_borders(self):
        layout = rule('form.css', 'select,\ndiv.qui-select')
        self.assertIn('box-sizing: border-box;', layout)
        self.assertIn('height: 40px;', layout)
        self.assertIn('line-height: calc(40px - 2 * var(--qui-input-borderWidth, 1px));', layout)
        self.assertIn('line-height: inherit;', rule('form.css', 'div.qui-select .text'))
        self.assertIn('border: var(--qui-input-borderWidth, 1px)', (CSS / 'form.css').read_text())

    def test_product_selects_reserve_space_for_the_dropdown(self):
        native = rule('form.css', 'select')
        self.assertIn('padding-right: 28px;', native)
        self.assertIn('background-position: calc(100% - 10px) center;', native)
        self.assertIn('width: 28px;', rule('form.css', 'div.qui-select .drop-icon'))
        self.assertIn('width: calc(100% - 28px);', rule('form.css', 'div.qui-select .text'))
        sorting = rule('products.css', '.quiqqer-products-productList-sort-sorting .qui-select')
        self.assertIn('padding: 0 10px;', sorting)
        self.assertIn('width: 100%;', rule('products.css', '.quiqqer-products-search-field .qui-select'))


if __name__ == '__main__':
    unittest.main()
