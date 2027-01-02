const assert = require('node:assert/strict');
const {getEventListeners} = require('node:events');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const {Script} = require('node:vm');

// Isolate Cologne's anchor listeners, including cancellation during the initial page load.
const source = readFileSync(join(__dirname, '../../bin/javascript/init.js'), 'utf8');
const startup = source.slice(source.indexOf('const initialHash'), source.indexOf('    function startupFailed('));
const anchors = source.match(/^        function (?:focusTarget|initScrollToAnchor)\(.*?^        }/gms);
assert.equal(anchors.length, 2);
const script = new Script(`'use strict';\n${startup}\n${anchors.join('\n')}\ninitScrollToAnchor(null)`);

function fixture(hash = '') {
    const window = new EventTarget();
    window.location = new URL('https://example.test/faq' + hash);
    window.scrollY = 30;
    const history = [];
    window.history = {
        pushState(state, title, href) {
            window.location.href = href;
            history.push(window.location.hash);
        }
    };
    const frames = [];
    window.requestAnimationFrame = callback => frames.push(callback);
    const scrolls = [];
    const observers = new Set();
    class MutationObserver {
        constructor(callback) { this.notify = callback; }
        observe(node, options) {
            assert.equal(node, item);
            assert.equal(options.attributes, true);
            observers.add(this);
        }
        disconnect() { observers.delete(this); }
    }

    const accordion = {
        dataset: {qui: 'package/quiqqer/bricks/bin/Controls/Accordion'},
        closest: () => null,
        hasAttribute: () => false,
        querySelectorAll: () => []
    };
    const classes = new Set();
    const item = {
        open: false,
        parentElement: accordion,
        classList: {contains: name => classes.has(name)},
        closest: selector => selector === '[data-qui]' ? accordion : null
    };
    const target = {
        isConnected: true,
        closest: selector => selector === 'details[data-name="item"]' ? item : null,
        getAttribute: name => name === 'data-qui-offset' ? '15' : null,
        getBoundingClientRect: () => ({top: item.open ? 400 : 0}),
        focus({preventScroll}) {
            assert.equal(preventScroll, true);
            if (item.open) document.activeElement = target;
        }
    };
    const document = {
        readyState: 'complete',
        baseURI: window.location.href,
        documentElement: {style: {setProperty() {}}},
        querySelector: () => null,
        getElementById: id => id === 'größe' ? target : null,
        addEventListener() {}
    };
    const navigate = script.runInNewContext({
        URL,
        window,
        document,
        MutationObserver,
        performance: {getEntriesByType: () => []},
        Motion: {scroll: (view, top, smooth) => scrolls.push([top, smooth])}
    });

    function click() {
        const link = {
            href: '#gr%C3%B6%C3%9Fe',
            closest: () => link,
            matches: () => true,
            classList: {contains: () => false},
            hasAttribute: () => false,
            getAttribute: name => name === 'data-qui-offset' ? '0' : null
        };
        assert.equal(navigate({target: link, button: 0, preventDefault() {}}), true);
    }

    // Bricks leaves open set until its collapse callback has finished.
    function startClose() {
        item.open = true;
        classes.add('quiqqer-accordion-item--closing');
        document.activeElement = null;
    }

    function finishClose() {
        item.open = false;
        classes.clear();
        for (const observer of [...observers]) {
            observer.notify();
        }
    }

    return {window, frames, document, item, target, history, scrolls, observers, click, startClose, finishClose};
}

for (const repeat of [false, true]) {
    test(`click during collapse, ${repeat ? 'repeated' : 'new'} fragment`, () => {
        const f = fixture();
        if (repeat) {
            f.click();
        }
        f.startClose();
        f.click();
        assert.equal(f.observers.size, 1);
        // A class change unrelated to the collapse must not release the pending scroll.
        for (const observer of [...f.observers]) {
            observer.notify();
        }
        assert.equal(f.scrolls.length, repeat ? 1 : 0);
        assert.equal(f.document.activeElement, null);
        f.finishClose();
        assert.equal(f.item.open, true);
        assert.equal(f.document.activeElement, f.target);
        assert.deepEqual(f.history, ['#gr%C3%B6%C3%9Fe']);
        assert.deepEqual(f.scrolls, repeat ? [[430, true], [430, true]] : [[430, true]]);
        assert.equal(f.observers.size, 0);
        assert.equal(getEventListeners(f.window, 'popstate').length, 0);
    });
}

test('a removed destination cannot reclaim focus after collapse', () => {
    const f = fixture();
    f.startClose();
    f.click();
    f.target.isConnected = false;
    f.finishClose();
    assert.equal(f.observers.size, 0);
    assert.equal(f.document.activeElement, null);
    assert.deepEqual(f.scrolls, []);
});

for (const event of ['popstate', 'hashchange', 'wheel', 'pointerdown', 'keydown', 'click']) {
    test(`${event} cancels pending reveal after direct navigation`, () => {
        const f = fixture('#gr%C3%B6%C3%9Fe');
        f.frames.shift()();
        assert.deepEqual(f.scrolls, [[415, false]]);
        assert.equal(f.document.activeElement, f.target);
        f.startClose();
        f.click();
        assert.equal(f.observers.size, 1);
        for (const cancel of getEventListeners(f.window, event)) {
            cancel();
        }
        assert.equal(f.observers.size, 0);
        f.finishClose();
        assert.equal(f.item.open, false);
        assert.equal(f.document.activeElement, null);
        assert.deepEqual(f.scrolls, [[415, false]]);
        assert.deepEqual(f.history, []);
    });
}
