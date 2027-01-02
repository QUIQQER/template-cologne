const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const source = readFileSync(path.join(__dirname, '../../bin/javascript/BasketNavigation.js'), 'utf8');

function fixture(overrides = {}) {
    const requests = [];
    const messages = [];
    let navigation;
    const dependencies = {
        'qui/QUI': {getMessageHandler: () => Promise.resolve({addAttention: text => messages.push(text)})},
        Ajax: {get: (name, resolve, options) => requests.push({name, resolve, options})},
        Locale: {get: (group, key) => key}
    };
    vm.runInNewContext(source, {
        URL,
        document: {baseURI: 'https://shop.example/de/'},
        setTimeout, clearTimeout, ...overrides,
        define: (name, names, factory) => { navigation = factory(...names.map(name => dependencies[name])); }
    });
    return {navigation, requests, messages};
}

function buttonFixture(button, globals = {}, delayImport = false) {
    const navigationModule = 'package/quiqqer/template-cologne/bin/javascript/BasketNavigation';
    const basketModule = 'package/quiqqer/order/bin/frontend/controls/basket/Button';
    const removalEvents = [];
    let legacyContainer = {
        className: 'cologne-header-control-basket',
        contains(node) { return this.button === node; }
    };
    const menuWrapper = {
        style: {height: '85vh'},
        setStyle(name, value) { this.style[name] = value; },
        contains(node) { return node.parent === this; }
    };
    let header;
    const destroyed = [];
    const events = {};
    let instance;
    let observer;
    const injections = [];
    let pendingImport;
    const loads = [];
    const deferred = [];
    let options;
    let definition;
    const dependencies = {
        'package/quiqqer/template-cologne/bin/javascript/MiniBasketRemoval': {
            open: basket => removalEvents.push(['open', basket]),
            close: basket => removalEvents.push(['close', basket])
        },
        Locale: {get: () => 'Basket'},
        'qui/QUI': {setAttribute() {}, getWindowSize: () => ({x: 1024})},
        'qui/utils/System': {iOSversion: () => false},
        [basketModule]: function(attributes) {
            options = attributes;
            this.mayBeDisplayed = () => true;
            this.inject = target => {
                injections.push(target);
                target.button = this;
            };
            this.getElm = () => this;
            this.destroy = () => destroyed.push(this);
        }
    };
    function load(names, factory) {
        loads.push(...names);
        const run = () => factory(...names.map(name => dependencies[name] ?? {}));
        if (delayImport && names.includes(basketModule)) {
            pendingImport = run;
            return;
        }
        return run();
    }
    const context = {
        ...globals,
        MENU_BREAK_POINT: 768,
        whenQuiLoaded: () => ({then: callback => callback()}),
        window: {
            matchMedia: () => ({matches: false}),
            location: {hash: ''}
        },
        document: {
            documentElement: {},
            body: {classList: {contains: () => false}},
            getElements: () => null,
            querySelector(selector) {
                if (selector === '[data-name="main-menu"]') return header;
                return selector === '.cologne-header-control-basket' ? legacyContainer : null;
            },
            addEventListener() {}
        },
        Class: function(attributes) { return attributes; },
        MutationObserver: function(callback) {
            observer = callback;
            this.observe = () => {};
            this.disconnect = () => {};
        },
        Element: function() {
            this.remove = () => { this.parent = null; };
            this.inject = parent => { this.parent = parent; };
            this.getSize = () => ({y: 50});
            this.addEventListener = () => {};
        },
        define: (name, names, factory) => load(names, (...args) => {
            definition = factory(...args);
        }),
        require: (names, resolve, reject) => {
            if (names.includes(navigationModule)) {
                loads.push(...names);
                deferred.push({resolve, reject});
                return;
            }
            load(names, resolve);
        }
    };
    const filename = button === 'header' ? 'init.js' : 'controls/Menu/Categories.js';
    const script = readFileSync(path.join(__dirname, '../../bin/javascript', filename), 'utf8');
    vm.createContext(context);
    const initialize = () => vm.runInContext(script, context);
    initialize();
    if (button === 'categories' && !delayImport) definition.createBasketButton();
    return {
        loads, deferred, navigationModule, legacyContainer, menuWrapper, injections, removalEvents, destroyed,
        refresh() {
            if (button === 'header') observer();
            else events.beforeopen();
        },
        reimport() {
            instance.$onImport();
        },
        setHeader(value) {
            header = value;
        },
        replaceContainer() {
            legacyContainer = {...legacyContainer, button: null};
            return legacyContainer;
        },
        get basketLoads() { return loads.filter(name => name === basketModule).length; },
        get options() { return options; },
        finishImport() {
            delayImport = false;
            pendingImport();
        },
        reopen() {
            if (button === 'header') {
                initialize();
                return;
            }
            const node = {
                getParent: () => menuWrapper,
                getElement: () => null,
                getElements: () => []
            };
            instance = Object.assign({}, definition, {
                parent() {}, getElm: () => node, getAttribute: () => true,
                Slideout: {on: (name, callback) => { events[name] = callback; }}
            });
            instance.$onImport();
            events.beforeopen();
        }
    };
}

for (const button of ['header', 'categories']) {
    test(button + ' connects the popup lifecycle to the shared removal guard', () => {
        const f = buttonFixture(button);
        const basket = {};
        f.options.events.onShowBasketEnd(basket);
        f.options.events.onDestroy.call(basket);
        assert.deepEqual(f.removalEvents, [['open', basket], ['close', basket]]);
    });

    test(`${button} initializes default actions without loading navigation`, () => {
        const f = buttonFixture(button);
        assert.equal(f.options.action, 'openSmallBasket');
        assert.equal(f.options.mobileAction, 'openShoppingCart');
        assert.equal(f.loads.includes(f.navigationModule), false);
    });

    test(`${button} initializes explicit actions without loading navigation`, () => {
        const f = buttonFixture(button, {
            BASKET_ACTION: 'openShoppingCart', BASKET_MOBILE_ACTION: 'openOrderProcessUrl'
        });
        assert.equal(f.options.action, 'openShoppingCart');
        assert.equal(f.options.mobileAction, 'openOrderProcessUrl');
        assert.equal(f.loads.includes(f.navigationModule), false);
    });

    for (const mobile of [false, true]) {
        test(`${button} loads navigation on demand and forwards mobile=${mobile}`, async () => {
            const f = buttonFixture(button);
            const navigation = fixture();
            const result = f.options.getNavigationUrl(mobile);
            assert.equal(f.deferred.length, 1);
            assert.equal(navigation.requests.length, 0);
            f.deferred[0].resolve(navigation.navigation);
            await Promise.resolve();
            assert.equal(navigation.requests.length, 1);
            assert.equal(navigation.requests[0].options.mobile, mobile ? '1' : '0');
            navigation.requests[0].resolve('/cart');
            assert.equal(await result, '/cart');
        });
    }

    test(`${button} propagates module loading failures and permits retry`, async () => {
        const f = buttonFixture(button);
        const result = f.options.getNavigationUrl(true);
        f.deferred[0].reject(new Error('module unavailable'));
        await assert.rejects(result, /module unavailable/);
        const retry = f.options.getNavigationUrl(true);
        f.deferred[1].resolve({getNavigationUrl: () => Promise.resolve('/cart')});
        assert.equal(await retry, '/cart');
    });
}

test('invalid basket destinations show one message per shared request and allow retry', async () => {
    const f = fixture();
    for (const value of [
        '',
        '   ',
        '\u200b',
        ' #checkout',
        '/cart\n',
        '/\\shop.example/cart',
        'javascript:alert(1)',
        'data:text/html,test',
        'ftp://shop.example/cart',
        'https:/cart',
        'https:///cart',
        'https://[broken/cart',
        '//shop.example:99999/cart',
        '//shop.example:0/cart',
        '//shop.example@other.example/cart',
        'https://https://shop.example/cart',
        '//https//shop.example/cart',
        '//shop.example:/cart',
        '//shop.example:000080/cart',
        '//.example/cart',
        '//../cart',
        '//-shop.example/cart',
        '//shop_example/cart',
        '//' + 'a'.repeat(64) + '.example/cart',
        'https://127.1/cart',
        'https://shop.example/cart with spaces',
        '//shop..example/cart'
    ]) {
        const first = f.navigation.getNavigationUrl(false);
        const second = f.navigation.getNavigationUrl(false);
        f.requests.at(-1).resolve(value);
        assert.deepEqual(await Promise.all([first, second]), [null, null], JSON.stringify(value));
        assert.deepEqual(f.messages.splice(0), ['basket.navigation.unavailable']);
    }
});

test('basket navigation preserves project paths and language domains after trimming', async () => {
    const f = fixture();
    for (const value of [
        'fr/commande#adresse',
        '/de/köln/kasse?schritt=2#zahlung',
        'de/kasse?weiter=https://shop.example/de/',
        '//köln.example/fr/commande',
        'https://shop.example.fr/panier',
        'http://127.0.0.1:8080/cart',
        'https://[2001:db8::1]:8443/cart',
        '../de/Warenkorb%20ansehen',
        'http://localhost:8080/cart'
    ]) {
        const result = f.navigation.getNavigationUrl(true);
        f.requests.at(-1).resolve(' ' + value + ' ');
        assert.equal(await result, value);
    }
    assert.deepEqual(f.messages, []);
});

test('parallel clicks share a request and return the resolved destination', async () => {
    const f = fixture();
    const first = f.navigation.getNavigationUrl(true);
    const second = f.navigation.getNavigationUrl(true);
    assert.equal(first, second);
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].options.mobile, '1');
    f.requests[0].resolve('/cart');
    assert.equal(await first, '/cart');
    assert.deepEqual(f.messages, []);
});

test('mobile and desktop requests retain separate destinations across a viewport change', async () => {
    const f = fixture();
    const desktop = f.navigation.getNavigationUrl(false);
    const mobile = f.navigation.getNavigationUrl(true);
    assert.deepEqual(f.requests.map(r => r.options.mobile), ['0', '1']);
    f.requests[1].resolve('/order');
    assert.equal(await mobile, '/order');
    assert.equal(f.navigation.getNavigationUrl(false), desktop);
    f.requests[0].resolve('/cart');
    assert.equal(await desktop, '/cart');
});

for (const failure of ['missing destination', 'network error', 'cancelled']) {
    test(`${failure} shows one message, resolves without navigation and allows retry`, async () => {
        const f = fixture();
        const first = f.navigation.getNavigationUrl(false);
        const second = f.navigation.getNavigationUrl(false);
        const request = f.requests[0];
        assert.equal(request.options.showError, false);
        if (failure === 'network error') request.options.onError(new Error('offline'));
        else if (failure === 'cancelled') request.options.onCancel();
        else request.resolve(null);
        assert.deepEqual(await Promise.all([first, second]), [null, null]);
        assert.deepEqual(f.messages, ['basket.navigation.unavailable']);
        const retry = f.navigation.getNavigationUrl(false);
        assert.equal(f.requests.length, 2);
        f.requests[1].resolve('/order');
        assert.equal(await retry, '/order');
    });
}

test('an unanswered basket request expires and a late response cannot replace the retry', async () => {
    let expire;
    const f = fixture({setTimeout: callback => { expire = callback; }});
    const first = f.navigation.getNavigationUrl(false);
    expire();
    assert.equal(await first, null);
    const retry = f.navigation.getNavigationUrl(false);
    f.requests[0].resolve('/stale');
    f.requests[1].resolve('/cart');
    assert.equal(await retry, '/cart');
});

const orderTypes = [
    'quiqqer/order:types/orderingProcess',
    'quiqqer/order:types/shoppingCart',
    'quiqqer/order-simple-checkout:types/simpleCheckout'
];

test('a pending import ignores an unrelated basket after the header disappears', () => {
    const f = buttonFixture('header', {}, true);
    const basket = {contains(node) { return node === this.button; }};
    const header = {querySelector: selector => selector === '[data-name="basket"]' ? basket : null};
    f.setHeader(header);
    f.refresh();
    f.setHeader(null);
    f.finishImport();
    assert.equal(f.injections.length, 0);
    f.setHeader(header);
    f.refresh();
    assert.deepEqual(f.injections, [basket]);
});

test('a reused category menu replaces a detached basket and restores its height on checkout', () => {
    const site = {type: 'quiqqer/products:types/product'};
    const f = buttonFixture('categories', {QUIQQER_SITE: site});
    f.reopen();
    const first = f.injections[0];
    first.remove();
    f.reimport();
    f.refresh();
    f.refresh();
    assert.equal(f.injections.length, 2);
    assert.deepEqual(f.destroyed, [first.button]);
    assert.equal(f.injections[1].parent, f.menuWrapper);
    site.type = orderTypes[0];
    f.reimport();
    assert.equal(f.menuWrapper.style.height, '85vh');
    assert.equal(f.destroyed.length, 2);
});

test('a late header and a replacement container each receive one basket', () => {
    const site = {type: orderTypes[0]};
    const f = buttonFixture('header', {QUIQQER_SITE: site});
    assert.equal(f.basketLoads, 0);
    site.type = 'quiqqer/products:types/product';
    f.refresh();
    const replacement = f.replaceContainer();
    f.refresh();
    f.refresh();
    assert.deepEqual(f.injections, [f.legacyContainer, replacement]);
    assert.deepEqual(f.destroyed, [f.legacyContainer.button]);
    site.type = orderTypes[2];
    f.reopen();
    assert.equal(f.destroyed.length, 2);
    assert.equal(f.injections.length, 2);
});

for (const button of ['header', 'categories']) {
    test(`${button} releases the active basket on checkout and restores it once on return`, () => {
        const product = 'quiqqer/products:types/product';
        const site = {type: product};
        const f = buttonFixture(button, {QUIQQER_SITE: site}, true);
        f.finishImport();
        if (button === 'categories') f.reopen();
        for (const type of orderTypes) {
            const active = f.injections.at(-1);
            site.type = type;
            f.refresh();
            f.refresh();
            assert.equal(f.destroyed.at(-1), active.button);
            if (button === 'categories') assert.equal(active.parent, null);
            site.type = product;
            f.refresh();
            f.refresh();
            assert.equal(f.injections.length, f.destroyed.length + 1);
        }
        if (button === 'categories') f.reimport();
        f.refresh();
        assert.equal(f.injections.length, 4);
    });
}

for (const type of orderTypes) {
    for (const button of ['header', 'categories']) {
        test(`${button} skips basket after switching to ${type} during import and on cached reuse`, () => {
            const site = {type: 'quiqqer/products:types/product'};
            const f = buttonFixture(button, {QUIQQER_SITE: site}, true);
            assert.equal(f.options, undefined);
            site.type = type;
            f.finishImport();
            if (button === 'categories') f.reopen();
            assert.equal(f.options, undefined);
            assert.deepEqual(f.injections, []);

            f.reopen();
            assert.equal(f.basketLoads, 1);
            assert.equal(f.options, undefined);
            assert.deepEqual(f.injections, []);

            // The same cached control must still work when returning to the product.
            site.type = 'quiqqer/products:types/product';
            f.reopen();
            assert.equal(f.injections.length, 1);
            if (button === 'header') {
                assert.equal(f.injections[0], f.legacyContainer);
            } else {
                assert.equal(f.injections[0].parent, f.menuWrapper);
            }
        });
    }

    test('legacy header skips the basket on ' + type, () => {
        assert.equal(buttonFixture('header', {QUIQQER_SITE: {type}}).options, undefined);
    });
}

for (const target of ['button', 'icon', 'container']) {
    test(`category basket ${target} click performs exactly one action`, () => {
        const categorySource = readFileSync(path.join(__dirname, '../../bin/javascript/controls/Menu/Categories.js'), 'utf8');
        let definition, container, actions = 0, clicking = false;
        const slideoutEvents = {};
        const icon = {};
        const button = {
            contains: target => target === button || target === icon,
            click() {
                if (clicking) return;
                clicking = true;
                actions++;
                container.click({target: button});
                clicking = false;
            }
        };
        const basket = {mayBeDisplayed: () => true, getElm: () => button, inject() {}};
        const dependencies = {Locale: {get: () => 'Warenkorb'}};
        const site = {};
        vm.runInNewContext(categorySource, {
            QUIQQER_SITE: site,
            document: {getElements: () => null},
            Class: function(options) { return options; },
            Element: function(tag, options) {
                container = {title: options.title, inject() {}, getSize: () => ({y: 50}),
                    addEventListener: (name, callback) => { container[name] = callback; }};
                return container;
            },
            define: (name, names, factory) => { definition = factory(...names.map(name => dependencies[name] ?? {})); }
        });
        const node = {getParent: () => ({style: {}, setStyle() {}}), getElement: () => null, getElements: () => []};
        const instance = Object.assign({}, definition, {
            parent() {}, getElm: () => node, getAttribute: () => true,
            Slideout: {on: (name, callback) => { slideoutEvents[name] = callback; }},
            createBasketButton: () => basket
        });
        instance.$onImport();
        for (const type of orderTypes) {
            site.type = type;
            slideoutEvents.beforeopen();
            assert.equal(container, undefined);
        }
        site.type = 'quiqqer/products:types/product';
        slideoutEvents.beforeopen();
        const clicked = {button, icon, container}[target];
        if (target !== 'container') actions++;
        container.click({target: clicked});
        assert.equal(actions, 1);
        assert.equal(container.title, 'Warenkorb');
    });
}
