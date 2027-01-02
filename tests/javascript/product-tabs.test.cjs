const assert = require('node:assert/strict');
const {getEventListeners} = require('node:events');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../../bin/javascript/controls/ProductTabs.js'), 'utf8');

function fixture() {
    const window = new EventTarget();
    const observers = new Set();
    const frames = new Map();
    const calls = [];
    let frameId = 0;
    let current;
    let control;

    const parent = {
        dataset: {quiid: 'product'},
        setAttribute,
        contains: root => root === current.root
    };
    const product = {
        $TabContainer: new EventTarget(),
        nextTab: () => move(1),
        prevTab: () => move(-1),
        resize: () => calls.push('resize')
    };

    function move(step) {
        calls.push(step);
        const index = current.tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
        current.tabs[(index + step + current.tabs.length) % current.tabs.length].click();
    }

    function notify(target, attribute) {
        for (const observer of observers) {
            for (let node = target; node; node = node.parentElement) {
                const options = observer.targets.get(node);
                if (!options || (node !== target && !options.subtree)) {
                    continue;
                }

                const watchesAttribute = options.attributes && options.attributeFilter.includes(attribute);
                if (attribute ? watchesAttribute : options.childList) {
                    observer.sync([{target}]);
                    break;
                }
            }
        }
    }

    vm.runInNewContext(source, {
        window,
        getComputedStyle: node => ({visibility: 'visible', opacity: '1', ...node.style}),
        define(name, dependencies, factory) {
            control = factory({Controls: {getById: () => product}}, class {});
        },
        Class: function (methods) { return methods; },
        MutationObserver: class {
            targets = new Map();
            constructor(sync) { this.sync = sync; }
            observe(target, options) {
                this.targets.set(target, options);
                observers.add(this);
            }
            disconnect() { observers.delete(this); }
        },
        requestAnimationFrame(callback) {
            frames.set(frameId, callback);
            return frameId++;
        },
        cancelAnimationFrame: id => frames.delete(id)
    });

    control.parent = () => {};
    control.getId = () => 42;
    control.getElm = () => current.root;
    control.addEvents = events => Object.assign(control, events);
    control.destroy = () => control.onDestroy();
    control.initialize();

    function setAttribute(name, value) {
        this[name] = value;
        notify(this, name);
    }

    function removeAttribute(name) {
        delete this[name];
        notify(this, name);
    }

    function render() {
        const list = new EventTarget();
        list.setAttribute = setAttribute;
        const ownerDocument = {activeElement: null};
        const previous = new EventTarget();
        const next = new EventTarget();
        const panels = [0, 1, 2].map(index => ({
            id: 'panel' + index,
            inert: false,
            getAttribute(name) { return this[name]; },
            setAttribute,
            removeAttribute,
            classList: {toggle(name, value) { this[name] = value; }}
        }));
        const tabs = panels.map((panel, index) => ({
            id: 'tab' + index,
            ownerDocument,
            parentElement: list,
            'aria-selected': String(index === 0),
            'aria-controls': panel.id,
            getAttribute(name) { return this[name]; },
            setAttribute,
            removeAttribute,
            matches(selector) { return selector === ':disabled' && (this.disabled || this.fieldsetDisabled); },
            closest(selectors) {
                for (let node = this; node; node = node.parentElement) {
                    if (selectors.includes('[hidden]') && node.hidden) return node;
                    if (selectors.includes('[inert]') && node.inert) return node;
                    for (const name of ['aria-hidden', 'aria-disabled']) {
                        if (selectors.includes(`[${name}="true" i]`) && node[name]?.toLowerCase() === 'true') {
                            return node;
                        }
                    }
                }
                return null;
            },
            getClientRects() { return this.noBox ? [] : [{}]; },
            focus() { ownerDocument.activeElement = this; },
            click() {
                for (const tab of tabs) tab['aria-selected'] = String(tab === this);
                notify(this, 'aria-selected');
            }
        }));
        // Keep the original tab/panel pairs independent of the current DOM order.
        let order = tabs;
        list.querySelectorAll = () => order.slice();
        list.querySelector = () => order.find(tab => tab.getAttribute('aria-selected') === 'true');
        list.replaceChildren = (...children) => {
            order = children;
            notify(list);
        };
        const sheets = {
            contains: node => panels.includes(node),
            querySelectorAll: () => panels,
            replaceChildren(...children) {
                panels.splice(0, panels.length, ...children);
                notify(this);
            }
        };
        const elements = {
            '[data-name="tabs"]': list,
            '[data-name="panels"]': sheets,
            '[data-name="previous"]': previous,
            '[data-name="next"]': next
        };
        const article = {parentElement: parent, setAttribute};
        const root = {
            parentElement: article,
            setAttribute,
            closest: () => article,
            contains: element => element === list,
            querySelector: selector => elements[selector]
        };
        list.parentElement = {parentElement: root, setAttribute, removeAttribute};
        sheets.parentElement = root;
        for (const panel of panels) {
            panel.parentElement = sheets;
        }
        current = {root, list, tabs, panels, sheets, previous, next, ownerDocument};
        return current;
    }

    function flush() {
        for (const [id, callback] of frames) {
            frames.delete(id);
            callback();
        }
    }

    return {control, product, frames, calls, render, flush, window, removed: () => notify(parent)};
}

function clickBoth(view) {
    view.next.dispatchEvent(new Event('click'));
    view.previous.dispatchEvent(new Event('click'));
}

test('a variant panel replaced under an existing tab gets the current label and selection', () => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    const [first, middle, last] = view.panels;
    const replacement = {...middle, id: 'panel1', inert: false, 'aria-labelledby': 'tab1'};
    view.sheets.replaceChildren(first, replacement, last);
    view.tabs[1].click();
    checkSelection(view, 1);
    assert.equal(middle['aria-hidden'], 'true');
});

test('a hidden field removed during focus cannot activate a missing panel or strand focus', t => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    const [first, middle, last] = view.panels;
    const [start, target, end] = view.tabs;
    start.focus();
    end.hidden = true;
    const click = t.mock.method(target, 'click');
    t.mock.method(target, 'focus', () => {
        view.ownerDocument.activeElement = target;
        view.sheets.replaceChildren(first, last);
    }, {times: 1});

    assert.equal(press(view, 'ArrowRight'), true);
    assert.equal(click.mock.callCount(), 0);
    assert.equal(view.ownerDocument.activeElement, start);
    assert.equal(target.getAttribute('aria-controls'), undefined);
    view.sheets.replaceChildren(first, middle, last);
    navigate(view, 'ArrowRight', 1);
});

test('hiding the focused field moves focus to the available tab without activating it', () => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    view.tabs[0].focus();
    view.panels[0].setAttribute('hidden', true);
    assert.equal(view.ownerDocument.activeElement, view.tabs[1]);
    assert.equal(view.tabs[1].tabIndex, 0);
    assert.equal(view.tabs[0]['aria-selected'], 'true');
    assert.equal(view.panels[0]['aria-hidden'], 'true');
    view.panels[0].removeAttribute('hidden');
    checkSelection(view, 0);
});

test('focus follows consecutive hidden fields without changing selection', () => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    view.tabs[0].focus();
    view.panels[0].setAttribute('hidden', true);
    view.panels[1].setAttribute('hidden', true);
    assert.equal(view.ownerDocument.activeElement, view.tabs[2], 'Focus should follow the remaining field');
    assert.equal(view.tabs[2].tabIndex, 0);
    assert.equal(view.tabs[0]['aria-selected'], 'true');
});

test('a variant restoring the server label keeps the scoped tab reference', () => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    view.panels[1].setAttribute('aria-labelledby', 'tab1');
    checkSelection(view, 0);
});

test('removing a field tab clears its panel label until the tab returns', () => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    const [first, middle, last] = view.tabs;
    view.list.replaceChildren(first, last);
    assert.equal(view.panels[1].getAttribute('aria-labelledby'), undefined);
    view.list.replaceChildren(first, middle, last);
    checkSelection(view, 0);
});

test('a child template label survives a variant reimport and tab removal', () => {
    const f = fixture();
    const view = f.render();
    view.panels[1].setAttribute('aria-labelledby', 'custom-heading');
    f.control.onImport();
    f.control.onImport();
    view.list.replaceChildren(view.tabs[0], view.tabs[2]);
    assert.equal(view.panels[1].getAttribute('aria-labelledby'), 'custom-heading');
});

function press(view, key, target = view.list.querySelector()) {
    const event = new Event('keydown', {cancelable: true});
    event.key = key;
    Object.defineProperty(event, 'target', {value: target});
    view.list.dispatchEvent(event);
    return event.defaultPrevented;
}

function checkSelection(view, selected, entry = selected) {
    view.tabs.forEach((tab, index) => {
        const panel = view.panels[index];
        const active = selected === index;
        assert.equal(tab['aria-controls'], panel.id);
        assert.equal(panel['aria-labelledby'], tab.id);
        assert.equal(tab['aria-selected'], String(active));
        assert.equal(tab.tabIndex, entry === index ? 0 : -1, tab.id);
        assert.equal(panel.tabIndex, active ? 0 : -1);
        assert.equal(panel['aria-hidden'], String(!active));
        assert.equal(panel.inert, !active);
        assert.equal(panel.classList.hide, !active);
    });
}

function navigate(view, key, index) {
    assert.equal(press(view, key), true);
    assert.equal(view.ownerDocument.activeElement, view.tabs[index], key);
    checkSelection(view, index);
}

test('variant replacement drops both old clicks and cancels pending frames even on attached teardown', () => {
    const f = fixture();
    const old = f.render();
    f.control.onImport();
    const active = f.render();
    f.control.onImport();
    clickBoth(old);
    assert.equal(press(old, 'End'), false);
    assert.deepEqual(f.calls, []);
    assert.equal(f.frames.size, 1);
    assert.equal(f.product.$Prev, active.previous);
    assert.equal(f.product.$Next, active.next);
    clickBoth(active);
    assert.deepEqual(f.calls, [1, -1]);

    const [pending] = f.frames.values();
    f.control.destroy();
    assert.equal(f.frames.size, 0);
    pending();
    clickBoth(old);
    clickBoth(active);
    assert.deepEqual(f.calls, [1, -1]);
    assert.equal(press(active, 'End'), false);
});

test('reimporting the same variant after Products resets its tab container keeps one binding per button', () => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    const [stale] = f.frames.values();
    f.product.$TabContainer = view.list;
    f.control.onImport();
    assert.equal(f.frames.size, 1);
    stale();
    assert.deepEqual(f.calls, []);
    f.flush();
    view.next.dispatchEvent(new Event('click'));
    checkSelection(view, 1);
    view.previous.dispatchEvent(new Event('click'));
    checkSelection(view, 0);
    assert.deepEqual(f.calls, ['resize', 1, -1]);

    for (const [key, index] of [['ArrowLeft', 2], ['ArrowRight', 0], ['End', 2], ['Home', 0]]) {
        navigate(view, key, index);
    }
    f.control.destroy();
    clickBoth(view);
    assert.deepEqual(f.calls, ['resize', 1, -1]);
});

for (const state of ['disabled', 'hidden', 'inert']) {
    for (const index of [0, 1, 2]) {
        test(`keyboard navigation skips ${state} tab ${index} until released`, t => {
            const f = fixture();
            const view = f.render();
            f.control.onImport();
            const first = index === 0 ? 1 : 0;
            const last = index === 2 ? 1 : 2;
            navigate(view, first === 0 ? 'Home' : 'ArrowRight', first);

            const blocked = view.tabs[index];
            const focus = t.mock.method(blocked, 'focus');
            const click = t.mock.method(blocked, 'click');
            blocked[state] = true;
            navigate(view, 'ArrowRight', last);
            navigate(view, 'ArrowLeft', first);
            navigate(view, 'ArrowLeft', last);
            navigate(view, 'ArrowRight', first);
            navigate(view, 'End', last);
            navigate(view, 'Home', first);
            assert.equal(focus.mock.callCount(), 0);
            assert.equal(click.mock.callCount(), 0);

            blocked[state] = false;
            navigate(view, ['Home', 'ArrowRight', 'End'][index], index);
            assert.equal(click.mock.callCount(), 1);
        });
    }
}

for (const [reason, properties] of [
    ['disabled fieldset', {fieldsetDisabled: true}],
    ['aria-disabled', {'aria-disabled': 'TRUE'}],
    ['hidden wrapper', {parentElement: {'aria-hidden': 'true'}}],
    ['inert wrapper', {parentElement: {inert: true}}],
    ['missing layout box', {noBox: true}],
    ['CSS visibility', {checkVisibility: options => !options.checkVisibilityCSS}],
    ['CSS opacity', {checkVisibility: options => !options.checkOpacity}],
    ['invisible tab without checkVisibility', {style: {visibility: 'hidden'}}],
    ['transparent wrapper without checkVisibility', {parentElement: {style: {opacity: '0'}}}],
    ['rejected focus', {focus() {}}]
]) {
    test(`keyboard navigation skips the middle tab with ${reason}`, t => {
        const f = fixture();
        const view = f.render();
        f.control.onImport();
        const middle = Object.assign(view.tabs[1], properties);
        const click = t.mock.method(middle, 'click');
        navigate(view, 'ArrowRight', 2);
        navigate(view, 'ArrowLeft', 0);
        assert.equal(click.mock.callCount(), 0);
    });
}

test('a child template can disable a tab during focus before activation', t => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    const middle = view.tabs[1];
    const focus = middle.focus.bind(middle);
    const click = t.mock.method(middle, 'click');
    t.mock.method(middle, 'focus', () => {
        focus();
        middle.setAttribute('aria-disabled', 'true');
    }, {times: 1});

    navigate(view, 'ArrowRight', 2);
    assert.equal(click.mock.callCount(), 0);

    middle.setAttribute('aria-disabled', 'false');
    navigate(view, 'ArrowLeft', 1);
    assert.equal(click.mock.callCount(), 1);
});

test('a child template redirecting focus to search stops arrow navigation', t => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    const search = {};
    view.tabs[0].focus();
    t.mock.method(view.tabs[1], 'focus', () => {
        view.ownerDocument.activeElement = search;
    }, {times: 1});

    assert.equal(press(view, 'ArrowRight'), true);
    assert.equal(view.ownerDocument.activeElement, search);
    checkSelection(view, 0);

    view.tabs[0].focus();
    navigate(view, 'ArrowRight', 1);
    f.control.destroy();
});

test('one or no available tabs leave selection unchanged without another activation', t => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    navigate(view, 'ArrowRight', 1);
    const clicks = view.tabs.map(tab => t.mock.method(tab, 'click'));
    view.tabs[0].hidden = true;
    view.tabs[2].inert = true;

    for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
        navigate(view, key, 1);
    }

    view.list.setAttribute('aria-disabled', 'true');
    const focus = t.mock.method(view.tabs[1], 'focus');
    for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
        assert.equal(press(view, key), true);
        assert.equal(view.ownerDocument.activeElement, view.tabs[1]);
        checkSelection(view, 1, null);
    }
    assert.equal(focus.mock.callCount(), 0);
    for (const click of clicks) {
        assert.equal(click.mock.callCount(), 0);
    }

    view.list.setAttribute('aria-disabled', 'false');
    checkSelection(view, 1);
    view.tabs[2].inert = false;
    navigate(view, 'ArrowRight', 2);
});

test('reimport after a tab container reset replaces only buttons still owned by Cologne', () => {
    const f = fixture();
    const old = f.render();
    f.control.onImport();

    const active = f.render();
    f.product.$TabContainer = active.list;
    f.product.$Prev = active.previous;
    active.previous.addEventListener('click', f.product.prevTab);
    f.control.onImport();

    clickBoth(old);
    assert.deepEqual(f.calls, []);
    active.next.dispatchEvent(new Event('click'));
    assert.deepEqual(f.calls, [1]);
    checkSelection(active, 1);
    assert.equal(f.product.$Next, active.next);
    active.previous.dispatchEvent(new Event('click'));
    checkSelection(active, 0);

    f.control.destroy();
    clickBoth(active);
    assert.deepEqual(f.calls, [1, -1, -1]);
    assert.equal(f.frames.size, 0);
});

test('article removal disconnects the variant and cancels its first frame', () => {
    const f = fixture();
    const old = f.render();
    f.control.onImport();
    f.render();
    f.removed();
    assert.equal(getEventListeners(f.window, 'resize').length, 0);
    assert.equal(f.frames.size, 0);
    clickBoth(old);
    assert.deepEqual(f.calls, []);
});

test('existing Products bindings survive import and destruction', () => {
    const f = fixture();
    const view = f.render();
    f.product.$Next = view.next;
    f.product.$Prev = view.previous;
    view.next.addEventListener('click', f.product.nextTab);
    view.previous.addEventListener('click', f.product.prevTab);
    f.control.onImport();
    clickBoth(view);
    f.control.destroy();
    clickBoth(view);
    assert.deepEqual(f.calls, [1, -1, 1, -1]);
    assert.equal(f.frames.size, 0);
});

test('the initial import leaves the current Products tab bar alone', () => {
    const f = fixture();
    const view = f.render();
    f.product.$TabContainer = view.list;
    f.control.onImport();
    clickBoth(view);
    assert.deepEqual(f.calls, []);
    assert.equal(f.frames.size, 0);
    f.control.destroy();
});

for (const direction of ['previous', 'next']) {
    test('only the missing binding is restored when Products owns ' + direction, () => {
        const f = fixture();
        const view = f.render();
        const previous = direction === 'previous';
        f.product[previous ? '$Prev' : '$Next'] = view[direction];
        view[direction].addEventListener('click', previous ? f.product.prevTab : f.product.nextTab);
        f.control.onImport();
        f.control.onImport();
        clickBoth(view);
        assert.deepEqual(f.calls, [1, -1]);
        f.control.destroy();
        clickBoth(view);
        assert.deepEqual(f.calls, [1, -1, previous ? -1 : 1]);
    });
}

for (const [attribute, value] of [
    ['disabled', 'disabled'],
    ['hidden', 'hidden'],
    ['inert', 'inert'],
    ['aria-disabled', 'TRUE'],
    ['aria-hidden', 'true'],
    ['class', 'concealed'],
    ['style', 'display: none']
]) {
    test(`a selected tab blocked by ${attribute} before import or later yields the tab stop until released`, t => {
        const f = fixture();
        const view = f.render();
        const selected = view.tabs[0];
        selected.checkVisibility = () => selected.class !== 'concealed' && selected.style !== 'display: none';
        const clicks = view.tabs.map(tab => t.mock.method(tab, 'click'));

        selected.setAttribute(attribute, value);
        f.control.onImport();
        checkSelection(view, 0, 1);
        selected.removeAttribute(attribute);
        checkSelection(view, 0);

        selected.setAttribute(attribute, value);
        checkSelection(view, 0, 1);
        selected.removeAttribute(attribute);
        checkSelection(view, 0);
        assert.equal(view.ownerDocument.activeElement, null);
        for (const click of clicks) {
            assert.equal(click.mock.callCount(), 0);
        }
    });
}

test('the tab stop follows available alternatives even when all tabs are temporarily blocked', () => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    view.tabs[1].click();
    view.tabs[1].setAttribute('disabled', 'disabled');
    checkSelection(view, 1, 0);
    view.tabs[0].setAttribute('hidden', 'hidden');
    checkSelection(view, 1, 2);
    view.tabs[2].setAttribute('inert', 'inert');
    checkSelection(view, 1, null);
    view.tabs[0].removeAttribute('hidden');
    checkSelection(view, 1, 0);
    view.tabs[1].removeAttribute('disabled');
    checkSelection(view, 1);
});

test('arrow navigation from the tab stop lets Products change selection before release', () => {
    const f = fixture();
    const view = f.render();
    view.tabs[0].setAttribute('hidden', 'hidden');
    f.control.onImport();
    checkSelection(view, 0, 1);
    const entry = view.tabs.find(tab => tab.tabIndex === 0);
    entry.focus();
    assert.equal(press(view, 'ArrowRight', view.ownerDocument.activeElement), true);
    checkSelection(view, 2);
    view.tabs[0].removeAttribute('hidden');
    checkSelection(view, 2);
    assert.equal(view.ownerDocument.activeElement, view.tabs[2]);
});

test('revealing a child template wrapper restores entry even when the selected tab stays blocked', () => {
    const f = fixture();
    const view = f.render();
    view.list.parentElement.setAttribute('aria-hidden', 'true');
    view.tabs[0].setAttribute('disabled', 'disabled');
    f.control.onImport();
    checkSelection(view, 0, null);
    view.list.parentElement.setAttribute('aria-hidden', 'false');
    checkSelection(view, 0, 1);
    view.root.setAttribute('aria-disabled', 'true');
    checkSelection(view, 0, null);
    view.root.setAttribute('aria-disabled', 'false');
    checkSelection(view, 0, 1);
});

test('revealing the product after import restores entry through a still available tab', () => {
    const f = fixture();
    const view = f.render();
    const article = view.root.parentElement;
    const container = article.parentElement;
    article.setAttribute('aria-hidden', 'true');
    view.tabs[0].setAttribute('disabled', 'disabled');
    f.control.onImport();
    checkSelection(view, 0, null);

    article.setAttribute('aria-hidden', 'false');
    checkSelection(view, 0, 1);
    container.setAttribute('aria-disabled', 'true');
    checkSelection(view, 0, null);
    view.tabs[0].removeAttribute('disabled');
    checkSelection(view, 0, null);
    container.setAttribute('aria-disabled', 'false');
    checkSelection(view, 0);
});

test('opening a child details wrapper restores the tab stop without changing selection', () => {
    const f = fixture();
    const view = f.render();
    const details = view.list.parentElement;
    for (const tab of view.tabs) {
        tab.getClientRects = () => 'open' in details ? [{}] : [];
    }
    view.tabs[0].setAttribute('disabled', 'disabled');
    f.control.onImport();
    checkSelection(view, 0, null);

    details.setAttribute('open', '');
    checkSelection(view, 0, 1);
    details.removeAttribute('open');
    checkSelection(view, 0, null);
    view.tabs[0].removeAttribute('disabled');
    checkSelection(view, 0, null);
    details.setAttribute('open', '');
    checkSelection(view, 0);
    assert.equal(view.ownerDocument.activeElement, null);
});

test('width changes alone move the tab stop without activating a tab or updating panels', t => {
    const f = fixture();
    const view = f.render();
    f.window.innerWidth = 1024;
    for (const tab of view.tabs) {
        tab.getClientRects = () => f.window.innerWidth < 480 ? [] : [{}];
    }
    // The selected tab keeps its layout box even when a media query hides it.
    view.tabs[1].checkVisibility = () => f.window.innerWidth >= 768;
    f.control.onImport();
    view.tabs[1].click();
    checkSelection(view, 1);
    const clicks = view.tabs.map(tab => t.mock.method(tab, 'click'));
    const updates = view.panels.map(panel => t.mock.method(panel, 'setAttribute'));

    for (const [width, entry] of [[767, 0], [360, null], [480, 0], [768, 1]]) {
        f.window.innerWidth = width;
        f.window.dispatchEvent(new Event('resize'));
        checkSelection(view, 1, entry);
        assert.equal(view.ownerDocument.activeElement, null);
    }

    for (const method of [...clicks, ...updates]) {
        assert.equal(method.mock.callCount(), 0);
    }
});

test('reimport replaces the resize listener and teardown removes it', () => {
    const f = fixture();
    const old = f.render();
    f.control.onImport();
    const view = f.render();
    f.control.onImport();
    assert.equal(getEventListeners(f.window, 'resize').length, 1);

    old.tabs[0].noBox = true;
    view.tabs[0].noBox = true;
    f.window.dispatchEvent(new Event('resize'));
    checkSelection(old, 0);
    checkSelection(view, 0, 1);

    f.control.destroy();
    assert.equal(getEventListeners(f.window, 'resize').length, 0);
    view.tabs[0].noBox = false;
    f.window.dispatchEvent(new Event('resize'));
    checkSelection(view, 0, 1);
});

test('moving existing tabs changes the fallback tab stop without activating another panel', t => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    const [selected, second, third] = view.tabs;
    const clicks = view.tabs.map(tab => t.mock.method(tab, 'click'));
    const ids = () => view.tabs.map((tab, index) => [tab.id, view.panels[index].id]);
    const originalIds = ids();

    view.list.replaceChildren(third, selected, second);
    checkSelection(view, 0);
    selected.setAttribute('disabled', 'disabled');
    checkSelection(view, 0, 2);

    view.list.replaceChildren(selected, second, third);
    checkSelection(view, 0, 1);
    view.list.replaceChildren(third, second, selected);
    checkSelection(view, 0, 2);
    selected.removeAttribute('disabled');
    checkSelection(view, 0);

    assert.deepEqual(ids(), originalIds);
    assert.equal(view.ownerDocument.activeElement, null);
    for (const click of clicks) {
        assert.equal(click.mock.callCount(), 0);
    }
});

test('arrow keys, Home and End focus and activate tabs in each new DOM order', t => {
    const f = fixture();
    const view = f.render();
    f.control.onImport();
    const [first, second, third] = view.tabs;
    const clicks = view.tabs.map(tab => t.mock.method(tab, 'click'));

    view.list.replaceChildren(third, second, first);
    navigate(view, 'ArrowRight', 2);
    navigate(view, 'ArrowLeft', 0);
    navigate(view, 'Home', 2);
    navigate(view, 'End', 0);

    view.list.replaceChildren(second, first, third);
    navigate(view, 'ArrowLeft', 1);
    navigate(view, 'End', 2);
    navigate(view, 'Home', 1);
    navigate(view, 'ArrowRight', 0);
    assert.deepEqual(clicks.map(click => click.mock.callCount()), [3, 2, 3]);
});
