const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');

function stylesheet(name) {
    return readFileSync(join(__dirname, '../../bin/css', name + '.css'), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s+/g, ' ');
}

const buttons = stylesheet('buttons');

test('legacy button layout leaves ProductList category links and view icons alone', () => {
    const base = buttons.split('{')[0];
    assert.ok(!base.includes('.button,'));
    assert.ok(!base.includes(':where(a).button,'));
    assert.doesNotMatch(base, /(?:^|, )\.button,/);
    assert.ok(buttons.includes(':where(a).button:focus-visible,'));
    assert.ok(buttons.includes(':where(a).button:is([disabled], .disabled, .btn-disabled, [aria-disabled="true" i])'));
});

// Inspect the declarations before the first nested rule. Select each state explicitly.
function declarations(css, selector) {
    const body = (' ' + css).split(' ' + selector + ' {')[1];
    assert.ok(body, selector);
    const entries = body.split(/[{}]/, 1)[0].matchAll(/([\w-]+): ([^;]+);/g);
    return Object.fromEntries([...entries].map(([, name, value]) => [name, value]));
}

function resolve(value, properties) {
    const seen = new Set();
    while (value?.startsWith('var(')) {
        assert.ok(!seen.has(value), value);
        seen.add(value);
        const [, key, fallback] = value.match(/^var\((--[\w-]+)(?:, (.+))?\)$/);
        value = properties[key] ?? fallback;
    }
    assert.ok(value, 'Missing CSS fallback');
    return value;
}

const colors = ['color', 'background-color', 'border-color'];

const shared = buttons.slice(buttons.indexOf('button, button.qui-button, a.qui-button,'));
const base = declarations(shared, '.btn-close');
const enabledAction = '&:is(:hover, :active, :focus-visible):where(:not( ' +
    ':disabled, [disabled], .disabled, .btn-disabled, [aria-disabled="true" i] ))';
const hover = declarations(shared, enabledAction);
const disabled = declarations(shared, '&:is(:disabled, [disabled], .disabled, .btn-disabled, [aria-disabled="true" i])');

test('plain button links use the shared palette without styling picker spans or special shop links', () => {
    const selectors = shared.split('{')[0];
    assert.ok(selectors.includes(':is(.btn, .button):where(a:not(.quiqqer-products-categoryList-category, ' +
        '.quiqqer-order-basket-small-buttons > .to-the-checkout))'));
    const action = shared.indexOf(enabledAction);
    assert.ok(action >= 0 && action < shared.indexOf('&:is(:disabled,'));
    for (const legacy of [false, true]) {
        const props = {
            ...declarations(buttons, ':where(a.btn, a.button)'),
            ...(legacy ? declarations(buttons, ':where(a.button:not(.btn))') : {}),
            ...base,
            '--qui-colors-link': '#123',
            '--qui-colors-link--hover': '#234'
        };
        const values = state => colors.map(key => resolve(base[key], {...props, ...state}));
        assert.deepEqual(values({}), ['#123', 'transparent', 'transparent']);
        assert.deepEqual(values(hover), [legacy ? '#234' : '#123', 'transparent', 'transparent']);
        for (const [suffix, state, expected] of [
            ['', {}, ['#012', '#eee', '#345']],
            ['--hover', hover, ['#234', '#ddd', '#456']],
            ['--disabled', {...hover, ...disabled}, ['#345', '#ccc', '#567']]
        ]) {
            props['--qui-btn-color' + suffix] = expected[0];
            props['--qui-btn-bgColor' + suffix] = expected[1];
            props['--qui-btn-borderColor' + suffix] = expected[2];
            assert.deepEqual(values(state), expected);
            if (suffix === '--hover') {
                assert.deepEqual(values({...hover, ...disabled}), values({}));
            }
        }
    }
});

test('link defaults yield to primary, secondary, white and both outline forms', () => {
    const links = ':where(a.btn, a.button)';
    const selectors = shared.split('{')[0];
    assert.ok(selectors.includes('.quiqqer-account-menu button.quiqqer-account__login:is(:hover, :focus-visible),'));
    assert.ok(selectors.includes('.btn-outline,'));
    const outline = declarations(shared, '.btn-light-outline, .btn-white-outline)');
    for (const variant of ['primary', 'secondary', 'white']) {
        const name = '.btn-' + variant + '-outline';
        assert.ok(selectors.includes('.btn-' + variant + ','));
        assert.ok(selectors.includes(name + ','));
        assert.ok(buttons.includes('.btn-' + variant + ', ' + name));
        const group = variant === 'primary' ? '.btn-link, .btn-link-dark)' : name;
        assert.ok(buttons.indexOf(links) < buttons.indexOf(group + ' {'));
        const props = {
            ...declarations(buttons, links),
            ...declarations(buttons, group),
            ...base,
            ['--qui-btn-' + variant + '-bg']: '#eee',
            ['--qui-btn-' + variant + '-color']: '#123',
            ['--qui-btn-' + variant + '-bg--hover']: '#ddd'
        };
        const values = state => colors.map(key => resolve(base[key], {...props, ...state}));
        assert.deepEqual(values({}), ['#123', '#eee', '#eee']);
        assert.deepEqual(values(hover), ['#123', '#ddd', '#ddd']);
        assert.deepEqual(values({...hover, ...disabled}), values({}));
        const outlined = {...declarations(buttons, '&:where(.btn-outline, ' + name + ')'), ...outline};
        assert.deepEqual(values(outlined), ['#eee', 'transparent', 'currentColor']);
        assert.deepEqual(values({...outlined, ...hover}), values(hover));
        assert.deepEqual(values({...outlined, ...hover, ...disabled}), values(outlined));
    }
});

test('button link hover leaves the more specific product card text color intact', () => {
    assert.doesNotMatch(shared, /&:where\(a\):hover/);
    const linkHover = declarations(shared, 'a.btn:where(&):hover');
    assert.equal(linkHover.color, 'var(--_btn-current-color)');
});

test('keyboard focus stays visible on native form actions and disabled links', () => {
    const selector = 'input:is([type="submit"], [type="button"], [type="reset"]):focus-visible';
    const ring = declarations(buttons, selector);
    const group = buttons.slice(0, buttons.indexOf(selector)).split('}').at(-1).trim().split(/, */);
    assert.ok(group.includes('button:focus-visible'));
    assert.ok(group.includes('a.btn-disabled:focus-visible'));
    assert.ok(group.includes('a.qui-button:focus-visible'));
    assert.ok(group.includes('.btn:focus-visible'));

    for (const type of ['submit', 'button', 'reset']) {
        assert.ok(shared.split('{')[0].includes('input[type="' + type + '"],'));
    }
    assert.equal(ring.outline, '2px solid var(--qui-colors-focus-ring, #174f91)');
    assert.equal(ring['outline-offset'], '3px');
    assert.doesNotMatch(buttons, /outline: none/);
    assert.equal(disabled.cursor, 'not-allowed');
    assert.equal(disabled.opacity, '0.6');
});

test('QUI button focus overrides the inline outline reset from Button.js', () => {
    const rule = declarations(buttons, 'button.qui-button:focus-visible');
    assert.equal(rule.outline, '2px solid var(--qui-colors-focus-ring, #174f91) !important');
});

test('warning and light outlines retain Cologne colors unless overridden by a child', () => {
    for (const [variant, fallback] of [['warning', '#f4bd16'], ['light', '#aaa']]) {
        const palette = declarations(buttons, '&:where(.btn-outline, .btn-' + variant + '-outline)');
        const color = palette['--_btn-outline-color'];
        assert.equal(resolve(color, {}), fallback);
        assert.equal(resolve(color, {['--qui-btn-' + variant + '-outline-color']: '#456'}), '#456');
    }

    const light = declarations(buttons, '&:where(.btn-outline, .btn-light-outline)');
    assert.equal(resolve(light['--_btn-outline-color'], {'--qui-btn-light-color': '#234'}), '#234');
});

test('child colors survive disabled hover and focus, including outline buttons', () => {
    const primary = declarations(buttons, '.btn-link, .btn-link-dark)');
    const properties = {
        ...primary,
        ...base,
        '--theme--qui-btn-primary-bg': '#456',
        '--theme--qui-btn-primary-color': '#fff',
        '--qui-btn-primary-bg': '#234',
        '--qui-btn-primary-color': '#eee',
        '--qui-btn-primary-bg--hover': '#345',
        '--qui-btn-primary-color--disabled': '#abc'
    };
    const values = state => colors.map(key => resolve(base[key], {...properties, ...state}));
    assert.deepEqual(values({}), ['#eee', '#234', '#234']);
    assert.deepEqual(values(hover), ['#eee', '#345', '#345']);
    assert.deepEqual(values({...hover, ...disabled}), ['#abc', '#234', '#234']);
    const outline = declarations(shared, '.btn-light-outline, .btn-white-outline)');
    const palette = declarations(buttons, '&:where(.btn-outline, .btn-primary-outline)');
    assert.deepEqual(values({...outline, ...palette, ...hover, ...disabled}), ['#234', 'transparent', 'currentColor']);
});

test('primary colors fall back from local overrides to theme and Cologne defaults', () => {
    const primary = declarations(buttons, '.btn-link, .btn-link-dark)');
    const values = overrides => colors.map(key => resolve(base[key], {...base, ...primary, ...overrides}));
    assert.deepEqual(values({}), ['#fff', '#3986dd', '#3986dd']);
    const theme = {'--theme--qui-btn-primary-bg': '#123', '--theme--qui-btn-primary-color': '#eee'};
    assert.deepEqual(values(theme), ['#eee', '#123', '#123']);
    assert.deepEqual(values({...theme, '--qui-btn-primary-bg': '#456'}), ['#eee', '#456', '#456']);
});
