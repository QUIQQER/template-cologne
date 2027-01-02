"""Exercise the price branches with synthetic objects. Run with python3 -B tests/standalone/product-prices.py."""
from pathlib import Path
import re

controls = Path(__file__).resolve().parents[2] / 'quiqqer/products/src/QUI/ERP/Products/Controls'


def render(source, **values):
    # Interpret only the Smarty tags in the price block. Missing objects must never be dereferenced.
    conditions = {
        "$Site->getProject()->getConfig('templateCologne.settings.showRetailPrice')": values.get('show', True),
        "$Product->hasOfferPrice()": values.get('offer', False),
        "$Product->getAttribute('hasVariablePrice')": values.get('variable', False),
        "!$hidePrice": not values.get('hide', False),
        "$Price->getPrice() < $PriceRetail->getPrice()": lambda: values['Price'][0] < values['PriceRetail'][0],
    }
    output = []
    active = True
    stack = []
    for tag in re.findall(r'\{(?:if |elseif |else|/if|assign |control |\$)[^{}]*\}', source):
        if tag.startswith(('{if ', '{elseif ')):
            if tag.startswith('{if '):
                stack.append((active, False))
            parent, matched = stack[-1]
            terms = tag.split(' ', 1)[1][:-1].split('&&')
            active = parent and not matched
            for term in terms:
                if not active:
                    break
                key = term.strip()
                condition = conditions[key] if key in conditions else values[key[1:]]
                active = bool(condition() if callable(condition) else condition)
            stack[-1] = parent, matched or active
        elif tag == '{else}':
            parent, matched = stack[-1]
            active = parent and not matched
        elif tag == '{/if}':
            active, _ = stack.pop()
        elif active:
            if tag.startswith('{assign '):
                name = tag.split('var=')[1].split()[0]
                if name != 'OfferPrice':
                    values[name] = values[tag.split('value=$')[1][:-1]]
            else:
                if tag.startswith('{control '):
                    name = tag.split('Price=$')[1][:-1]
                else:
                    name = tag[2:].split('->create()')[0]
                if values[name] is None:
                    raise ValueError(f'missing {name}')
                output.append(values[name])
    if stack:
        raise ValueError('unclosed condition')
    return output


def check(path, source, defaults, cases):
    failures = 0
    for name, changes, expected in cases:
        try:
            actual = render(source, **(defaults | changes))
            if actual != expected:
                raise ValueError(f'expected {expected}, got {actual}')
        except (ValueError, TypeError, KeyError) as error:
            print(f'{path.name} {name}: {error}')
            failures += 1
    print(f'{path.name}: {len(cases) - failures}/{len(cases)} passed')
    return failures


failures = 0
for path in sorted((controls / 'Products').glob('Product*.html')):
    source = path.read_text().split('class="product-data-price"', 1)[1].split('\n\n', 1)[0]
    defaults = dict(Price=(10,), PriceRetail=(15,), PriceDisplay='main', PriceRetailDisplay='retail', PriceOldDisplay='old')
    failures += check(path, source, defaults, [
        ('missing price', dict(Price=None), ['main']),
        ('missing retail', dict(PriceRetail=None), ['main']),
        ('missing retail display', dict(PriceRetailDisplay=None), ['main']),
        ('missing main display', dict(Price=None, PriceDisplay=None), []),
        ('missing old display', dict(offer=True, PriceOldDisplay=None), ['retail', 'main']),
        ('offer', dict(offer=True), ['old', 'main']),
        ('retail', {}, ['retail', 'main']),
        ('equal', dict(Price=(15,)), ['main']),
        ('higher', dict(Price=(16,)), ['main']),
        ('zero', dict(Price=(0,)), ['retail', 'main']),
        ('disabled', dict(show=False, offer=True), ['main']),
    ])

for name in ('Details', 'Gallery', 'List'):
    path = controls / 'Category' / f'ProductList{name}.html'
    source = path.read_text().split("{if $Product->getAttribute('hasVariablePrice')}", 1)[1]
    source = "{if $Product->getAttribute('hasVariablePrice')}" + source.split('\n    </div>\n', 1)[0]
    if name == 'Details':
        source = source.split('\n        </div>\n', 1)[0]
    defaults = {'Product->getPrice()': 'from', 'Product->getPriceDisplay()': 'main', 'OfferPrice': 'old'}
    failures += check(path, source, defaults, [
        ('missing variable price', {'variable': True, 'Product->getPrice()': None}, []),
        ('variable', dict(variable=True), ['from']),
        ('missing display', {'Product->getPriceDisplay()': None, 'OfferPrice': None}, []),
        ('regular', dict(OfferPrice=None), ['main']),
        ('offer', {}, ['old', 'main']),
    ])

raise SystemExit(bool(failures))
