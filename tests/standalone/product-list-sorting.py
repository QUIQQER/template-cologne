"""Check the mobile ProductList width budget with the bundled font.

Use --local for Cologne CSS checks only. For the full width calculation,
run with Python 3 and fontTools with WOFF2 support, passing the local shop reference directory.
"""
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET


def stylesheet(path):
    return re.sub(r'/\*.*?\*/', '', path.read_text(), flags=re.S)


def check_rule(source, selector, *declarations):
    for group, body in re.findall(r'([^{}]+)\{([^{}]*)\}', source):
        if selector in (name.strip() for name in group.split(',')):
            properties = [item.strip() for item in body.split(';')]
            if all(item in properties for item in declarations):
                return
    sys.exit(f'Check layout assumption for {selector}: {declarations}')


root = Path(__file__).resolve().parents[2]
if len(sys.argv) != 2:
    sys.exit('Usage: product-list-sorting.py --local | SHOP_DIRECTORY')

css = root / 'bin/css'
products = stylesheet(css / 'products.css')
form = stylesheet(css / 'form.css')
grid = stylesheet(css / 'style.css')

# Guard the layout assumptions used by the width calculation.
bar = '.quiqqer-products-productList-sort'
sorting = bar + '-sorting'
check_rule(products, '.quiqqer-products-productList-products ' + bar, 'display: flex')
check_rule(products, bar + ' ' + bar + '-filter-mobile', 'width: 40px', 'margin: 0 10px 0 0 !important')
check_rule(products, sorting + ' .qui-select', 'padding: 0 10px')
check_rule(grid, '.grid-container', 'padding-left: 20px', 'padding-right: 20px')
check_rule(form, 'div.qui-select .text', 'width: calc(100% - 28px)')
mobile = re.search(r'@media\s*\(max-width:\s*500px\)\s*\{\s*' + re.escape(sorting)
                   + r'\s*\{\s*flex-grow:\s*1;\s*\}', products)
if sys.argv[1] == '--local':
    if not mobile:
        sys.exit('Mobile sorting must grow to fill the space beside the filter')
    print('Cologne sorting CSS passed. Shop styles and translated label width were not tested.')
    sys.exit(0)

from fontTools.ttLib import TTFont

shop = Path(sys.argv[1]).resolve()
control = stylesheet(shop / 'products/src/QUI/ERP/Products/Controls/Category/ProductList.css')
select = stylesheet(shop / 'qui/qui/controls/buttons/Select.css')
locale = ET.parse(shop / 'products/locale/de.xml')
label = locale.findtext(".//locale[@name='product.list.sort.placeholder']/de")
font = TTFont(root / 'bin/fonts/maven-pro-v11-latin-regular.woff2')
glyphs = font.getBestCmap()
advance = sum(font['hmtx'][glyphs[ord(char)]][0] for char in label)
required = advance * 16 / font['head'].unitsPerEm

check_rule(control, sorting, 'font-size: 16px')
check_rule(control, sorting, 'width: calc(50% - 10px)')
check_rule(control, sorting + ' .qui-select', 'width: 100%')
check_rule(select, '.qui-select .text', 'padding-left: 5px')

failed = False
for viewport in (360, 390):
    for filter_space in (0, 50):
        row = viewport - 2 * 20
        field = row - filter_space if mobile else row / 2 - 10
        available = field - 2 * (1 + 10) - 28 - 5
        fits = required <= available and field + filter_space <= row
        print(f'{viewport}px, filter {filter_space}px: {available}px for {required:.2f}px '
              f'{"PASS" if fits else "FAIL"}')
        failed |= not fits

if failed:
    sys.exit(1)
