const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../../bin/javascript/init.js'), 'utf8');
const menuWindow = {
    addEventListener() {},
    requestAnimationFrame: callback => callback()
};
const classList = {add() {}, remove() {}};
const start = source.indexOf('function initMobileMenu()');
const end = source.indexOf('function initExpandCategoryContent()', start);

test('sticky navigation works without a search trigger', () => {
    const menuStart = source.indexOf('function initMenu(Menu, TopBar)');
    const menuEnd = source.indexOf('function isOrderPage()', menuStart);
    let scroll;
    let position = 100;
    const classes = new Set();
    const menu = {
        querySelector: () => null,
        classList: {add: name => classes.add(name), remove: name => classes.delete(name)},
        style: {},
        getBoundingClientRect: () => ({height: 60})
    };
    const form = {querySelector: () => ({})};
    const topBar = {
        offsetHeight: 50,
        querySelector: selector => selector.includes('suggestForm') ? form : null
    };
    const context = {
        window: menuWindow,
        document: {readyState: 'complete', querySelector: () => null, body: menu},
        QUI: {
            getScroll: () => ({y: position}),
            addEvent: (name, handler) => { scroll = handler; }
        },
        SHOW_MENU_AFTER_SCROLL_POS: 0,
        SHOW_MENU_SMOOTH: false,
        SET_MENU_POS_BACK_ON_INIT: false,
        Motion: {cancel() {}},
        closeAccountMenu() {},
        setTimeout: callback => callback()
    };
    vm.runInNewContext(source.slice(menuStart, menuEnd), context);
    context.initMenu(menu, topBar);
    assert.ok(classes.has('cologne-header-fixed'));
    position = 0;
    scroll();
    assert.equal(classes.size, 0);
    position = 100;
    scroll();
    assert.ok(classes.has('cologne-header-fixed'));
});

test('restored scroll positions bypass animation and respect both reset modes', () => {
    const menuStart = source.indexOf('function initMenu(Menu, TopBar)');
    const menuEnd = source.indexOf('function isOrderPage()', menuStart);
    for (const resetAtWrapper of [true, false]) {
        for (const [threshold, fromTop, boundary] of [[0, true, 0], [120, false, 120], [0, false, 90]]) {
            let position = boundary + 1;
            const wrapper = {offsetTop: boundary === 90 ? 90 : 20};
            let scroll;
            let pageshow;
            let resize;
            let frame;
            let animations = 0;
            const classes = new Set();
            const body = new Set();
            const menu = {
                classList: {add: name => classes.add(name), remove: name => classes.delete(name)},
                style: {},
                querySelector: () => null,
                getBoundingClientRect: () => ({height: 60})
            };
            const context = {
                document: {
                    readyState: 'loading',
                    body: {classList: {add: name => body.add(name), remove: name => body.delete(name)}},
                    querySelector: () => wrapper
                },
                window: {
                    addEventListener: (name, handler) => {
                        if (name === 'pageshow') pageshow = handler;
                        if (name === 'resize') resize = handler;
                    },
                    requestAnimationFrame: handler => { frame = handler; }
                },
                QUI: {
                    getScroll: () => ({y: position}),
                    addEvent: (name, handler) => { scroll = handler; }
                },
                SHOW_MENU_AFTER_SCROLL_POS: String(threshold),
                COLOGNE_NAV_FROM_TOP: fromTop,
                SHOW_MENU_SMOOTH: threshold > 0,
                SET_MENU_POS_BACK_ON_INIT: resetAtWrapper,
                Motion: {cancel() {}, allowed: () => true, animate() { animations++; }},
                closeAccountMenu() {}
            };
            vm.runInNewContext(source.slice(menuStart, menuEnd), context);
            context.initMenu(menu, {offsetHeight: 50, querySelector: () => null});
            const check = fixed => {
                assert.equal(classes.has('cologne-header-fixed'), fixed);
                assert.equal(body.has('header-fixed'), fixed);
            };
            check(true);
            if (boundary === 90) {
                wrapper.offsetTop = 140;
                resize();
                check(false);
                wrapper.offsetTop = 90;
                resize();
                check(true);
            }
            pageshow();
            frame();
            assert.equal(classes.has('cologne-header-restoring'), false);
            position = boundary;
            scroll();
            check(resetAtWrapper && threshold > 0);
            position = 0;
            scroll();
            check(false);
            pageshow({persisted: true});
            position = boundary + 1;
            frame();
            check(true);
            assert.equal(animations, 0);
            position = 0;
            scroll();
            position = boundary + 1;
            scroll();
            check(true);
            assert.equal(animations, threshold > 0 ? 1 : 0);
        }
    }
});

test('search modes preserve focus, Escape and the mobile product search action', () => {
    const menuStart = source.indexOf('function initMenu(Menu, TopBar)');
    const menuEnd = source.indexOf('function isOrderPage()', menuStart);
    for (const mode of ['input', 'inputAndIcon', 'hide']) {
        let width = 768;
        const mobile = {
            get matches() { return width < 768; },
            addEventListener(name, handler) { this[name] = handler; }
        };
        let position = 0;
        let scroll;
        let clicks = 0;
        const document = {readyState: 'complete', querySelector: () => null};
        const focus = function() {
            document.activeElement = this;
        };
        const input = {focus};
        const action = {focus, click: () => clicks++};
        const trigger = {
            hidden: true,
            focus,
            removeAttribute(name) { delete this[name]; },
            setAttribute(name, value) { this[name] = value; },
            addEventListener(name, handler) { this[name] = handler; }
        };
        const form = {
            querySelector: selector => selector.includes('suggestInput') ? input : action,
            contains: node => node === input || node === action
        };
        const search = {
            hidden: false,
            dataset: {searchMode: mode},
            querySelector: () => form,
            addEventListener(name, handler) { this[name] = handler; }
        };
        const menu = {
            querySelector: () => trigger,
            classList,
            style: {},
            getBoundingClientRect: () => ({height: 60})
        };
        document.body = menu;
        const context = {
            document,
            window: {...menuWindow, matchMedia: () => mobile},
            QUI: {
                getWindowSize: () => ({x: width}),
                getScroll: () => ({y: position}),
                addEvent: (name, handler) => { scroll = handler; }
            },
            SHOW_MENU_AFTER_SCROLL_POS: 0,
            SHOW_MENU_SMOOTH: false,
            SET_MENU_POS_BACK_ON_INIT: false,
            Motion: {cancel() {}, scroll() { position = 0; }},
            closeAccountMenu() {},
            setTimeout: callback => callback()
        };
        vm.runInNewContext(source.slice(menuStart, menuEnd), context);
        context.initMenu(menu, {
            offsetHeight: 50,
            querySelector: () => mode === 'hide' ? null : search
        });
        assert.equal(trigger.hidden, mode !== 'inputAndIcon');
        if (mode === 'inputAndIcon') {
            assert.equal(search.hidden, true);
            trigger.click();
            assert.equal(search.hidden, false);
            assert.equal(document.activeElement, input);
            assert.equal(trigger['aria-expanded'], 'true');
            search.keydown({key: 'Escape'});
            assert.equal(document.activeElement, trigger);
            assert.equal(search.hidden, true);
            assert.equal(trigger['aria-expanded'], 'false');
        }
        position = 100;
        scroll();
        assert.equal(trigger.hidden, mode === 'hide');
        if (mode !== 'hide') {
            if (mode === 'inputAndIcon') {
                position = 0;
                scroll();
                assert.equal(search.hidden, true, 'scrolling back must not reopen the search');
                assert.equal(document.activeElement, trigger);
                width = 767;
                mobile.change();
                assert.equal(search.hidden, false);
                assert.equal(trigger.hidden, true, 'only the native mobile button is visible');
                assert.equal(document.activeElement, action);
                assert.equal(trigger['aria-expanded'], undefined);
                width = 768;
                mobile.change();
                assert.equal(document.activeElement, trigger);
                assert.equal(search.hidden, true);
                position = 100;
                scroll();
            }
            width = 767;
            mobile.change?.();
            trigger.click();
            assert.equal(clicks, 1);
        }
    }
});

function setup(variant, withCategories = true, legacy = false, extra = {}) {
    const attributes = new Map(legacy ? [] : [['aria-label', 'Menu']]);
    const button = {
        tagName: legacy ? 'SPAN' : 'BUTTON',
        focus() {},
        parentElement: {title: withCategories ? 'Categories' : ''},
        dataset: legacy ? {} : {name: 'menu-toggle', categoryLabel: withCategories ? 'Categories' : undefined},
        getAttribute: name => attributes.get(name),
        setAttribute: (name, value) => attributes.set(name, value),
        addEventListener(name, listener, capture) {
            assert.equal(this[name], undefined);
            if (name === 'click' && legacy) {
                assert.equal(capture, true);
                this.click = () => listener({stopImmediatePropagation() {}});
                return;
            }
            this[name] = listener;
        }
    };
    const media = {
        matches: false,
        addEventListener(name, listener) {
            assert.equal(name, 'change');
            this.change = listener;
        },
        resize(width) {
            this.matches = width <= 900;
            this.change();
        }
    };
    const calls = [];
    function menu(name) {
        const events = {};
        const Slideout = {
            isOpen() {
                return !!this.open;
            },
            on(event, listener) {
                assert.equal(events[event], undefined);
                events[event] = listener;
            },
            close() {
                this.open = false;
                events.close?.();
            }
        };
        return {
            Slideout,
            toggle() {
                calls.push(name);
                if (Slideout.open) {
                    Slideout.close();
                } else {
                    Slideout.open = true;
                    events.open?.();
                }
            }
        };
    }

    const navigation = menu('navigation');
    const categories = menu('categories');
    const opener = legacy ? '.shop-category-menu-button' : '[data-name="menu-toggle"]';
    const nodes = {
        '[data-name="main-menu"]': {
            querySelector: selector => selector === opener ? button : extra[selector],
            contains: item => item.parentElement === extra.parent
        },
        ['[data-qui="package/quiqqer/menu/bin/' + variant + '"]']: variant === 'SlideOutLazy' ? {
            async toggle() {
                navigation.onLoad?.();
                await Promise.resolve();
                navigation.toggle();
                return navigation;
            }
        } : navigation,
        '[data-qui="package/quiqqer/template-cologne/bin/javascript/controls/Menu/Categories"]':
            withCategories ? categories : null
    };
    vm.runInNewContext(source.slice(start, end) + 'initMobileMenu();', {
        MENU_BREAK_POINT: '900',
        document: {querySelector: selector => nodes[selector] || extra[selector], activeElement: extra.focus},
        window: {
            matchMedia(query) {
                assert.equal(query, '(max-width: 900px)');
                return media;
            }
        },
        require: (names, callback) => callback({getControlByElement: async node => node}, {get: () => 'Menu'}),
        console
    });
    return {button, media, calls, navigation, attributes};
}

test('Current and legacy mobile-only wrappers use the configured breakpoint', () => {
    const template = readFileSync(join(__dirname, '../../template/menu/menuPrefix.html'), 'utf8');
    const settings = readFileSync(join(__dirname, '../../src/QUI/TemplateCologne/settings.css.php'), 'utf8');
    assert.match(template, /\{if !\$showCategoryMenu\}hide-on-desktop/);
    const [desktop, mobile] = settings.split('@media screen and (max-width: <?php echo $menuBreakPoint; ?>px)');
    assert.match(desktop, /\.shop-category-menu-button-wrapper\.hide-on-desktop\s*\{\s*display: none/);
    assert.match(mobile, /\.shop-category-menu-button-wrapper\.hide-on-desktop\s*\{\s*display: block/);
});

test('The opener is a named native button with visible keyboard focus', () => {
    const template = readFileSync(join(__dirname, '../../template/menu/menuPrefix.html'), 'utf8');
    const css = readFileSync(join(__dirname, '../../bin/css/style.css'), 'utf8');
    assert.match(template, /<button type="button"[^>]*data-name="menu-toggle"[^>]*aria-label=/);
    assert.match(template, /aria-hidden="true"/);
    assert.match(css, /\.shop-category-menu-button:focus-visible\s*\{[^}]*outline:/);
});

for (const variant of ['SlideOut', 'SlideoutAdvanced', 'SlideOutLazy']) {
    test(variant + ' switches targets at the child breakpoint without duplicate toggles', async () => {
        const {button, media, calls, navigation, attributes} = setup(variant);
        assert.equal(attributes.get('aria-label'), 'Categories');
        await button.click();
        media.resize(900);
        assert.equal(attributes.get('aria-label'), 'Menu');
        await button.click();
        assert.equal(attributes.get('aria-expanded'), 'true');
        await button.click();
        assert.equal(navigation.Slideout.open, false);
        assert.equal(attributes.get('aria-expanded'), 'false');
        await button.click();
        media.resize(901);
        assert.equal(navigation.Slideout.open, false);
        await button.click();
        assert.deepEqual(calls, ['categories', 'navigation', 'navigation', 'navigation', 'categories']);
    });
}

test('A legacy child span routes Enter and Space to the mobile control', async () => {
    const {button, media, calls, attributes} = setup('SlideOut', true, true);
    media.resize(900);
    assert.equal(button.tabIndex, 0);
    assert.equal(attributes.get('aria-label'), 'Menu');
    for (const key of ['Enter', ' ']) {
        let prevented = false;
        button.keydown({key, preventDefault() { prevented = true; }});
        assert.equal(prevented, true);
        await new Promise(resolve => setImmediate(resolve));
    }
    assert.deepEqual(calls, ['navigation', 'navigation']);
});

test('A lazy menu finishing after the breakpoint change closes immediately', async () => {
    const {button, media, navigation, attributes} = setup('SlideOutLazy');
    media.resize(900);
    navigation.onLoad = () => media.resize(901);
    await button.click();
    assert.equal(navigation.Slideout.open, false);
    assert.equal(attributes.get('aria-expanded'), 'false');
});

test('A pending activation cannot open the previous menu after resizing', async () => {
    const {button, media, calls} = setup('SlideOut', false);
    assert.equal(button.disabled, true);
    media.resize(900);
    const activation = button.click();
    media.resize(901);
    await activation;
    assert.deepEqual(calls, []);
    media.resize(900);
    await button.click();
    assert.deepEqual(calls, ['navigation']);
});

test('Mobile social links appear once after the menu opens and skip empty links', async () => {
    for (const variant of ['SlideOut', 'SlideoutAdvanced', 'SlideOutLazy']) {
        for (const width of [375, 767]) {
            for (const urls of [null, [], ['#'], ['#', '/social', '/community']]) {
                const bars = [];
                const slot = {
                    querySelector: () => bars[0],
                    append: bar => bars.push(bar)
                };
                const template = {
                    parentElement: {
                        dataset: {name: urls ? 'topbar-social-override' : undefined},
                        querySelectorAll: selector => (selector === '[data-name="configured-social-link"]'
                            ? urls : ['/legacy']).map(url => ({
                            getAttribute: () => url,
                            querySelector: () => null,
                            cloneNode: () => url
                        }))
                    },
                    content: {
                        cloneNode() {
                            const links = [];
                            return {
                                links,
                                querySelector: () => ({
                                    append: link => links.push(link),
                                    get childElementCount() { return links.length; }
                                })
                            };
                        }
                    }
                };
                const {button, media, navigation} = setup(variant, true, false, {
                    '[data-name="mobile-social-template"]': template,
                    '[data-name="mobile-nav-actions"]': slot
                });
                media.resize(width);
                assert.equal(bars.length, 0);
                for (let count = 0; count < 2; count++) {
                    await button.click();
                    navigation.Slideout.close();
                }
                const expected = urls ?? ['/legacy'];
                const links = expected.filter(url => url !== '#');
                assert.deepEqual(bars.map(bar => bar.links), links.length ? [links] : []);
            }
        }
    }
});

test('Closing a social-only mobile menu restores focus without stealing outside focus', async () => {
    const link = {target: '_blank'};
    const slot = {contains: node => node === link};
    for (const focus of [link, {}]) {
        const {button, media, navigation, attributes} = setup('SlideOut', true, false, {
            focus,
            '[data-name="mobile-nav-actions"]': slot
        });
        const statesAtFocus = [];
        button.focus = () => statesAtFocus.push(attributes.get('aria-expanded'));
        media.resize(375);
        await button.click();
        assert.equal(attributes.get('aria-expanded'), 'true');
        navigation.Slideout.close();
        assert.equal(attributes.get('aria-expanded'), 'false');
        assert.deepEqual(statesAtFocus, focus === link ? ['false'] : []);
    }
});

test('Mobile actions return to their original position and stay before the social bar on reopen', async () => {
    for (const count of [1, 2]) {
        const after = {};
        const children = [];
        const parent = {
            insertBefore(node, next) {
                assert.equal(next, after);
                assert.equal(children.shift(), node);
                node.parentElement = this;
            }
        };
        const actions = {
            parentElement: parent,
            nextSibling: after,
            children: Array.from({length: count}, () => ({}))
        };
        const social = {};
        const slot = {
            querySelector: () => children.find(node => node === social),
            append(node) {
                children.push(node);
                node.parentElement = this;
            },
            prepend(node) {
                children.unshift(node);
                node.parentElement = this;
            }
        };
        const {button, media, navigation} = setup('SlideOutLazy', true, false, {
            parent,
            '[data-name="nav-actions"]': actions,
            '[data-name="mobile-nav-actions"]': slot,
            '[data-name="mobile-social-template"]': {}
        });
        let focusCount = 0;
        button.focus = () => focusCount++;
        media.resize(375);
        // The social bar persists in the drawer when the actions return to the header.
        slot.append(social);
        for (let cycle = 0; cycle < 2; cycle++) {
            await button.click();
            assert.equal(actions.parentElement, slot);
            assert.deepEqual(children, [actions, social]);
            navigation.Slideout.close();
            assert.deepEqual(children, [social]);
            assert.equal(actions.parentElement, parent);
        }
        assert.equal(focusCount, 2);
    }
});

test('A breakpoint change restores adjacent actions before an asynchronous close', async () => {
    for (const before of [true, false]) {
        const control = {
            insertBefore(node) {
                node.parentElement = this;
            }
        };
        const parent = {
            parentElement: control,
            insertBefore(node, next) {
                assert.ok(!next || next.parentElement === this, 'reference must still belong to the header group');
                node.parentElement = this;
                node.nextSibling = next;
            }
        };
        const account = {parentElement: parent, contains: () => false};
        const actions = {parentElement: parent};
        account.nextSibling = before ? actions : null;
        actions.nextSibling = before ? null : account;
        const slot = {prepend(node) { node.parentElement = this; }};
        const {button, media, navigation} = setup('SlideOut', true, false, {
            parent,
            '[data-name="navigation-account"]': account,
            '[data-name="nav-actions"]': actions,
            '[data-name="mobile-nav-actions"]': slot
        });
        button.focus = () => {};
        media.resize(900);
        await button.click();
        assert.equal(actions.parentElement, slot);
        const finishClose = navigation.Slideout.close.bind(navigation.Slideout);
        navigation.Slideout.close = () => {};
        media.resize(901);
        assert.equal(actions.parentElement, parent);
        assert.equal(account.parentElement, parent);
        finishClose();
        assert.equal(actions.parentElement, parent);
    }
});

test('Moving an open account across the child breakpoint preserves focus and order', () => {
    const focus = {expanded: true, focus() { this.focused = true; }};
    const control = {
        insertBefore(node, next) {
            assert.equal(next, parent);
            node.parentElement = this;
        }
    };
    const after = {};
    const parent = {
        parentElement: control,
        insertBefore(node, next) {
            assert.equal(next, after);
            node.parentElement = this;
        }
    };
    const account = {
        parentElement: parent,
        nextSibling: after,
        contains: node => node === focus
    };
    const {media} = setup('SlideOut', true, false, {
        focus,
        '[data-name="navigation-account"]': account
    });
    media.resize(900);
    assert.equal(account.parentElement, control);
    assert.ok(focus.focused);
    focus.focused = false;
    media.resize(901);
    assert.equal(account.parentElement, parent);
    assert.ok(focus.focused && focus.expanded);
});

test('Auto-hide respects the fixed threshold, cumulative reversal, open controls and motion changes', () => {
    let position = 0;
    let scroll;
    let restore;
    let frame;
    let reduced = false;
    let change;
    let expanded = false;
    let basket = false;
    let timer;
    const document = {readyState: 'complete', querySelector: () => null, body: {classList}};
    const menu = {
        querySelector(selector) {
            if (selector.includes('basket-popup') && basket) {
                return {getClientRects: () => [1]};
            }
            return selector.includes('aria-expanded') && expanded ? {} : null;
        },
        contains: node => node === menu,
        getBoundingClientRect: () => ({height: 60}),
        style: {setProperty(name, value) { this[name] = value; }},
        addEventListener(name, callback) { this[name] = callback; },
        setAttribute(name) { this[name] = true; },
        removeAttribute(name) { delete this[name]; },
        classList
    };
    const context = {
        document,
        window: {
            addEventListener: (name, callback) => {
                if (name === 'pageshow') restore = callback;
            },
            requestAnimationFrame: callback => { frame = callback; },
            matchMedia: () => ({addEventListener: (name, callback) => { change = callback; }})
        },
        QUI: {
            getScroll: () => ({y: position}),
            addEvent: (name, callback) => { scroll = callback; }
        },
        COLOGNE_NAV_AUTO_HIDE: true,
        SHOW_MENU_AFTER_SCROLL_POS: 0,
        SHOW_MENU_SMOOTH: false,
        SET_MENU_POS_BACK_ON_INIT: false,
        Motion: {allowed: () => !reduced, cancel() {}},
        closeAccountMenu() {},
        clearTimeout() {},
        setTimeout(callback, delay) {
            if (delay === 500) {
                callback();
            } else {
                timer = callback;
                return 1;
            }
        }
    };
    vm.runInNewContext(source.slice(source.indexOf('function initMenu(Menu, TopBar)'),
        source.indexOf('function isOrderPage()')), context);
    context.initMenu(menu, {offsetHeight: 50, querySelector: () => null});
    function move(y, hidden) {
        position = y;
        scroll();
        assert.equal(Boolean(menu['data-auto-hidden']), hidden, String(y));
    }
    frame();
    move(51, false);
    move(55, true);
    assert.equal(menu.style['--cologne-hidden-distance'], '4px');
    move(120, true);
    assert.equal(menu.style['--cologne-hidden-distance'], '60px');
    move(100, true);
    move(90, true);
    move(89, false);
    expanded = true;
    move(130, false);
    expanded = false;
    basket = true;
    move(140, false);
    basket = false;
    move(150, true);
    menu.focusin();
    document.activeElement = menu;
    move(160, false);
    document.activeElement = null;
    move(170, true);
    menu['reveal-navigation']();
    move(300, false);
    timer();
    move(320, true);
    reduced = true;
    change();
    move(330, false);
    reduced = false;
    move(340, true);
    restore({persisted: true});
    position = 900;
    frame();
    move(901, true);
    assert.equal(menu.style['--cologne-hidden-distance'], '1px');
    move(30, false);
});

test('Basket opening preserves the control name and reveals only an auto-hiding header', () => {
    for (const enabled of [false, true]) {
        const attributes = new Map([['data-name', 'order-popup']]);
        const popup = {
            setAttribute: (name, value) => attributes.set(name, value),
            setStyles() {},
            addEvent() {}
        };
        let open;
        let revealed = false;
        const context = {
            COLOGNE_NAV_AUTO_HIDE: enabled,
            Event,
            Header: {
                dispatchEvent(event) { revealed = event.type === 'reveal-navigation'; },
                querySelector: () => ({
                    closest: () => context.Header,
                    append: node => assert.equal(node, popup)
                }),
                offsetHeight: 60
            },
            document: {querySelector: () => context.Header},
            require(names, callback) {
                callback(class {
                    constructor(options) { open = options.events.showBasketBegin; }
                    inject() {}
                });
            }
        };
        vm.runInNewContext(source.slice(source.indexOf('function isOrderPage()'), start) + 'initBasket();', context);
        const position = {};
        open({$BasketContainer: popup}, position, {});
        assert.equal(position.y, 59);
        assert.equal(attributes.get('data-name'), 'order-popup');
        assert.equal(attributes.has('data-cologne-basket-popup'), enabled);
        assert.equal(revealed, enabled);
    }
});
