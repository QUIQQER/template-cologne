"""Check the Cologne template and stylesheet contracts without a shop installation."""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[2]
SEARCH = (ROOT / 'quiqqer/productsearch/types/search.html').read_text()
LIST = (ROOT / 'quiqqer/products/src/QUI/ERP/Products/Controls/Category/ProductList.html').read_text()
CSS = (ROOT / 'bin/css/products.css').read_text()


class ProductListLayoutTest(unittest.TestCase):
    def test_mobile_search_with_sidebar(self):
        sidebar = SEARCH.split('class="quiqqer-product-sidebar', 1)[1].split('<form', 1)[0]
        self.assertNotIn('hide-on-mobile', sidebar)
        self.assertIn('quiqqer-products-wrapper--search', SEARCH)
        # Include fractional viewport widths just below the desktop breakpoint.
        self.assertRegex(CSS, r'@media not all and \(min-width: 768px\)\s*\{\s*'
                         r'\.quiqqer-products-wrapper--search\s*\{\s*flex-direction: column;')
        self.assertIn('min-width: 0;', CSS.split('.quiqqer-products-search-form input {', 1)[1].split('}')[0])

    def test_empty_gallery_uses_explicit_tracks_only(self):
        self.assertIn('message.product.search.empty', LIST)
        self.assertRegex(CSS, r'\.quiqqer-products-productList-sort__noProducts\s*\{\s*grid-column: 1 / -1;')

    def test_gallery_fits_containers_narrower_than_one_card(self):
        selector = ('.quiqqer-product-list[data-qui-options-view="gallery"] '
                    '.quiqqer-products-productList-products-container-real')
        rule = CSS.split(selector, 1)[1].split('}', 1)[0]
        self.assertIn('grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));', rule)

    def test_pagination_target_survives_empty_start(self):
        self.assertEqual(LIST.count('class="quiqqer-products-productList-products-more"'), 1)
        template = re.sub(r'\{\*.*?\*\}', '', LIST, flags=re.S)
        self.assertRegex(template, r'\{/if\}\s*</div>\s*</div>\s*'
                         r'<div class="quiqqer-products-productList-products-more" '
                         r'\{if !\$count \|\| !\$more\}style="opacity: 0;"\{/if\}')
        self.assertIn('visibility: hidden;', CSS.split('products-more[style=', 1)[1].split('}')[0])

    def test_sort_options_preserve_values_and_labels(self):
        field, = re.findall(r'<select name="sort"[^>]*>(.*?)</select>', LIST, re.S)
        self.assertIn('{foreach $sorts as $sort}', field)
        self.assertIn("""<option value="{$sort.value|escape:'html'}">{$sort.title|escape:'html'}</option>""", field)
        self.assertRegex(CSS, r'@media \(max-width: 500px\)\s*\{\s*'
                         r'\.quiqqer-products-productList-sort-sorting\s*\{\s*flex-grow: 1;')

    def test_mobile_list_reserves_action_column_for_long_words(self):
        mobile = CSS.split('@media screen and (max-width: 767px) {\n    .quiqqer-productList-product-list {', 1)[1]
        mobile = mobile.split('\n}', 1)[0]
        self.assertIn('grid-template-columns: minmax(0, 1fr) auto;', mobile)
        self.assertIn('min-width: 0;', mobile)
        self.assertIn('overflow-wrap: anywhere;', mobile)
        self.assertIn('white-space: normal;', mobile)
        self.assertIn('grid-column: 2 / 3;', mobile)


if __name__ == '__main__':
    unittest.main()
