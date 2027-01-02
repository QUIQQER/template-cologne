const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const {Script} = require('node:vm');

// Exercise the category and anchor listeners together, without loading QUI or Bricks.
const script = file => new Script(readFileSync(join(__dirname, '../../bin/javascript', file), 'utf8'));
const init = script('init.js');
const motion = script('Motion.js');
const accordionType = 'package/quiqqer/bricks/bin/Controls/Accordion';
const itemSelector = 'details[data-name="item"]';

function categoryContent() {
    const animations = new Map();
    const links = [];
    function element(height) {
        return {
            style: {},
            removed: false,
            remove() { this.removed = true; },
            offsetHeight: height,
            animate() {
                const effect = {cancel: () => animations.delete(this)};
                animations.set(this, effect);
                return effect;
            }
        };
    }

    const wrapper = element(80);
    wrapper.style.maxHeight = '80px';
    wrapper.getBoundingClientRect = () => ({top: 100, bottom: 100 + wrapper.offsetHeight});
    const body = element(600);
    const background = element(50);
    background.getBoundingClientRect = () => {
        const bottom = wrapper.getBoundingClientRect().bottom;
        return {top: bottom - background.offsetHeight, bottom, left: 0, right: 320};
    };
    const container = element();
    const button = element();
    button.style.display = 'none';
    button.addEventListener = (name, listener) => { button[name] = listener; };
    container.querySelector = selector => selector === 'button' ? button : null;
    const elements = {
        '.quiqqer-category-content-inner': wrapper,
        '.quiqqer-category-content-inner-body': body,
        '.quiqqer-category-content-inner-body__bg': background,
        '.quiqqer-category-content-button': container
    };

    return {
        elements, animations, wrapper, button, background, container, links,
        addLink(top, bottom, left = 100) {
            const link = {
                getBoundingClientRect: () => ({top, bottom, left, right: left + 80}),
                getClientRects() { return [this.getBoundingClientRect()]; }
            };
            links.push(link);
            return link;
        },
        showMore: () => button.click({preventDefault() {}, stopPropagation() {}}),
        expanded: () => !wrapper.style.maxHeight && !animations.has(wrapper) && background.removed &&
            (!container.querySelector('button') || container.removed)
    };
}

function fixture({
    delayQui = false,
    parsing = false,
    legacyLoader = false,
    hash = '',
    navigation = 'navigate',
    kind = 'content',
    disclosures = [],
    open = false,
    stayOpen = false,
    imported = true,
    reducedMotion = false,
    category = null,
    initialFocus,
    insideCategory = true,
    legacyHeader = null,
    defaultOffset = 80,
    childOffset = 80,
    windowOffset = defaultOffset === null ? undefined : defaultOffset
} = {}) {
    const location = new URL('https://example.test/faq' + hash);
    const history = [];
    const scrolls = [];
    const frames = [];
    const timers = new Set();
    const motionPreference = {
        matches: !reducedMotion,
        addEventListener(name, listener) { this[name] = listener; }
    };
    const listeners = new Map();
    const window = {
        location,
        history: {
            pushState(state, title, href) {
                history.push(href);
                location.href = href;
            }
        },
        SCROLL_OFFSET: windowOffset,
        scrollY: 40,
        matchMedia: () => motionPreference,
        scroll({top, behavior}) {
            scrolls.push({top, smooth: behavior === 'smooth'});
        },
        addEventListener(name, listener) { listeners.set(name, listener); },
        removeEventListener(name) { listeners.delete(name); },
        requestAnimationFrame: callback => frames.push(callback)
    };

    const accordion = {
        dataset: {qui: accordionType, quiid: imported ? '12' : undefined},
        hasAttribute: name => name === 'data-qui-options-stayopen' && !imported && stayOpen,
        matches: selector => selector.includes('[data-qui]'),
        closest: () => null,
        querySelectorAll(selector) {
            assert.equal(selector, itemSelector + '[open]');
            return [item, sibling, nested].filter(entry => entry.open);
        }
    };
    const sibling = {open: true, closest: () => accordion};
    const nested = {open: true, closest: () => ({dataset: {qui: accordionType}})};
    const item = {
        tagName: 'DETAILS',
        open,
        parentElement: accordion,
        closest(selector) {
            if (selector === itemSelector) return item;
            if (selector.includes('[data-qui]')) return accordion;
            return null;
        }
    };
    const target = kind === 'item' ? item : {
        parentElement: kind === 'content' ? item : null,
        closest: selector => kind === 'content' ? item.closest(selector) : null
    };
    for (const details of disclosures) {
        details.parentElement = target.parentElement;
        target.parentElement = details;
    }

    function checkVisibility() {
        for (const details of disclosures) {
            assert.ok(details.open, 'native details must be open before measurement and focus');
        }
        if (category && insideCategory) {
            assert.ok(category.expanded(), 'category must be fully open before measurement and focus');
        }
    }
    const visible = () => kind === 'plain' || (item.open && (accordion.closest(itemSelector)?.open ?? true));
    const attributes = new Map([['data-qui-offset', '25']]);
    Object.assign(target, {
        getAttribute: name => attributes.get(name) ?? null,
        hasAttribute: name => attributes.has(name),
        setAttribute: (name, value) => attributes.set(name, value),
        addEventListener() {},
        focus(options) {
            checkVisibility();
            assert.equal(options.preventScroll, true);
            if (visible() && attributes.has('tabindex')) document.activeElement = target;
        },
        getBoundingClientRect() {
            checkVisibility();
            // A hidden descendant has no box. An expanded sibling shifts the destination.
            if (!visible()) return {top: 0};
            return {top: sibling.open ? 560 : 460};
        }
    });

    const ids = new Map([['answer', target]]);
    let handleAnchor;
    let topClick;
    const topLink = {
        classList: {toggle() {}},
        setAttribute() {},
        addEventListener(name, listener) {
            if (name === 'click') topClick = listener;
        }
    };
    const menuButton = {
        dataset: {name: 'menu-toggle', categoryLabel: 'Categories'},
        getAttribute: () => 'Menu',
        setAttribute() {},
        addEventListener(name, callback) { this[name] = callback; }
    };
    const menu = {
        querySelector: selector => selector === '[data-name="menu-toggle"]' ? menuButton : null,
        getBoundingClientRect: () => ({height: 80}),
        dispatchEvent() {}
    };
    const document = {
        activeElement: initialFocus,
        baseURI: location.href,
        readyState: parsing ? 'loading' : 'complete',
        body: {classList: {contains: name => !!category && name === 'type-quiqqer-products-types-category'}},
        documentElement: {style: {scrollBehavior: '', setProperty() {}}},
        querySelector(selector) {
            if (selector === '.cologne-header') return legacyHeader;
            if (delayQui && selector === '[data-name="main-menu"]') return menu;
            if (category?.elements[selector]) return category.elements[selector];
            if (selector === 'a.toTop[href="#top"]') return topLink;
            return selector === '#answer' ? document.getElementById('answer') : null;
        },
        getElementById: id => ids.get(id) ?? null,
        addEventListener(name, listener) {
            if (name === 'DOMContentLoaded') this.finishParsing = listener;
            if (name === 'click') handleAnchor = listener;
        }
    };
    if (category) {
        const {button, container, wrapper} = category;
        const wrapperAttributes = new Map();
        button.focus = () => { document.activeElement = button; };
        container.remove = () => {
            container.focusAtRemoval = document.activeElement;
            if (document.activeElement === button) {
                document.activeElement = document.body;
            }
            container.removed = true;
        };
        Object.assign(wrapper, {
            contains: node => node === wrapper || category.links.includes(node) || (insideCategory && node === target),
            getAttribute: name => wrapperAttributes.get(name) ?? null,
            hasAttribute: name => wrapperAttributes.has(name),
            setAttribute: (name, value) => wrapperAttributes.set(name, value),
            removeAttribute: name => wrapperAttributes.delete(name),
            addEventListener(name, listener) { this[name] = listener; },
            removeEventListener(name, listener) {
                if (this[name] === listener) delete this[name];
            },
            focus(options) {
                assert.equal(options.preventScroll, true);
                assert.equal(this.style.maxHeight, '');
                if (this.hasAttribute('tabindex')) document.activeElement = this;
            }
        });
    }
    const control = {
        getAttribute(name) {
            assert.equal(name, 'stayopen');
            return stayOpen;
        }
    };
    let Motion;
    let releaseQui;
    let initializations = 0;
    const context = {
        whenQuiLoaded() {
            if (delayQui) {
                return new Promise(resolve => { releaseQui = resolve; });
            }
            return {then: callback => callback()};
        },
        URL,
        Event,
        MENU_BREAK_POINT: 900,
        SHOW_MENU_AFTER_SCROLL_POS: false,
        document,
        window,
        getComputedStyle(node) {
            const style = {visibility: 'visible', ...node.style};
            // During the fade the inline opacity is already zero, but the overlay is still painted.
            if (node === category?.background && category.animations.has(node)) {
                style.opacity = '0.5';
            }
            return style;
        },
        setTimeout(callback) {
            timers.add(callback);
            return callback;
        },
        clearTimeout: callback => timers.delete(callback),
        performance: {getEntriesByType: () => [{type: navigation}]},
        COLOGNE_DEFAULT_SCROLL_OFFSET: defaultOffset,
        SCROLL_OFFSET: childOffset,
        define(name, deps, factory) { Motion = factory(); },
        require(deps, ready) {
            if (deps[0] === 'Locale') {
                assert.deepEqual([...deps], ['Locale', 'lang/en']);
                releaseQui = ready;
                return;
            }
            if (deps[0] === 'utils/Controls') {
                ready({});
                return;
            }
            const QUI = {
                getWindowSize: () => ({x: 1200}),
                getScroll: () => ({y: 0}),
                addEvent() {},
                setAttribute() { initializations++; },
                Controls: {getById: id => id === '12' ? control : false}
            };
            ready(QUI, {iOSversion: () => false}, Motion);
        }
    };
    const loader = context.require;
    if (legacyLoader) {
        delete context.require;
        delete context.whenQuiLoaded;
        window.QUIQQER_LOCALE = ['lang/en'];
    }
    if (defaultOffset === null) {
        delete context.COLOGNE_DEFAULT_SCROLL_OFFSET;
        if (windowOffset === undefined) {
            delete window.SCROLL_OFFSET;
        }
    }
    motion.runInNewContext(context);
    init.runInNewContext(context);

    function click(href = '#answer', attrs = {}, slideout) {
        const isToTop = href === '#top' && !attrs['data-qui-target'];
        const link = isToTop ? topLink : {classList: {}};
        link.classList.contains = name => name === 'scrollToLink' && !!attrs['data-qui-target'];
        Object.assign(link, {
            href,
            closest: () => link,
            matches: selector => selector === 'a[href]',
            hasAttribute: name => Object.hasOwn(attrs, name),
            getAttribute: name => attrs[name] ?? null
        });
        const event = {
            target: link,
            button: 0,
            currentTarget: document,
            defaultPrevented: false,
            preventDefault() { this.defaultPrevented = true; },
            stopPropagation() {}
        };
        // The child footer's own listener runs before the delegated document listener.
        if (link === topLink) {
            assert.equal(typeof topClick, 'function');
            event.currentTarget = link;
            topClick.call(link, event);
            event.currentTarget = document;
        }
        if (!event.defaultPrevented) handleAnchor(event, slideout);
        return event.defaultPrevented;
    }

    function runPending() {
        for (const callback of [...timers]) {
            timers.delete(callback);
            callback();
        }
        for (const frame of frames.splice(0)) {
            frame();
        }
    }

    return {
        click, frames, document, item, sibling, nested, target, accordion, attributes, ids, history, location,
        scrolls, runPending, listeners, menuButton,
        releaseQui: () => releaseQui(),
        installLoader: () => { context.require = loader; },
        includeAgain: () => init.runInNewContext(context),
        get initializations() { return initializations; },
        tab(shiftKey = false) {
            // Model the browser's focus order and the bubbling focusin event.
            const order = [...category.links];
            if (!category.container.removed && category.button.style.display !== 'none') {
                order.push(category.button);
            }
            const index = order.indexOf(document.activeElement);
            const next = order[index + (shiftKey ? -1 : 1)];
            assert.ok(next, 'expected a tab stop');
            document.activeElement = next;
            if (category.wrapper.contains(next)) {
                category.wrapper.focusin?.({target: next});
            }
        },
        reduceMotion() {
            motionPreference.matches = false;
            motionPreference.change();
        }
    };
}

for (const kind of ['content', 'plain']) {
    for (const hash of ['', '#answer']) {
        for (const open of [false, true]) {
            test(`${kind}, ${hash ? 'repeated' : 'new'} fragment, open=${open}`, () => {
                const f = fixture({kind, hash, open});
                assert.equal(f.click(), true);
                f.frames.shift()?.();
                assert.equal(f.document.activeElement, f.target);
                assert.equal(f.item.open, kind === 'content' || open);
                const keepSibling = kind === 'plain' || open;
                assert.equal(f.sibling.open, keepSibling);
                assert.equal(f.nested.open, true);
                assert.equal(f.history.length, hash ? 0 : 1);
                assert.deepEqual(f.scrolls, [{top: keepSibling ? 575 : 475, smooth: true}]);
            });
        }
    }
}

function assertCategoryJump(f, category, expected) {
    f.runPending();
    assert.equal(category.expanded(), true);
    assert.equal(category.animations.size, 0);
    assert.equal(f.document.activeElement, f.target);
    assert.deepEqual(f.scrolls, [expected]);
}

test('direct fragment reveals the category before the delayed button appears', () => {
    const category = categoryContent();
    const f = fixture({category, kind: 'plain', hash: '#answer'});
    assert.equal(category.expanded(), false);
    f.frames.shift()();
    assertCategoryJump(f, category, {top: 575, smooth: false});
    assert.equal(category.button.style.display, 'none');
    assert.deepEqual(f.history, []);
});

test('a nested accordion opens inside the collapsed category before the jump', () => {
    const category = categoryContent();
    const f = fixture({category});
    const outer = fixture();
    f.accordion.closest = selector => outer.item.closest(selector);
    assert.equal(f.click(), true);
    assertCategoryJump(f, category, {top: 475, smooth: true});
    assert.equal(f.item.open, true);
    assert.equal(outer.item.open, true);
});

test('a child category action survives initialization and a jump into the collapsed content', () => {
    const category = categoryContent();
    category.container.querySelector = () => null;
    const f = fixture({category});
    assert.equal(category.wrapper.style.maxHeight, '80px');
    assert.equal(category.container.removed, false);

    assert.equal(f.click(), true);
    assertCategoryJump(f, category, {top: 475, smooth: true});
    assert.equal(category.container.removed, false);
});

test('a link outside the collapsed category leaves show more available', () => {
    const category = categoryContent();
    const f = fixture({category, insideCategory: false});
    assert.equal(f.click(), true);
    f.runPending();
    assert.equal(category.wrapper.style.maxHeight, '80px');
    assert.equal(category.button.style.display, '');
    assert.equal(f.document.activeElement, f.target);
    assert.deepEqual(f.scrolls, [{top: 475, smooth: true}]);

    category.showMore();
    category.animations.get(category.wrapper).onfinish();
    for (const effect of category.animations.values()) effect.onfinish();
    assert.equal(category.expanded(), true);
    assert.equal(f.document.activeElement, f.target);
    assert.equal(f.scrolls.length, 1);
});

test('entry anchor reopens after manual closure with link offset zero and one history entry', () => {
    const f = fixture({kind: 'item', stayOpen: true});
    for (let i = 0; i < 2; i++) {
        f.item.open = false;
        f.document.activeElement = null;
        f.click('#answer', {'data-qui-offset': '0'});
        assert.equal(f.item.open, true);
        assert.equal(f.sibling.open, true);
        assert.equal(f.document.activeElement, f.item);
        assert.equal(f.scrolls[i].top, 600);
    }
    assert.deepEqual(f.history, ['https://example.test/faq#answer']);
});

test('with reduced motion the same Motion path receives one scroll after reveal', () => {
    const f = fixture({reducedMotion: true});
    f.click();
    assert.equal(f.document.activeElement, f.target);
    assert.deepEqual(f.scrolls, [{top: 475, smooth: false}]);
});

test('nested Bricks entries open through to the outer accordion', () => {
    const f = fixture();
    const outer = fixture();
    f.accordion.closest = selector => outer.item.closest(selector);
    f.click();
    assert.equal(outer.item.open, true);
    assert.equal(f.item.open, true);
    assert.equal(f.document.activeElement, f.target);
});

test('child templates can include the script twice without repeating the initial jump', () => {
    const f = fixture({hash: '#answer'});
    f.includeAgain();
    f.runPending();
    assert.equal(f.initializations, 1);
    assert.equal(f.scrolls.length, 1);
});

test('older headers wait for DOM and locale modules while input cancels the jump', () => {
    const f = fixture({hash: '#answer', parsing: true, legacyLoader: true});
    f.listeners.get('wheel')();
    f.document.readyState = 'interactive';
    f.document.finishParsing();
    assert.equal(f.initializations, 0);
    f.installLoader();
    f.document.readyState = 'complete';
    f.listeners.get('load')();
    assert.equal(f.initializations, 0);
    f.releaseQui();
    f.runPending();
    assert.equal(f.initializations, 1);
    assert.deepEqual(f.scrolls, []);
});

test('delayed QUI readiness initializes once and opens the linked accordion once', async () => {
    const f = fixture({hash: '#answer', delayQui: true});
    assert.equal(f.initializations, 0);
    assert.equal(f.menuButton.click, undefined);
    assert.equal(f.item.open, false);
    assert.equal(f.frames.length, 0);
    f.releaseQui();
    await Promise.resolve();
    assert.equal(f.initializations, 1);
    assert.equal(typeof f.menuButton.click, 'function');
    f.runPending();
    assert.equal(f.item.open, true);
    assert.equal(f.scrolls.length, 1);
    assert.equal(f.listeners.has('wheel'), false);
});

test('input before QUI readiness cancels the initial jump but allows later clicks', async () => {
    const f = fixture({hash: '#answer', delayQui: true});
    f.listeners.get('wheel')();
    f.releaseQui();
    await Promise.resolve();
    f.runPending();
    assert.equal(f.initializations, 1);
    assert.equal(f.item.open, false);
    assert.deepEqual(f.scrolls, []);
    f.click();
    assert.equal(f.item.open, true);
    assert.equal(f.scrolls.length, 1);
});

test('direct entry before control import uses markup options and requests instant scrolling', () => {
    const f = fixture({hash: '#answer', imported: false, stayOpen: true});
    f.frames.shift()();
    assert.equal(f.sibling.open, true);
    assert.equal(f.document.activeElement, f.target);
    assert.deepEqual(f.scrolls, [{top: 575, smooth: false}]);
    assert.deepEqual(f.history, []);
});

for (const navigation of ['back_forward', 'reload']) {
    test(navigation + ' leaves restoration to the browser and Bricks', () => {
        const f = fixture({hash: '#answer', navigation});
        f.frames.shift()();
        assert.equal(f.item.open, false);
        assert.equal(f.document.activeElement, undefined);
        assert.deepEqual(f.scrolls, []);
        assert.deepEqual(f.history, []);
    });
}

test('go_ fallback and legacy selector use the resolved target and respect child offsets', () => {
    const f = fixture({childOffset: 0});
    f.attributes.delete('data-qui-offset');
    f.click('#go_answer');
    assert.equal(f.document.activeElement, f.target);
    assert.equal(f.scrolls[0].top, 500);

    const legacy = fixture({childOffset: 0, windowOffset: 45});
    legacy.attributes.delete('data-qui-offset');
    legacy.click('#top', {'data-qui-target': '#answer'});
    assert.equal(legacy.document.activeElement, legacy.target);
    assert.equal(legacy.scrolls[0].top, 455);
    assert.deepEqual(legacy.history, []);
});

test('the child footer toTop link scrolls to zero without opening an accordion', () => {
    const f = fixture();
    assert.equal(f.click('#top'), true);
    assert.deepEqual(f.scrolls, [{top: 0, smooth: true}]);
    assert.equal(f.item.open, false);
    assert.deepEqual(f.history, []);
});

test('anchor offsets follow the current menu height and respect child and window overrides', () => {
    let height = 100;
    const legacyHeader = {
        querySelector: () => null,
        classList: {add() {}, remove() {}},
        style: {},
        getBoundingClientRect: () => ({height})
    };
    const options = {legacyHeader, defaultOffset: null, childOffset: null, windowOffset: null};
    const f = fixture(options);
    f.attributes.delete('data-qui-offset');
    f.click();
    height = 60;
    f.click();
    height = 0;
    f.click();
    assert.deepEqual(f.scrolls.map(scroll => scroll.top), [380, 420, 500]);

    const withoutMenu = fixture({...options, legacyHeader: null});
    withoutMenu.attributes.delete('data-qui-offset');
    withoutMenu.click();
    assert.equal(withoutMenu.scrolls[0].top, 500);

    height = 60;
    for (const [childOffset, windowOffset, expected] of [
        [0, undefined, 500],
        [35, undefined, 465],
        [0, null, 500],
        [35, null, 465],
        [35, 0, 500],
        [35, 10, 490],
        [null, 0, 500]
    ]) {
        const child = fixture({...options, childOffset, windowOffset});
        child.attributes.delete('data-qui-offset');
        child.click();
        assert.equal(child.scrolls[0].top, expected);
    }
});

test('a child header without data-name supplies the offset when none is configured', () => {
    const legacyHeader = {
        querySelector: () => null,
        classList: {add() {}, remove() {}},
        style: {},
        getBoundingClientRect: () => ({height: 65})
    };
    const f = fixture({legacyHeader, childOffset: null, windowOffset: null});
    f.attributes.delete('data-qui-offset');
    assert.equal(f.click(), true);
    assert.equal(f.document.activeElement, f.target);
    assert.deepEqual(f.scrolls, [{top: 415, smooth: true}]);
});

test('exact go_ ID wins and unrelated controls are untouched', () => {
    const f = fixture({kind: 'plain'});
    f.ids.set('go_answer', f.target);
    f.ids.set('answer', f.item);
    f.click('#go_answer');
    assert.equal(f.document.activeElement, f.target);
    assert.equal(f.item.open, false);

    const other = fixture({kind: 'item'});
    other.accordion.dataset.qui = 'other/Control';
    other.click();
    assert.equal(other.item.open, false);
    assert.equal(other.sibling.open, true);
});
test('only the second README link triggers template scrolling to the same anchor', () => {
    const f = fixture();
    const readme = readFileSync(join(__dirname, '../../README.md'), 'utf8');
    const links = [...readme.matchAll(/<a href="#contact"[^>]*>/g)];
    assert.equal(links.length, 2);
    f.ids.set('contact', f.target);
    const click = ([link]) => {
        const disable = link.match(/data-qui-disableTemplateScroll="([^"]+)"/);
        return f.click('#contact', disable ? {'data-qui-disableTemplateScroll': disable[1]} : {});
    };
    assert.equal(click(links[0]), false);
    assert.deepEqual(f.scrolls, []);
    assert.equal(click(links[1]), true);
    assert.equal(f.scrolls.length, 1);
});

test('New-tab links retain native activation and focus even with a matching fragment', () => {
    const focus = {target: '_blank'};
    const f = fixture({initialFocus: focus});
    for (const href of ['https://other.test/faq#answer', '#answer']) {
        assert.equal(f.click(href, {target: '_blank'}), false);
        assert.equal(f.document.activeElement, focus);
    }
    assert.deepEqual(f.history, []);
    assert.deepEqual(f.scrolls, []);
    assert.equal(f.click('#answer'), true);
    assert.equal(f.document.activeElement, f.target);
});

test('opt-out, malformed fragment and external URL keep native navigation', () => {
    const f = fixture();
    assert.equal(f.click('#answer', {'data-qui-disableTemplateScroll': '1'}), false);
    assert.equal(f.click('#%ZZ'), false);
    assert.equal(f.click('https://other.test/faq#answer'), false);
    assert.equal(f.item.open, false);
    assert.deepEqual(f.history, []);
    assert.deepEqual(f.scrolls, []);
});

function nativeDetails() {
    return {
        tagName: 'DETAILS',
        open: false,
        closest(selector) {
            return this.parentElement?.closest(selector) ?? null;
        }
    };
}

test('direct fragment reveals nested native details before measuring and focusing the destination', () => {
    const outer = nativeDetails();
    const inner = nativeDetails();
    const f = fixture({kind: 'plain', hash: '#answer', disclosures: [outer, inner]});
    f.runPending();
    assert.equal(f.document.activeElement, f.target);
    assert.deepEqual(f.scrolls, [{top: 575, smooth: false}]);
    assert.deepEqual(f.history, []);
});

test('editorial details inside a Bricks entry open with the category and respect stayopen', () => {
    const category = categoryContent();
    const details = nativeDetails();
    const f = fixture({category, stayOpen: true, disclosures: [details]});
    details.parentElement = {
        parentElement: f.item,
        matches: selector => selector.includes('.default-content'),
        closest(selector) {
            return this.matches(selector) ? this : f.item.closest(selector);
        }
    };

    assert.equal(f.click(), true);
    assertCategoryJump(f, category, {top: 575, smooth: true});
    assert.equal(f.item.open, true);
    assert.equal(f.sibling.open, true);
});

test('each click reopens native details with zero link offset and a single scroll', () => {
    const details = nativeDetails();
    const f = fixture({kind: 'plain', disclosures: [details]});
    for (let i = 1; i <= 2; i++) {
        details.open = false;
        f.document.activeElement = null;
        assert.equal(f.click('#answer', {'data-qui-offset': '0'}), true);
        f.runPending();
        assert.equal(f.document.activeElement, f.target);
        assert.equal(f.scrolls.length, i);
        assert.deepEqual(f.scrolls.at(-1), {top: 600, smooth: true});
    }
    assert.deepEqual(f.history, ['https://example.test/faq#answer']);
});

test('opting out leaves native details, focus and scrolling to the browser', () => {
    const details = nativeDetails();
    const f = fixture({kind: 'plain', disclosures: [details]});
    assert.equal(f.click('#answer', {'data-qui-disableTemplateScroll': '1'}), false);
    f.runPending();
    assert.equal(details.open, false);
    assert.equal(f.document.activeElement, undefined);
    assert.deepEqual(f.scrolls, []);
    assert.deepEqual(f.history, []);
});

test('a fragment inside another control leaves its details closed', () => {
    const f = fixture();
    f.accordion.dataset.qui = 'other/Control';
    f.click();
    assert.equal(f.item.open, false);
    assert.equal(f.sibling.open, true);
});

for (const boundary of ['[data-brickid]', '.quiqqer-brick-footer']) {
    test(`a fragment leaves internal details in ${boundary} closed`, () => {
        const f = fixture({kind: 'plain'});
        const details = nativeDetails();
        f.target.parentElement = details;
        details.parentElement = {
            matches: selector => selector.includes(boundary),
            closest(selector) {
                return this.matches(selector) ? this : null;
            }
        };
        assert.equal(f.click(), true);
        assert.equal(details.open, false);
    });
}
