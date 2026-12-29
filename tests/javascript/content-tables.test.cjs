const assert = require('node:assert/strict');
const {getEventListeners} = require('node:events');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../../bin/javascript/contentTables.js'), 'utf8');
const scrollClass = 'template-table-scroll';
const disableScroll = 'data-qui-disable-table-scroll';

function fixture(withResizeObserver = true, desktop = new EventTarget()) {
    const mutations = [];
    const sizes = new Set();
    const listeners = new Set();
    let focusedElement = null;

    class Element extends EventTarget {
        nodeType = 1;
        parentElement = null;
        children = [];
        clientWidth = 320;
        scrollLeft = 0;
        focusCalls = [];

        focus(options) {
            this.focusCalls.push(options?.preventScroll);
            focusedElement = this;
        }

        matches(selector) {
            assert.equal(selector, ':focus');
            return focusedElement === this;
        }

        get direction() {
            return this.getAttribute('dir') || this.parentElement?.direction || 'ltr';
        }

        constructor(tag, className = '', attributes = {}) {
            super();
            this.tagName = tag.toUpperCase();
            this.attributes = {...attributes};
            if (className) this.className = className;
        }

        get className() { return this.getAttribute('class') ?? ''; }
        set className(value) { this.setAttribute('class', value); }

        get classList() {
            const names = this.className.split(/[\t\n\f\r ]+/);
            names.contains = name => names.includes(name);
            return names;
        }

        get scrollWidth() {
            return Math.max(this.clientWidth, ...this.children.map(child => child.clientWidth));
        }

        set tabIndex(value) { this.setAttribute('tabindex', value); }
        get tabIndex() { return Number(this.attributes.tabindex); }
        hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
        getAttribute(name) { return this.attributes[name] ?? null; }
        getAttributeNames() { return Object.keys(this.attributes); }
        get childNodes() { return this.children; }
        hasChildNodes() { return this.children.length > 0; }

        setAttribute(name, value) {
            const oldValue = this.getAttribute(name);
            this.attributes[name] = String(value);
            this.notify({type: 'attributes', attributeName: name, oldValue});
        }

        removeAttribute(name) {
            if (!this.hasAttribute(name)) return;
            const oldValue = this.getAttribute(name);
            delete this.attributes[name];
            this.notify({type: 'attributes', attributeName: name, oldValue});
        }

        toggleAttribute(name, enabled) {
            if (enabled && !this.hasAttribute(name)) this.setAttribute(name, '');
            if (!enabled) this.removeAttribute(name);
        }

        contains(node) {
            return node === this || this.children.some(child => child.contains(node));
        }

        getElementsByTagName(tag) {
            const matches = [];
            for (const child of this.children) {
                if (child.tagName === tag.toUpperCase()) matches.push(child);
                matches.push(...child.getElementsByTagName(tag));
            }
            return matches;
        }

        change(index, count, ...addedNodes) {
            const removedNodes = this.children.splice(index, count, ...addedNodes);
            for (const node of removedNodes) {
                node.parentElement = null;
                const focused = focusedElement;
                if (focused && node.contains(focused)) {
                    focusedElement = null;
                    focused.dispatchEvent(new Event('blur'));
                }
            }
            for (const node of addedNodes) node.parentElement = this;
            this.notify({type: 'childList', addedNodes, removedNodes});
        }

        notify(record) {
            for (const {observer, target, options} of mutations) {
                if (!options[record.type]) continue;
                if (
                    record.type === 'attributes' &&
                    options.attributeFilter &&
                    !options.attributeFilter.includes(record.attributeName)
                ) {
                    continue;
                }
                if (target === this || (options.subtree && target.contains(this))) {
                    const mutation = {target: this, ...record};
                    if (!options.attributeOldValue) mutation.oldValue = null;
                    observer.records.push(mutation);
                }
            }
        }

        before(node) {
            const parent = this.parentElement;
            parent.change(parent.children.indexOf(this), 0, node);
        }

        remove() {
            const parent = this.parentElement;
            if (parent) parent.change(parent.children.indexOf(this), 1);
        }

        appendChild(node) {
            node.remove();
            this.change(this.children.length, 0, node);
            return node;
        }

        replaceChildren(...nodes) {
            this.change(0, this.children.length, ...nodes);
        }

        replaceWith(node) {
            const parent = this.parentElement;
            node.remove();
            parent.change(parent.children.indexOf(this), 1, node);
        }
    }

    class Text extends Element {
        nodeType = 3;

        constructor(data) {
            super('#text');
            this.data = data;
        }

        set data(value) {
            this.textContent = value;
            this.notify({type: 'characterData'});
        }

        get data() { return this.textContent; }
    }

    class MutationObserver {
        records = [];
        constructor(callback) { this.callback = callback; }
        observe(target, options) {
            mutations.push({observer: this, target, options});
        }
        takeRecords() {
            return this.records.splice(0);
        }
        disconnect() {
            this.records.length = 0;
            for (let index = mutations.length - 1; index >= 0; index--) {
                if (mutations[index].observer === this) mutations.splice(index, 1);
            }
        }
    }

    // Wrapping a table itself queues more childList records for the next delivery.
    function flush() {
        let batches = 0;
        while (mutations.some(entry => entry.observer.records.length)) {
            assert.ok(++batches < 10, 'table setup must settle');
            const observers = new Set(mutations.map(entry => entry.observer));
            for (const observer of observers) {
                if (observer.records.length) observer.callback(observer.takeRecords());
            }
        }
    }

    class ResizeObserver {
        targets = new Set();
        constructor(callback) { this.callback = callback; }
        observe(target) {
            this.targets.add(target);
            sizes.add(this);
        }
        unobserve(target) { this.targets.delete(target); }
        disconnect() { sizes.delete(this); }
    }

    function resize(target, width) {
        target.clientWidth = width;
        for (const observer of sizes) {
            if (observer.targets.has(target)) observer.callback([{target}]);
        }
        for (const listener of listeners) listener();
    }

    const documentElement = new Element('html');
    const body = documentElement.appendChild(new Element('body'));
    const document = {
        documentElement,
        body,
        get activeElement() { return focusedElement ?? body; },
        createElement: tag => new Element(tag)
    };
    const window = {
        MutationObserver,
        getComputedStyle: element => ({direction: element.direction}),
        ResizeObserver: withResizeObserver ? ResizeObserver : undefined,
        matchMedia(query) {
            assert.equal(query, '(min-width: 768px)');
            return desktop;
        },
        addEventListener(name, listener) {
            if (name === 'resize') listeners.add(listener);
        },
        removeEventListener(name, listener) {
            if (name === 'resize') listeners.delete(listener);
        }
    };

    function load() {
        vm.runInNewContext(source, {document, window, ...window});
    }

    function focusTableLink(table) {
        const row = table.appendChild(new Element('tr'));
        const cell = row.appendChild(new Element('td'));
        const link = cell.appendChild(new Element('a', '', {href: '#details'}));
        link.focus();
        return link;
    }

    return {Element, Text, document, body, focusTableLink, load, flush, resize, mutations, sizes, listeners};
}

function checkEdges(wrapper, left, right) {
    assert.equal(wrapper.hasAttribute('data-table-scroll-left'), left, 'left edge');
    assert.equal(wrapper.hasAttribute('data-table-scroll-right'), right, 'right edge');
}

test('only hidden edges fade, including RTL, fractional scroll offsets and resize fallback', () => {
    for (const withObserver of [true, false]) {
        const {Element, body, load, flush, resize} = fixture(withObserver);
        const field = body.appendChild(new Element('div', 'default-content'));
        const table = field.appendChild(new Element('table'));
        table.clientWidth = 640;
        load();
        const wrapper = table.parentElement;
        assert.equal(getEventListeners(wrapper, 'scroll').length, 1);
        checkEdges(wrapper, false, true);

        for (const direction of ['ltr', 'rtl']) {
            field.setAttribute('dir', direction);
            flush();
            for (const left of [-2, 0, 1, 1.5, 160, 318.5, 319, 320, 322]) {
                wrapper.scrollLeft = direction === 'rtl' ? left - 320 : left;
                wrapper.dispatchEvent(new Event('scroll'));
                checkEdges(wrapper, left > 1, left < 319);
            }
        }

        wrapper.scrollLeft = 0;
        resize(wrapper, 639);
        checkEdges(wrapper, false, false);
        assert.equal(wrapper.tabIndex, 0);
        resize(wrapper, 640);
        checkEdges(wrapper, false, false);
        assert.equal(wrapper.tabIndex, -1);
        resize(table, 800);
        checkEdges(wrapper, true, false);

        table.className = 'no-table-scroll';
        flush();
        assert.equal(getEventListeners(wrapper, 'scroll').length, 0);
        checkEdges(wrapper, false, false);
        assert.equal(table.parentElement, field);
    }
});

test('a child changing inherited direction at rest swaps the hint without a scroll or resize', () => {
    const {Element, body, load, flush} = fixture();
    const field = body.appendChild(new Element('div', 'default-content'));
    const wrapper = field.appendChild(new Element('div', scrollClass, {tabindex: '-1'}));
    const table = wrapper.appendChild(new Element('table'));
    table.clientWidth = 640;
    load();
    checkEdges(wrapper, false, true);

    for (const node of [body.parentElement, field, wrapper]) {
        node.setAttribute('dir', 'rtl');
        flush();
        checkEdges(wrapper, true, false);
        node.removeAttribute('dir');
        flush();
        checkEdges(wrapper, false, true);
        assert.equal(wrapper.tabIndex, -1);
        assert.equal(getEventListeners(wrapper, 'scroll').length, 1);
    }
});

test('only the enabled footer option loads the child-aware table script', () => {
    const footer = readFileSync(join(__dirname, '../../template/footer/scripts.html'), 'utf8');
    const condition = "{if $Template->getAttribute('contentTablesScrollable') === true}";
    const start = footer.indexOf(condition);
    const end = footer.indexOf('{/if}', start);
    assert.ok(start >= 0 && end > start);
    assert.ok(footer.slice(start, end).includes("getTemplateUrl('bin/javascript/contentTables.js')"));
    assert.equal(footer.match(/contentTables\.js/g).length, 1);
});

test('variant replacement initializes editorial panels even on a page starting without tables', () => {
    const {Element, body, load, flush, sizes} = fixture();
    const article = body.appendChild(new Element('article'));
    load();

    for (const width of [640, 320, 321]) {
        const tabs = new Element('div', '', {'data-qui': 'ProductTabs'});
        const panel = tabs.appendChild(new Element('section', 'default-content', {'data-name': 'panel'}));
        const table = panel.appendChild(new Element('table'));
        table.clientWidth = width;
        article.replaceChildren(tabs);
        flush();

        const wrapper = table.parentElement;
        assert.equal(wrapper.className, scrollClass);
        assert.equal(wrapper.parentElement, panel);
        assert.equal(wrapper.tabIndex, width > 320 ? 0 : -1);
        assert.equal(sizes.size, 1);
    }

    article.replaceChildren();
    flush();
    assert.equal(sizes.size, 0);
});

test('initial tables, repeated script loads and overlapping insertions create one binding per table', () => {
    const {Element, body, load, flush, resize, sizes, mutations} = fixture();
    const field = body.appendChild(new Element('div', 'default-content'));
    const initial = field.appendChild(new Element('table', 'table-full'));
    load();
    const registrations = mutations.slice();
    load();
    assert.deepEqual(mutations, registrations);
    const documentObservers = mutations.filter(entry => entry.target === body || entry.target === body.parentElement);
    assert.equal(new Set(documentObservers.map(entry => entry.observer)).size, 1);
    assert.equal(initial.parentElement.className, scrollClass);
    assert.equal(initial.parentElement.tabIndex, -1);

    const block = field.appendChild(new Element('div'));
    const table = block.appendChild(new Element('table'));
    flush();
    const wrapper = table.parentElement;
    assert.equal(wrapper.className, scrollClass);
    assert.equal(wrapper.parentElement, block);
    assert.equal(wrapper.tabIndex, -1);
    assert.equal(sizes.size, 2);

    const observers = [...sizes];
    field.appendChild(block);
    flush();
    assert.equal(table.parentElement, wrapper);
    assert.equal(wrapper.parentElement, block);
    assert.deepEqual([...sizes], observers);

    resize(table, 600);
    assert.equal(wrapper.tabIndex, 0);
    resize(wrapper, 600);
    assert.equal(wrapper.tabIndex, -1);
    resize(wrapper, 599);
    assert.equal(wrapper.tabIndex, 0);
    resize(table, 280);
    assert.equal(wrapper.tabIndex, -1);
    assert.equal(initial.parentElement.tabIndex, -1);
});

for (const [name, value] of [
    ['class', 'no-table-scroll'],
    [disableScroll, '1']
]) {
    test(`a focused link survives initial wrapping and repeated ${name} changes without scrolling`, () => {
        const {Element, document, body, focusTableLink, load, flush} = fixture();
        const field = body.appendChild(new Element('div', 'default-content'));
        const table = field.appendChild(new Element('table'));
        const link = focusTableLink(table);
        link.focusCalls.length = 0;

        function checkRestored() {
            assert.equal(document.activeElement, link);
            assert.deepEqual(link.focusCalls.splice(0), [true], 'restore once with preventScroll');
        }

        load();
        checkRestored();

        for (let cycle = 0; cycle < 2; cycle++) {
            table.setAttribute(name, value);
            flush();
            assert.equal(table.parentElement, field);
            checkRestored();

            table.removeAttribute(name);
            flush();
            assert.equal(table.parentElement.className, scrollClass);
            checkRestored();
        }
    });

    test(`repeated ${name} exclusions release and restore one binding on the same table`, () => {
        for (const withObserver of [true, false]) {
            const {Element, body, load, flush, resize, sizes, listeners} = fixture(withObserver);
            const field = body.appendChild(new Element('div', 'default-content'));
            const before = field.appendChild(new Element('p'));
            const table = field.appendChild(new Element('table'));
            const after = field.appendChild(new Element('p'));
            table.clientWidth = 640;
            load();

            for (const width of [320, 640]) {
                const old = table.parentElement;
                assert.equal(old.tabIndex, 0);
                table.setAttribute(name, value);
                flush();
                assert.equal(table.parentElement, field);
                assert.deepEqual(field.children, [before, table, after]);
                assert.equal(old.parentElement, null);
                assert.equal(old.hasAttribute('tabindex'), false);
                assert.equal(sizes.size + listeners.size, 0);

                resize(table, width);
                table.removeAttribute(name);
                flush();
                const wrapper = table.parentElement;
                assert.equal(wrapper.className, scrollClass);
                assert.equal(wrapper.parentElement, field);
                assert.equal(sizes.size + listeners.size, 1);
                assert.equal(wrapper.tabIndex, width > 320 ? 0 : -1);
                resize(table, 320);
                assert.equal(wrapper.tabIndex, -1);
                resize(table, 640);
                assert.equal(wrapper.tabIndex, 0);
            }
        }
    });
}

test('moveBefore preserves focus and sibling order without another focus call', () => {
    const {Element, document, body, focusTableLink, load, flush} = fixture();
    const field = body.appendChild(new Element('div', 'default-content'));
    const table = field.appendChild(new Element('table'));
    const after = field.appendChild(new Element('p'));
    const link = focusTableLink(table);

    Element.prototype.moveBefore = function (node, next) {
        // An atomic move queues mutations without blurring the subtree.
        const parent = node.parentElement;
        parent.children.splice(parent.children.indexOf(node), 1);
        parent.notify({type: 'childList', addedNodes: [], removedNodes: [node]});
        this.change(next === null ? this.children.length : this.children.indexOf(next), 0, node);
    };

    load();
    const wrapper = table.parentElement;
    assert.deepEqual(field.children, [wrapper, after]);
    assert.equal(document.activeElement, link);
    table.className = 'no-table-scroll';
    flush();
    assert.deepEqual(field.children, [table, after]);
    assert.equal(document.activeElement, link);
    assert.equal(link.focusCalls.length, 1);

    // A custom element can react synchronously while the old wrapper is still connected.
    table.removeAttribute('class');
    flush();
    const customized = table.parentElement;
    const button = new Element('button');
    field.moveBefore = function (node, next) {
        Element.prototype.moveBefore.call(this, node, next);
        customized.appendChild(button);
        button.focus();
    };
    table.setAttribute(disableScroll, '1');
    flush();
    assert.equal(table.parentElement, field);
    assert.equal(customized.parentElement, field);
    assert.equal(document.activeElement, button);
});

test('a child can redirect focus during wrapping or unwrapping without losing it to the table', () => {
    const {Element, document, body, focusTableLink, load, flush} = fixture();
    const field = body.appendChild(new Element('div', 'default-content'));
    const outside = body.appendChild(new Element('button'));
    load();
    const table = field.appendChild(new Element('table'));
    const link = focusTableLink(table);
    link.addEventListener('blur', () => outside.focus());
    flush();
    assert.equal(table.parentElement.className, scrollClass);
    assert.equal(document.activeElement, outside);

    link.focus();
    table.setAttribute(disableScroll, '1');
    flush();
    assert.equal(table.parentElement, field);
    assert.equal(document.activeElement, outside);
    assert.equal(link.focusCalls.length, 2);

    table.removeAttribute(disableScroll);
    flush();
    assert.equal(document.activeElement, outside);
    assert.equal(outside.focusCalls.length, 2);
});

test('explicit body focus survives wrapping and unwrapping', () => {
    const {Element, body, focusTableLink, load, flush} = fixture();
    body.tabIndex = -1;
    const field = body.appendChild(new Element('div', 'default-content'));
    const table = field.appendChild(new Element('table'));
    const link = focusTableLink(table);
    link.addEventListener('blur', () => body.focus({preventScroll: true}));

    load();
    assert.equal(table.parentElement.className, scrollClass);
    assert.ok(body.matches(':focus'));

    link.focus();
    table.className = 'no-table-scroll';
    flush();
    assert.equal(table.parentElement, field);
    assert.ok(body.matches(':focus'));
    assert.equal(link.focusCalls.length, 2);
});

test('changing field and control boundaries releases and rebinds the same table', () => {
    for (const withObserver of [true, false]) {
        const {Element, body, load, flush, resize, sizes, listeners} = fixture(withObserver);
        const field = body.appendChild(new Element('section', 'panel\tdefault-content'));
        const block = field.appendChild(new Element('div'));
        const table = block.appendChild(new Element('table'));
        table.clientWidth = 640;
        load();

        for (const [target, name, value] of [
            [field, 'class', 'panel'],
            [block, 'data-qui', 'Control'],
            [block, 'data-brickid', '0'],
            [block, 'class', 'quiqqer-brick-footer']
        ]) {
            const wrapper = table.parentElement;
            assert.equal(wrapper.tabIndex, 0);
            target.setAttribute(name, value);
            flush();
            assert.equal(table.parentElement, block);
            assert.equal(wrapper.parentElement, null);
            assert.equal(wrapper.hasAttribute('tabindex'), false);
            assert.equal(sizes.size + listeners.size, 0);

            resize(table, 320);
            if (target === field) {
                field.className = 'default-content panel';
            } else {
                block.removeAttribute(name);
            }
            flush();
            assert.equal(table.parentElement.className, scrollClass);
            assert.equal(table.parentElement.parentElement, block);
            assert.equal(sizes.size + listeners.size, 1);
            assert.equal(table.parentElement.tabIndex, -1);
            resize(table, 640);
            assert.equal(table.parentElement.tabIndex, 0);
        }
    }
});

test('a child can repeatedly switch between its own scroll area and an automatic one', () => {
    for (const withObserver of [true, false]) {
        const {Element, body, load, flush, resize, sizes, listeners} = fixture(withObserver);
        const field = body.appendChild(new Element('section', 'default-content'));
        const child = field.appendChild(new Element('div', 'details ' + scrollClass, {
            'aria-label': 'Details',
            tabindex: '-1'
        }));
        const table = child.appendChild(new Element('table'));
        table.clientWidth = 640;
        load();

        function checkActive(wrapper) {
            assert.equal(table.parentElement, wrapper);
            assert.equal(getEventListeners(wrapper, 'scroll').length, 1);
            assert.equal(sizes.size + listeners.size, 1);
            assert.equal(child.getAttribute('aria-label'), 'Details');
            assert.equal(child.tabIndex, -1);
            wrapper.scrollLeft = 100;
            wrapper.dispatchEvent(new Event('scroll'));
            checkEdges(wrapper, true, true);
        }

        checkActive(child);
        for (let cycle = 0; cycle < 2; cycle++) {
            child.className = 'details';
            flush();
            const automatic = table.parentElement;
            assert.equal(automatic.parentElement, child);
            assert.equal(automatic.className, scrollClass);
            assert.equal(automatic.tabIndex, 0);
            checkEdges(automatic, false, true);
            checkActive(automatic);
            assert.equal(getEventListeners(child, 'scroll').length, 0);
            checkEdges(child, false, false);

            child.className = 'details\t' + scrollClass;
            flush();
            assert.equal(automatic.parentElement, null);
            assert.equal(automatic.hasAttribute('tabindex'), false);
            assert.equal(getEventListeners(automatic, 'scroll').length, 0);
            checkEdges(automatic, false, false);
            checkEdges(child, true, true);
            checkActive(child);
            resize(table, 320);
            checkEdges(child, false, false);
            resize(table, 640);
            checkEdges(child, true, true);
            assert.equal(child.tabIndex, -1);
            checkEdges(automatic, false, false);
        }
    }
});

test('outer scroll changes reach nested fields and preserve customized inner wrappers', () => {
    const {Element, body, load, flush, sizes} = fixture();
    const container = body.appendChild(new Element('div'));
    const field = container.appendChild(new Element('section', 'default-content'));
    const first = field.appendChild(new Element('table'));
    const second = field.appendChild(new Element('table'));
    second.clientWidth = 640;
    load();
    const customized = second.parentElement;
    customized.tabIndex = -1;
    customized.setAttribute('aria-label', 'Details');
    checkEdges(customized, false, true);

    for (const outer of [container, body.parentElement]) {
        outer.className = scrollClass;
        flush();
        assert.equal(sizes.size, 0);
        assert.equal(first.parentElement, field);
        assert.equal(second.parentElement, customized);
        assert.equal(customized.parentElement, field);
        assert.equal(customized.getAttribute('aria-label'), 'Details');
        assert.equal(customized.tabIndex, -1);
        checkEdges(customized, false, false);

        outer.removeAttribute('class');
        flush();
        assert.equal(sizes.size, 2);
        assert.equal(first.parentElement.className, scrollClass);
        assert.equal(second.parentElement, customized);
        assert.equal(customized.tabIndex, -1);
        checkEdges(customized, false, true);
    }
});

test('control changes preserve child wrappers, attributes and explicit keyboard access', () => {
    const {Element, body, load, flush, sizes} = fixture();
    const field = body.appendChild(new Element('section', 'default-content'));
    const block = field.appendChild(new Element('div'));
    const authored = block.appendChild(new Element('div', scrollClass));
    const first = authored.appendChild(new Element('table'));
    const second = block.appendChild(new Element('table'));
    second.clientWidth = 640;
    load();
    const customized = second.parentElement;
    customized.tabIndex = -1;
    customized.setAttribute('aria-label', 'Details');

    block.setAttribute('data-qui', '');
    block.setAttribute('data-brickid', '42');
    flush();
    assert.equal(sizes.size, 0);
    assert.equal(authored.hasAttribute('tabindex'), false);
    block.removeAttribute('data-qui');
    flush();
    assert.equal(sizes.size, 0);
    block.removeAttribute('data-brickid');
    flush();
    assert.equal(sizes.size, 2);
    assert.equal(first.parentElement, authored);
    assert.equal(authored.tabIndex, -1);
    checkEdges(customized, false, true);
    assert.equal(second.parentElement, customized);
    assert.equal(customized.tabIndex, -1);
    assert.equal(customized.getAttribute('aria-label'), 'Details');
    assert.deepEqual(block.children, [authored, customized]);
});

test('only tables governed by a changed boundary are measured again', () => {
    const {Element, body, load, flush, sizes} = fixture();
    const field = body.appendChild(new Element('section', 'default-content'));
    const sibling = field.appendChild(new Element('table'));
    const block = field.appendChild(new Element('div'));
    const table = block.appendChild(new Element('table'));
    const inner = block.appendChild(new Element('section', 'default-content'));
    const nested = inner.appendChild(new Element('table'));
    load();

    for (const current of [sibling, table, nested]) {
        Object.defineProperty(current.parentElement, 'scrollWidth', {
            get() { assert.fail('unexpected measurement of an unaffected table'); }
        });
    }
    field.className = 'panel default-content active';
    field.setAttribute('data-qui', 'ProductTabs');
    block.setAttribute(disableScroll, '1');
    flush();

    // The observer only sees the final DOM, with the original boundaries restored.
    field.removeAttribute('class');
    field.className = scrollClass;
    field.className = 'panel default-content active';
    block.setAttribute('data-qui', 'Control');
    block.removeAttribute('data-qui');
    block.setAttribute('data-brickid', '42');
    block.removeAttribute('data-brickid');
    flush();

    block.setAttribute('data-qui', 'Control');
    flush();
    assert.equal(table.parentElement, block);
    assert.equal(sizes.size, 2);
    block.removeAttribute('data-qui');
    flush();
    assert.equal(sizes.size, 3);
});

test('a control can mark its own editorial field without enabling checkout tables', () => {
    const {Element, body, load, flush, sizes} = fixture();
    const control = body.appendChild(new Element('div', '', {'data-qui': 'Control'}));
    const table = control.appendChild(new Element('table'));
    const order = control.appendChild(new Element('table', 'quiqqer-order-articles'));
    table.clientWidth = 640;
    load();
    assert.equal(sizes.size, 0);

    control.className = 'default-content';
    flush();
    assert.equal(sizes.size, 1);
    assert.equal(table.parentElement.tabIndex, 0);
    assert.equal(order.parentElement, control);

    control.removeAttribute('class');
    flush();
    assert.equal(sizes.size, 0);
    assert.deepEqual(control.children, [table, order]);
});

test('a child wrapper is reused only after both exclusions clear', () => {
    const {Element, body, load, flush, sizes} = fixture();
    const field = body.appendChild(new Element('div', 'default-content'));
    const wrapper = field.appendChild(new Element('div', scrollClass));
    const table = wrapper.appendChild(new Element('table', 'table-full'));
    table.clientWidth = 640;
    load();

    table.className = 'table-full no-table-scroll';
    table.setAttribute(disableScroll, '1');
    flush();
    assert.equal(table.parentElement, wrapper);
    assert.equal(wrapper.parentElement, field);
    assert.equal(wrapper.hasAttribute('tabindex'), false);
    assert.equal(sizes.size, 0);

    table.className = 'table-full';
    flush();
    assert.equal(sizes.size, 0);
    table.setAttribute(disableScroll, '0');
    flush();
    assert.equal(table.parentElement, wrapper);
    assert.equal(wrapper.tabIndex, 0);
    assert.equal(sizes.size, 1);
});

test('exclusion preserves child keyboard settings and content in generated wrappers', () => {
    const {Element, body, load, flush, sizes} = fixture();
    const field = body.appendChild(new Element('div', 'default-content'));
    const first = field.appendChild(new Element('table'));
    const second = field.appendChild(new Element('table'));
    first.clientWidth = 640;
    load();
    const manual = first.parentElement;
    const shared = second.parentElement;
    manual.tabIndex = -1;
    const note = shared.appendChild(new Element('p'));
    first.className = 'no-table-scroll';
    second.setAttribute(disableScroll, '1');
    flush();
    assert.equal(sizes.size, 0);
    assert.equal(first.parentElement, manual);
    assert.equal(manual.parentElement, field);
    assert.equal(manual.tabIndex, -1);
    assert.equal(shared.parentElement, field);
    assert.deepEqual(shared.children, [second, note]);
    assert.equal(shared.hasAttribute('tabindex'), false);

    first.className = '';
    second.removeAttribute(disableScroll);
    flush();
    assert.equal(manual.tabIndex, -1);
    assert.equal(shared.tabIndex, -1);
    assert.equal(sizes.size, 2);
});

test('a generated wrapper is removed once only the excluded table remains', () => {
    for (const [tag, sameBatch] of [
        ['p', false],
        ['table', false],
        ['table', true]
    ]) {
        const {Element, body, load, flush, sizes} = fixture();
        const field = body.appendChild(new Element('div', 'default-content'));
        const table = field.appendChild(new Element('table'));
        table.clientWidth = 640;
        load();
        const wrapper = table.parentElement;
        const sibling = wrapper.appendChild(new Element(tag));
        flush();

        table.className = 'no-table-scroll';
        if (!sameBatch) {
            flush();
            assert.equal(table.parentElement, wrapper);
            assert.equal(sibling.parentElement, wrapper);
            assert.equal(sizes.size, tag === 'table' ? 1 : 0);
        }

        sibling.remove();
        flush();
        assert.equal(table.parentElement, field);
        assert.equal(wrapper.parentElement, null);
        assert.equal(wrapper.hasAttribute('tabindex'), false);
        assert.equal(sizes.size, 0);
    }
});

test('clearing both exclusions leaves basket and order tables untouched', () => {
    const {Element, document, body, focusTableLink, load, flush, sizes} = fixture();
    const field = body.appendChild(new Element('div', 'default-content'));
    load();

    for (const name of ['articles-article', 'articles-sum', 'quiqqer-order-articles']) {
        const table = field.appendChild(new Element('table', name));
        const link = focusTableLink(table);
        table.clientWidth = 640;
        table.className = name + ' no-table-scroll';
        table.setAttribute(disableScroll, '1');
        flush();

        table.removeAttribute(disableScroll);
        table.className = name;
        flush();
        assert.equal(table.parentElement, field);
        assert.equal(table.hasAttribute('tabindex'), false);
        assert.equal(document.activeElement, link);
        assert.equal(link.focusCalls.length, 1);
        assert.equal(sizes.size, 0);
    }
});

test('moving the table alone leaves no empty generated wrapper or stale resize binding', () => {
    const {Element, body, load, flush, sizes} = fixture();
    const field = body.appendChild(new Element('div', 'default-content'));
    const table = field.appendChild(new Element('table'));
    load();

    field.appendChild(table);
    flush();
    assert.equal(field.children.length, 1);
    assert.equal(field.children[0], table.parentElement);
    assert.equal(table.parentElement.className, scrollClass);
    assert.equal(sizes.size, 1);

    const authored = field.appendChild(new Element('div', scrollClass));
    authored.appendChild(table);
    flush();
    assert.equal(table.parentElement, authored);
    assert.equal(authored.tabIndex, -1);
    const control = field.appendChild(new Element('div', '', {'data-qui': 'Control'}));
    control.appendChild(table);
    flush();
    assert.equal(table.parentElement, control);
    assert.equal(authored.parentElement, field);
    assert.equal(authored.hasAttribute('tabindex'), false);
    assert.equal(sizes.size, 0);
});

test('direct insertion reuses wrappers and respects explicit keyboard settings', () => {
    const {Element, body, load, flush, resize, sizes} = fixture();
    const field = body.appendChild(new Element('div', 'default-content'));
    const automatic = field.appendChild(new Element('div', scrollClass));
    const manual = field.appendChild(new Element('div', scrollClass, {tabindex: '-1'}));
    load();
    const first = automatic.appendChild(new Element('table'));
    const second = manual.appendChild(new Element('table'));
    first.clientWidth = 500;
    second.clientWidth = 500;
    flush();
    assert.equal(first.parentElement, automatic);
    assert.equal(second.parentElement, manual);
    assert.equal(automatic.tabIndex, 0);
    assert.equal(manual.tabIndex, -1);
    checkEdges(manual, false, true);
    assert.equal(sizes.size, 2);

    manual.removeAttribute('tabindex');
    resize(second, 300);
    checkEdges(manual, false, false);
    assert.equal(manual.hasAttribute('tabindex'), false);

    const replacement = new Element('table');
    automatic.replaceChildren(replacement);
    flush();
    assert.equal(automatic.tabIndex, -1);
    checkEdges(automatic, false, false);
    resize(replacement, 700);
    assert.equal(automatic.tabIndex, 0);
    checkEdges(automatic, false, true);
    assert.equal(sizes.size, 2);
});

test('a later child tabindex survives resizing, table replacement and cleanup', () => {
    for (const withObserver of [true, false]) {
        const {Element, body, load, flush, resize, sizes, listeners} = fixture(withObserver);
        const field = body.appendChild(new Element('div', 'default-content'));
        const wrapper = field.appendChild(new Element('div', scrollClass));
        const table = wrapper.appendChild(new Element('table'));
        table.clientWidth = 640;
        load();
        assert.equal(wrapper.tabIndex, 0);

        wrapper.tabIndex = -1;
        resize(table, 720);
        assert.equal(wrapper.tabIndex, -1);
        const replacement = new Element('table');
        replacement.clientWidth = 640;
        wrapper.replaceChildren(replacement);
        flush();
        assert.equal(wrapper.tabIndex, -1);
        assert.equal(getEventListeners(wrapper, 'scroll').length, 1);
        checkEdges(wrapper, false, true);
        assert.equal(sizes.size + listeners.size, 1);

        replacement.remove();
        flush();
        checkEdges(wrapper, false, false);
        assert.equal(sizes.size + listeners.size, 0);
        assert.equal(wrapper.getAttribute('tabindex'), '-1');
    }
});

for (const value of [0, -1]) {
    test(`reasserting automatic tabindex ${value} protects it across resize, replacement and removal`, () => {
        for (const withObserver of [true, false]) {
            const {Element, body, load, flush, resize, sizes, listeners} = fixture(withObserver);
            const field = body.appendChild(new Element('div', 'default-content'));
            const table = field.appendChild(new Element('table'));
            const oppositeWidth = value === 0 ? 320 : 640;
            table.clientWidth = oppositeWidth;
            load();
            const wrapper = table.parentElement;
            resize(table, value === 0 ? 640 : 320);
            assert.equal(wrapper.tabIndex, value);

            wrapper.tabIndex = value;
            // ResizeObserver runs after mutation delivery. A window event can run immediately.
            if (withObserver) flush();
            resize(table, oppositeWidth);
            assert.equal(wrapper.tabIndex, value);
            checkEdges(wrapper, false, oppositeWidth > 320);

            const replacement = new Element('table');
            replacement.clientWidth = oppositeWidth;
            wrapper.replaceChildren(replacement);
            flush();
            assert.equal(replacement.parentElement, wrapper);
            assert.equal(wrapper.tabIndex, value);
            replacement.remove();
            flush();
            assert.equal(wrapper.parentElement, field);
            assert.equal(wrapper.getAttribute('tabindex'), String(value));
            checkEdges(wrapper, false, false);
            assert.equal(sizes.size + listeners.size, 0);
        }
    });

    test(`only the child claiming tabindex ${value} keeps its generated wrapper on removal`, () => {
        for (const withObserver of [true, false]) {
            const {Element, body, load, flush, resize, mutations} = fixture(withObserver);
            const field = body.appendChild(new Element('div', 'default-content'));
            load();
            const claimed = field.appendChild(new Element('table'));
            const automatic = field.appendChild(new Element('table'));
            flush();
            const kept = claimed.parentElement;
            const removed = automatic.parentElement;

            for (const table of [claimed, automatic]) {
                resize(table, 640);
                if (value === -1) resize(table, 320);
                assert.equal(table.parentElement.tabIndex, value);
            }
            kept.setAttribute('tabindex', String(value));
            claimed.remove();
            automatic.remove();
            flush();

            assert.deepEqual(field.children, [kept]);
            assert.equal(kept.getAttribute('tabindex'), String(value));
            assert.equal(removed.hasAttribute('tabindex'), false);
            assert.equal(mutations.some(entry => entry.target === kept || entry.target === removed), false);
        }
    });
}

test('a synchronous child reaction can reassert the automatic tabindex', () => {
    const {Element, body, load, flush, resize} = fixture();
    class ChildWrapper extends Element {
        setAttribute(name, value) {
            super.setAttribute(name, value);
            if (name === 'tabindex') super.setAttribute(name, value);
        }
    }

    const field = body.appendChild(new Element('div', 'default-content'));
    const wrapper = field.appendChild(new ChildWrapper('div', scrollClass));
    const table = wrapper.appendChild(new Element('table'));
    load();
    resize(table, 640);
    assert.equal(wrapper.tabIndex, -1);
    table.remove();
    flush();
    assert.equal(wrapper.getAttribute('tabindex'), '-1');
});

test('a shared scroll area tracks each inserted table until the last one leaves', () => {
    for (const withObserver of [true, false]) {
        const {Element, body, load, flush, resize, sizes, listeners} = fixture(withObserver);
        const field = body.appendChild(new Element('div', 'default-content'));
        const wrapper = field.appendChild(new Element('div', scrollClass));
        const first = wrapper.appendChild(new Element('table'));
        load();

        const second = wrapper.appendChild(new Element('table'));
        second.clientWidth = 720;
        flush();
        assert.equal(second.parentElement, wrapper);
        assert.equal(wrapper.tabIndex, 0);
        assert.equal(sizes.size + listeners.size, 1);
        resize(second, 320);
        assert.equal(wrapper.tabIndex, -1);
        resize(first, 640);
        assert.equal(wrapper.tabIndex, 0);

        first.remove();
        flush();
        assert.equal(wrapper.tabIndex, -1);
        assert.equal(sizes.size + listeners.size, 1);
        if (withObserver) {
            assert.equal([...sizes][0].targets.has(first), false);
        }
        resize(second, 500);
        assert.equal(wrapper.tabIndex, 0);

        second.remove();
        flush();
        assert.equal(wrapper.hasAttribute('tabindex'), false);
        assert.equal(sizes.size + listeners.size, 0);
    }
});

for (const change of ['text data', 'cell contents', 'row']) {
    test(`changing ${change} updates only the affected table without a resize`, () => {
        const {Element, Text, body, load, flush, listeners} = fixture(false);
        const field = body.appendChild(new Element('div', 'default-content'));
        const sibling = field.appendChild(new Element('table'));
        const table = field.appendChild(new Element('table'));
        const rows = table.appendChild(new Element('tbody'));

        function row(value) {
            const tr = new Element('tr');
            tr.appendChild(new Element('td')).appendChild(new Text(value));
            return tr;
        }

        rows.appendChild(row('A'));
        // Model the width of unbroken text without dispatching a resize event.
        let measurements = 0;
        Object.defineProperty(table, 'clientWidth', {
            get() {
                measurements++;
                const [cell] = rows.getElementsByTagName('td');
                return cell.childNodes[0].data.length * 10;
            }
        });
        load();
        const wrapper = table.parentElement;
        assert.equal(wrapper.tabIndex, -1);
        checkEdges(wrapper, false, false);
        Object.defineProperty(sibling.parentElement, 'scrollWidth', {
            get() { assert.fail('unrelated table measured'); }
        });

        for (const [value, wide] of [['A'.repeat(64), true], ['A', false]]) {
            measurements = 0;
            const [cell] = rows.getElementsByTagName('td');
            if (change === 'text data') {
                cell.childNodes[0].data = 'intermediate';
                cell.childNodes[0].data = value;
            } else if (change === 'cell contents') {
                cell.replaceChildren(new Text(value));
            } else {
                rows.replaceChildren(row(value));
            }
            flush();

            assert.equal(measurements, 1, 'one measurement per mutation batch');
            assert.equal(table.parentElement, wrapper);
            assert.equal(wrapper.tabIndex, wide ? 0 : -1);
            checkEdges(wrapper, false, wide);
            assert.equal(listeners.size, 2);
        }
    });
}

for (const withObserver of [true, false]) {
    const mode = withObserver ? 'with' : 'without';
    test(`table siblings update only their own scroll area ${mode} ResizeObserver`, () => {
        const {Element, Text, body, load, flush} = fixture(withObserver);
        const field = body.appendChild(new Element('div', 'default-content'));
        const other = field.appendChild(new Element('table'));
        const table = field.appendChild(new Element('table'));
        const child = field.appendChild(new Element('div', scrollClass, {
            'aria-label': 'Details',
            tabindex: '-1',
            dir: 'rtl'
        }));
        child.appendChild(new Element('table'));
        load();
        Object.defineProperty(other.parentElement, 'scrollWidth', {
            get() { assert.fail('unrelated table measured'); }
        });

        for (const wrapper of [table.parentElement, child]) {
            const [current] = wrapper.children;
            const width = current.clientWidth;
            let measurements = 0;
            Object.defineProperty(current, 'clientWidth', {
                get() {
                    measurements++;
                    return width;
                }
            });

            const note = new Element('p');
            const wide = 'A'.repeat(64);
            const text = note.appendChild(new Text(wide));
            Object.defineProperty(note, 'clientWidth', {
                get() {
                    return note.classList.contains('hide-on-mobile') ? 0 : note.childNodes[0].data.length * 10;
                }
            });

            function checkOverflow(overflow) {
                flush();
                assert.equal(measurements, 1, 'one measurement per mutation batch');
                measurements = 0;
                assert.equal(wrapper.tabIndex, overflow && wrapper !== child ? 0 : -1);
                checkEdges(wrapper, overflow && wrapper === child, overflow && wrapper !== child);
                assert.equal(child.getAttribute('aria-label'), 'Details');
                assert.equal(child.getAttribute('dir'), 'rtl');
            }

            wrapper.appendChild(note);
            checkOverflow(true);
            note.className = 'hide-on-mobile';
            checkOverflow(false);
            note.removeAttribute('class');
            checkOverflow(true);
            text.data = 'AB';
            text.data = 'A';
            checkOverflow(false);
            note.replaceChildren(new Text(wide));
            checkOverflow(true);
            note.remove();
            checkOverflow(false);
        }
    });
}

test('cell updates preserve child keyboard settings and leave order tables unbound', () => {
    const {Element, Text, body, load, flush, listeners} = fixture(false);
    const field = body.appendChild(new Element('div', 'default-content'));
    const child = field.appendChild(new Element('div', scrollClass, {tabindex: '-1', dir: 'rtl'}));
    const table = child.appendChild(new Element('table'));
    const cell = table.appendChild(new Element('tr')).appendChild(new Element('td'));
    const order = field.appendChild(new Element('table', 'quiqqer-order-articles'));
    const orderCell = order.appendChild(new Element('tr')).appendChild(new Element('td'));
    load();

    for (const width of [640, 320]) {
        table.clientWidth = width;
        order.clientWidth = width;
        cell.replaceChildren(new Text('A'.repeat(width / 10)));
        orderCell.replaceChildren(new Text('B'.repeat(width / 10)));
        flush();

        assert.equal(table.parentElement, child);
        assert.equal(child.tabIndex, -1);
        checkEdges(child, width > 320, false);
        assert.equal(order.parentElement, field);
        assert.equal(field.hasAttribute('tabindex'), false);
        checkEdges(field, false, false);
        assert.equal(listeners.size, 1);
    }
});

test('fallback resize listeners follow removal and reinsertion without accumulating', () => {
    const {Element, body, load, flush, resize, listeners} = fixture(false);
    const field = body.appendChild(new Element('div', 'default-content'));
    load();
    const table = field.appendChild(new Element('table'));
    flush();
    const wrapper = table.parentElement;
    assert.equal(listeners.size, 1);
    resize(table, 500);
    assert.equal(wrapper.tabIndex, 0);
    field.replaceChildren();
    flush();
    assert.equal(listeners.size, 0);
    table.clientWidth = 100;
    field.appendChild(wrapper);
    flush();
    assert.equal(listeners.size, 1);
    assert.equal(table.parentElement, wrapper);
    assert.equal(wrapper.tabIndex, -1);

    // Both mutations can arrive together, without a window resize.
    wrapper.remove();
    table.clientWidth = 720;
    field.appendChild(wrapper);
    flush();
    assert.equal(wrapper.tabIndex, 0);
    assert.equal(listeners.size, 1);
});

test('initial and inserted tables use identical editorial boundaries and exclusions', () => {
    for (const dynamic of [false, true]) {
        const {Element, body, load, flush, sizes} = fixture();
        if (dynamic) load();
        const field = body.appendChild(new Element('div', 'default-content'));
        const excluded = [];
        function exclude(parent, className = '', attributes = {}) {
            const table = parent.appendChild(new Element('table', className, attributes));
            excluded.push({table, parent});
        }

        exclude(body);
        for (const name of [
            'no-table-scroll',
            'articles-article',
            'articles-sum',
            'product-data-more-details-table',
            'other quiqqer-order-articles'
        ]) {
            exclude(field, name);
        }
        exclude(field, '', {'data-qui-disable-table-scroll': '1'});
        exclude(field, '', {'data-qui': 'Control'});
        exclude(field.appendChild(new Element('div', '', {'data-qui': 'Control'})));
        exclude(field.appendChild(new Element('div', 'quiqqer-brick-footer')));
        const brick = field.appendChild(new Element('div', '', {'data-brickid': '1'}));
        exclude(brick);
        const nestedField = brick.appendChild(new Element('div', 'default-content'));
        const allowed = nestedField.appendChild(new Element('table', '', {'data-qui-disable-table-scroll': '0'}));
        exclude(allowed.appendChild(new Element('td')));
        const wrapped = field.appendChild(new Element('div', scrollClass));
        exclude(wrapped.appendChild(new Element('div')));

        if (!dynamic) load();
        flush();
        for (const {table, parent} of excluded) {
            assert.equal(table.parentElement, parent);
            assert.equal(parent.hasAttribute('tabindex'), false);
        }
        assert.equal(allowed.parentElement.className, scrollClass);
        assert.equal(sizes.size, 1);
    }
});

test('showing a legacy product panel refreshes a table edited while hidden without ResizeObserver', () => {
    const {Element, body, load, flush} = fixture(false);
    const panel = body.appendChild(new Element('section', 'product-data-more-sheet default-content', {
        role: 'tabpanel'
    }));
    const table = panel.appendChild(new Element('table'));
    load();
    const wrapper = table.parentElement;
    const hidden = () => panel.getAttribute('style').includes('display: none');
    let measurements = 0;
    Object.defineProperty(wrapper, 'clientWidth', {
        get() { return hidden() ? 0 : 320; }
    });
    Object.defineProperty(wrapper, 'scrollWidth', {
        get() {
            measurements++;
            return hidden() ? 0 : table.clientWidth;
        }
    });

    panel.setAttribute('style', 'opacity: 0; display: none;');
    table.clientWidth = 720;
    table.appendChild(new Element('tr'));
    flush();
    assert.equal(wrapper.tabIndex, -1);
    checkEdges(wrapper, false, false);

    measurements = 0;
    panel.setAttribute('style', 'opacity: 0; display: inline;');
    flush();
    assert.equal(wrapper.tabIndex, 0);
    checkEdges(wrapper, false, true);
    panel.setAttribute('style', 'opacity: 1; display: inline;');
    flush();
    assert.equal(measurements, 1, 'ignore subsequent animation frames');
});

test('revealing a replacement product panel measures its siblings without ResizeObserver', () => {
    const {Element, body, load, flush} = fixture(false);
    const tabs = body.appendChild(new Element('div', '', {'data-qui': 'ProductTabs'}));
    const other = tabs.appendChild(new Element('section', 'default-content', {'data-name': 'panel'}));
    const unrelated = other.appendChild(new Element('table'));
    const old = tabs.appendChild(new Element('section', 'default-content hide', {'data-name': 'panel'}));
    load();
    Object.defineProperty(unrelated.parentElement, 'scrollWidth', {
        get() { assert.fail('inactive sibling panel measured'); }
    });

    const panel = new Element('section', 'default-content hide', {'data-name': 'panel'});
    const table = panel.appendChild(new Element('table'));
    old.replaceWith(panel);
    flush();
    const wrapper = table.parentElement;
    const note = wrapper.appendChild(new Element('p'));
    note.clientWidth = 680;
    Object.defineProperty(wrapper, 'scrollWidth', {
        get() { return panel.classList.contains('hide') ? 0 : Math.max(320, note.clientWidth); }
    });
    Object.defineProperty(wrapper, 'clientWidth', {
        get() { return panel.classList.contains('hide') ? 0 : 320; }
    });
    flush();
    assert.equal(wrapper.tabIndex, -1);
    checkEdges(wrapper, false, false);

    other.className = 'default-content hide';
    panel.className = 'default-content';
    flush();
    assert.equal(wrapper.tabIndex, 0);
    checkEdges(wrapper, false, true);

    panel.className = 'default-content hide';
    note.clientWidth = 240;
    flush();
    panel.className = 'default-content';
    flush();
    assert.equal(wrapper.tabIndex, -1);
    checkEdges(wrapper, false, false);
});

for (const direction of ['ltr', 'rtl']) {
    test(`native details refresh only their own tables without ResizeObserver (${direction})`, () => {
        const {Element, body, load, flush} = fixture(false);
        const field = body.appendChild(new Element('section', 'default-content', {dir: direction}));
        const neighbor = field.appendChild(new Element('table'));
        const outer = field.appendChild(new Element('details'));
        const inner = outer.appendChild(new Element('details'));
        const nestedField = inner.appendChild(new Element('div', 'default-content'));
        const excluded = nestedField.appendChild(new Element('table', 'no-table-scroll'));
        const order = nestedField.appendChild(new Element('table', 'quiqqer-order-articles'));

        function addTable(parent, visible, attributes = {}) {
            const wrapper = parent.appendChild(new Element('div', scrollClass, attributes));
            const table = wrapper.appendChild(new Element('table'));
            table.clientWidth = 680;
            Object.defineProperty(wrapper, 'clientWidth', {
                get() { return visible() ? 320 : 0; }
            });
            Object.defineProperty(wrapper, 'scrollWidth', {
                get() { return visible() ? table.clientWidth : 0; }
            });
            return wrapper;
        }

        const outerOpen = () => outer.hasAttribute('open');
        const bothOpen = () => outerOpen() && inner.hasAttribute('open');
        const direct = addTable(outer, outerOpen);
        const nested = addTable(nestedField, bothOpen);
        const custom = addTable(nestedField, bothOpen, {tabindex: '-1'});
        load();
        Object.defineProperty(neighbor.parentElement, 'scrollWidth', {
            get() { assert.fail('measured a table outside the changed details'); }
        });

        function checkState(directVisible, nestedVisible) {
            flush();
            assert.equal(direct.tabIndex, directVisible ? 0 : -1);
            assert.equal(nested.tabIndex, nestedVisible ? 0 : -1);
            assert.equal(custom.tabIndex, -1);
            checkEdges(direct, directVisible && direction === 'rtl', directVisible && direction === 'ltr');
            for (const wrapper of [nested, custom]) {
                checkEdges(wrapper, nestedVisible && direction === 'rtl', nestedVisible && direction === 'ltr');
            }
            assert.equal(excluded.parentElement, nestedField);
            assert.equal(order.parentElement, nestedField);
        }

        checkState(false, false);
        outer.setAttribute('open', '');
        checkState(true, false);
        inner.setAttribute('open', '');
        checkState(true, true);
        outer.removeAttribute('open');
        checkState(false, false);
        outer.setAttribute('open', '');
        checkState(true, true);
        inner.removeAttribute('open');
        checkState(true, false);
        inner.setAttribute('open', '');
        checkState(true, true);
    });
}

test('opening nested details together measures each generated wrapper once in the fallback only', () => {
    for (const withObserver of [true, false]) {
        const {Element, body, load, flush} = fixture(withObserver);
        const field = body.appendChild(new Element('section', 'default-content'));
        const dialog = field.appendChild(new Element('dialog'));
        const outer = dialog.appendChild(new Element('details'));
        const inner = outer.appendChild(new Element('details'));
        const table = inner.appendChild(new Element('table'));
        load();
        const wrapper = table.parentElement;
        let measurements = 0;
        Object.defineProperty(wrapper, 'scrollWidth', {
            get() {
                measurements++;
                return table.clientWidth;
            }
        });

        dialog.setAttribute('open', '');
        flush();
        assert.equal(measurements, 0);

        // A fragment jump opens all enclosing details before mutation delivery.
        table.clientWidth = 680;
        inner.setAttribute('open', '');
        outer.setAttribute('open', '');
        flush();
        assert.equal(measurements, withObserver ? 0 : 1);
    }
});

test('opening details in a cell updates the enclosing scroll area without ResizeObserver', () => {
    for (const dir of ['ltr', 'rtl']) {
        const {Element, body, load, flush} = fixture(false);
        const field = body.appendChild(new Element('section', 'default-content', {dir}));
        const neighbor = field.appendChild(new Element('table'));
        const table = field.appendChild(new Element('table'));
        const cell = table.appendChild(new Element('tr')).appendChild(new Element('td'));
        const details = cell.appendChild(new Element('details'));
        Object.defineProperty(table, 'clientWidth', {
            get() { return details.hasAttribute('open') ? 680 : 320; }
        });
        load();
        const wrapper = table.parentElement;
        Object.defineProperty(neighbor.parentElement, 'scrollWidth', {
            get() { assert.fail('measured a neighboring table'); }
        });

        for (const open of [false, true, false, true]) {
            details.toggleAttribute('open', open);
            flush();
            assert.equal(wrapper.tabIndex, open ? 0 : -1);
            checkEdges(wrapper, open && dir === 'rtl', open && dir === 'ltr');
        }
    }
});

test('a disclosure beside the table changes scrollWidth without resizing either observed box', () => {
    for (const withObserver of [true, false]) {
        const {Element, body, load, flush} = fixture(withObserver);
        const field = body.appendChild(new Element('div', 'default-content'));
        const wrapper = field.appendChild(new Element('div', scrollClass));
        const table = wrapper.appendChild(new Element('table'));
        const details = wrapper.appendChild(new Element('details'));
        Object.defineProperty(details, 'clientWidth', {
            get() { return details.hasAttribute('open') ? 680 : 320; }
        });
        load();

        for (const open of [true, false, true]) {
            details.toggleAttribute('open', open);
            flush();
            assert.equal(wrapper.clientWidth, 320);
            assert.equal(table.clientWidth, 320);
            assert.equal(wrapper.tabIndex, open ? 0 : -1);
            checkEdges(wrapper, false, open);
        }
    }
});

for (const withObserver of [true, false]) {
    const mode = withObserver ? 'with' : 'without';
    for (const dir of ['ltr', 'rtl']) {
        test(`responsive table siblings follow 767 → 768 → 767px ${mode} ResizeObserver (${dir})`, () => {
            const desktop = new EventTarget();
            desktop.matches = false;
            const {Element, body, load, flush, listeners} = fixture(withObserver, desktop);
            const field = body.appendChild(new Element('div', 'default-content', {dir}));
            const wrapper = field.appendChild(new Element('div', scrollClass));
            const table = wrapper.appendChild(new Element('table'));
            const child = field.appendChild(new Element('div', scrollClass, {
                tabindex: '-1',
                'aria-label': 'Details'
            }));
            child.appendChild(new Element('table'));
            const order = field.appendChild(new Element('table', 'quiqqer-order-articles'));
            const wide = wrapper.appendChild(new Element('p', 'hide-on-mobile'));
            const mobile = child.appendChild(new Element('p', 'hide-on-desktop'));
            Object.defineProperty(wide, 'clientWidth', {
                get() { return desktop.matches ? 680 : 0; }
            });
            Object.defineProperty(mobile, 'clientWidth', {
                get() { return desktop.matches ? 0 : 680; }
            });
            load();

            for (const width of [767, 768, 767]) {
                const matches = width >= 768;
                if (matches !== desktop.matches) {
                    desktop.matches = matches;
                    desktop.dispatchEvent(new Event('change'));
                    for (const listener of listeners) listener();
                }

                assert.equal(wrapper.clientWidth, 320);
                assert.equal(table.clientWidth, 320);
                assert.equal(wrapper.scrollWidth, matches ? 680 : 320);
                assert.equal(wrapper.tabIndex, matches ? 0 : -1);
                checkEdges(wrapper, matches && dir === 'rtl', matches && dir === 'ltr');
                assert.equal(child.tabIndex, -1);
                assert.equal(child.getAttribute('aria-label'), 'Details');
                checkEdges(child, !matches && dir === 'rtl', !matches && dir === 'ltr');
                assert.equal(order.parentElement, field);
            }

            assert.equal(getEventListeners(desktop, 'change').length, withObserver ? 2 : 0);
            assert.equal(listeners.size, withObserver ? 0 : 2);
            field.remove();
            flush();
            assert.equal(getEventListeners(desktop, 'change').length, 0);
            assert.equal(listeners.size, 0);
            assert.equal(child.tabIndex, -1);
        });

        test(`hidden table siblings refresh only their own scroll area ${mode} ResizeObserver (${dir})`, () => {
            const {Element, body, load, flush} = fixture(withObserver);
            const field = body.appendChild(new Element('div', 'default-content', {dir}));
            const neighbor = field.appendChild(new Element('table'));
            const table = field.appendChild(new Element('table'));
            const custom = ['-1', '0'].map(tabindex => {
                const wrapper = field.appendChild(new Element('div', scrollClass, {tabindex}));
                wrapper.appendChild(new Element('table'));
                return [wrapper, tabindex];
            });
            load();
            Object.defineProperty(neighbor.parentElement, 'scrollWidth', {
                get() { assert.fail('measured a neighboring table'); }
            });

            for (const [wrapper, tabIndex] of [[table.parentElement, null], ...custom]) {
                const note = wrapper.appendChild(new Element('p', '', {hidden: ''}));
                Object.defineProperty(note, 'clientWidth', {
                    get() { return note.hasAttribute('hidden') ? 0 : 680; }
                });
                flush();

                for (const hidden of [false, true, false, true]) {
                    note.toggleAttribute('hidden', hidden);
                    flush();
                    assert.equal(wrapper.clientWidth, 320);
                    assert.equal(wrapper.children[0].clientWidth, 320);
                    assert.equal(wrapper.scrollWidth, hidden ? 320 : 680);
                    assert.equal(wrapper.getAttribute('tabindex'), tabIndex ?? (hidden ? '-1' : '0'));
                    checkEdges(wrapper, !hidden && dir === 'rtl', !hidden && dir === 'ltr');
                }
            }
        });
    }

    test(`hidden ancestors refresh their tables once ${mode} ResizeObserver`, () => {
        const {Element, body, load, flush, resize} = fixture(withObserver);
        const field = body.appendChild(new Element('div', 'default-content'));
        const neighbor = field.appendChild(new Element('table'));
        const panel = field.appendChild(new Element('section'));
        const inner = panel.appendChild(new Element('div', 'default-content'));
        const table = inner.appendChild(new Element('table'));
        table.clientWidth = 680;
        load();
        const wrapper = table.parentElement;
        Object.defineProperty(neighbor.parentElement, 'scrollWidth', {
            get() { assert.fail('measured a table outside the panel'); }
        });
        let measurements = 0;
        Object.defineProperty(wrapper, 'clientWidth', {
            get() { return panel.hasAttribute('hidden') ? 0 : 320; }
        });
        Object.defineProperty(wrapper, 'scrollWidth', {
            get() {
                measurements++;
                return panel.hasAttribute('hidden') ? 0 : table.clientWidth;
            }
        });

        for (const hidden of [true, false, true, false]) {
            measurements = 0;
            panel.toggleAttribute('hidden', hidden);
            inner.toggleAttribute('hidden', hidden);
            flush();
            assert.equal(measurements, withObserver ? 0 : 1);
            if (withObserver) {
                resize(table, hidden ? 0 : 680);
                assert.equal(measurements, 1);
            }
            assert.equal(wrapper.tabIndex, hidden ? -1 : 0);
            checkEdges(wrapper, false, !hidden);
        }
    });

    for (const dir of ['ltr', 'rtl']) {
        test(`late image loads update only their scroll area ${mode} ResizeObserver (${dir})`, t => {
            const {Element, body, load, flush} = fixture(withObserver);
            const field = body.appendChild(new Element('div', 'default-content'));
            const neighbor = field.appendChild(new Element('table'));
            const checkout = field.appendChild(new Element('div', scrollClass));
            checkout.appendChild(new Element('table', 'quiqqer-order-articles'));
            const wrapper = field.appendChild(new Element('div', scrollClass, {
                dir,
                'aria-label': 'Details'
            }));
            const table = wrapper.appendChild(new Element('table'));
            const second = wrapper.appendChild(new Element('table'));
            const image = wrapper.appendChild(new Element('img'));
            image.clientWidth = 0;
            const listen = t.mock.method(wrapper, 'addEventListener');
            load();
            flush();
            assert.equal(wrapper.scrollWidth, 320);
            assert.equal(wrapper.tabIndex, -1);
            checkEdges(wrapper, false, false);
            assert.equal(getEventListeners(checkout, 'load').length, 0);
            Object.defineProperty(neighbor.parentElement, 'scrollWidth', {
                get() { assert.fail('measured a neighboring table'); }
            });

            // Node's EventTarget has no ancestor path. Deliver the non-bubbling load in capture.
            const registration = listen.mock.calls.find(call => call.arguments[0] === 'load');
            const options = registration?.arguments[2];
            assert.ok(options === true || options?.capture, 'image load requires capture');
            assert.equal(getEventListeners(wrapper, 'load').length, 1);
            const [onLoad] = getEventListeners(wrapper, 'load');

            for (const width of [680, 320, 680]) {
                image.clientWidth = width;
                onLoad.call(wrapper, {type: 'load', target: image});
                const overflow = width > 320;
                assert.equal(wrapper.clientWidth, 320);
                assert.equal(table.clientWidth, 320);
                assert.equal(wrapper.scrollWidth, width);
                assert.equal(wrapper.tabIndex, overflow ? 0 : -1);
                checkEdges(wrapper, overflow && dir === 'rtl', overflow && dir === 'ltr');
            }

            second.remove();
            flush();
            assert.deepEqual(getEventListeners(wrapper, 'load'), [onLoad]);
            wrapper.setAttribute('tabindex', '0');
            image.clientWidth = 320;
            onLoad.call(wrapper, {type: 'load', target: image});
            checkEdges(wrapper, false, false);
            assert.equal(wrapper.tabIndex, 0);

            table.remove();
            flush();
            assert.equal(getEventListeners(wrapper, 'load').length, 0);
            assert.equal(wrapper.tabIndex, 0);
            assert.equal(wrapper.getAttribute('dir'), dir);
            assert.equal(wrapper.getAttribute('aria-label'), 'Details');
            assert.equal(image.parentElement, wrapper);
        });

        test(`inline widths update only the enclosing scroll area ${mode} ResizeObserver (${dir})`, () => {
            const {Element, body, load, flush} = fixture(withObserver);
            const field = body.appendChild(new Element('div', 'default-content'));
            const neighbor = field.appendChild(new Element('table'));
            const order = field.appendChild(new Element('table', 'quiqqer-order-articles'));
            const wrapper = field.appendChild(new Element('div', scrollClass, {
                dir,
                'aria-label': 'Details'
            }));
            const table = wrapper.appendChild(new Element('table'));
            const note = wrapper.appendChild(new Element('p', '', {style: 'width: 320px'}));
            let measurements = 0;
            Object.defineProperty(note, 'clientWidth', {
                get() {
                    measurements++;
                    return this.getAttribute('style') === 'width: 680px' ? 680 : 320;
                }
            });
            load();
            flush();
            assert.equal(wrapper.scrollWidth, 320);
            assert.equal(wrapper.tabIndex, -1);
            checkEdges(wrapper, false, false);
            Object.defineProperty(neighbor.parentElement, 'scrollWidth', {
                get() { assert.fail('measured a neighboring table'); }
            });

            for (const tabindex of [null, '-1', '0']) {
                if (tabindex !== null) {
                    wrapper.setAttribute('tabindex', tabindex);
                }
                for (const width of [680, 320]) {
                    note.setAttribute('style', `width: ${width}px`);
                    flush();
                    const overflow = width > 320;
                    assert.equal(wrapper.clientWidth, 320);
                    assert.equal(table.clientWidth, 320);
                    assert.equal(wrapper.scrollWidth, width);
                    assert.equal(wrapper.getAttribute('tabindex'), tabindex ?? (overflow ? '0' : '-1'));
                    checkEdges(wrapper, overflow && dir === 'rtl', overflow && dir === 'ltr');
                    assert.equal(wrapper.getAttribute('dir'), dir);
                    assert.equal(wrapper.getAttribute('aria-label'), 'Details');
                }
            }

            measurements = 0;
            note.removeAttribute('style');
            note.setAttribute('style', 'width: 680px');
            flush();
            assert.equal(measurements, 1, 'one measurement per mutation batch');
            checkEdges(wrapper, dir === 'rtl', dir === 'ltr');
            note.removeAttribute('style');
            flush();
            checkEdges(wrapper, false, false);

            measurements = 0;
            field.setAttribute('style', 'color: blue');
            order.setAttribute('style', 'width: 680px');
            flush();
            assert.equal(measurements, 0, 'styles outside the wrapper do not affect it');
            assert.equal(order.parentElement, field);
            assert.equal(order.hasAttribute('tabindex'), false);
            checkEdges(order, false, false);
        });

        test(`font loads refresh fixed-width scroll areas ${mode} ResizeObserver (${dir})`, () => {
            const {Element, Text, document, body, load, flush} = fixture(withObserver);
            document.fonts = new EventTarget();
            const field = body.appendChild(new Element('div', 'default-content', {dir}));
            const table = field.appendChild(new Element('table'));
            const checkout = field.appendChild(new Element('div', scrollClass));
            const order = checkout.appendChild(new Element('table', 'quiqqer-order-articles'));
            order.clientWidth = 680;
            Object.defineProperty(checkout, 'scrollWidth', {
                get() { assert.fail('measured an excluded order table'); }
            });
            load();

            const wrapper = table.parentElement;
            const custom = ['-1', '0'].map(tabindex => {
                const child = field.appendChild(new Element('div', scrollClass, {tabindex}));
                child.appendChild(new Element('table'));
                return [child, tabindex];
            });
            let glyphWidth = 8;
            const areas = [[wrapper, null], ...custom];
            for (const [area] of areas) {
                const row = area.children[0].appendChild(new Element('tr'));
                const cell = row.appendChild(new Element('td'));
                const text = cell.appendChild(new Text('W'.repeat(40)));
                Object.defineProperty(area, 'scrollWidth', {
                    get() { return text.data.length * glyphWidth; }
                });
            }
            flush();
            assert.equal(wrapper.scrollWidth, 320);
            assert.equal(wrapper.tabIndex, -1);
            checkEdges(wrapper, false, false);

            // Only the glyph metrics change. Neither box resizes and the text stays untouched.
            for (const [advance, width] of [[17, 680], [8, 320]]) {
                glyphWidth = advance;
                document.fonts.dispatchEvent(new Event('loadingdone'));
                const overflow = width > 320;
                for (const [area, tabindex] of areas) {
                    assert.equal(area.clientWidth, 320);
                    assert.equal(area.children[0].clientWidth, 320);
                    assert.equal(area.scrollWidth, width);
                    assert.equal(area.getAttribute('tabindex'), tabindex ?? (overflow ? '0' : '-1'));
                    checkEdges(area, overflow && dir === 'rtl', overflow && dir === 'ltr');
                }
                assert.equal(order.parentElement, checkout);
                assert.equal(checkout.hasAttribute('tabindex'), false);
                checkEdges(checkout, false, false);
            }

            field.remove();
            flush();
            assert.equal(getEventListeners(document.fonts, 'loadingdone').length, 0);
            for (const [area, tabindex] of areas) {
                assert.equal(area.getAttribute('tabindex'), tabindex);
            }
        });

        test(`image width attributes update only their scroll area ${mode} ResizeObserver (${dir})`, () => {
            const {Element, body, load, flush} = fixture(withObserver);
            const field = body.appendChild(new Element('div', 'default-content', {dir}));
            const neighbor = field.appendChild(new Element('table'));
            const order = field.appendChild(new Element('table', 'quiqqer-order-articles'));
            const row = order.appendChild(new Element('tr'));
            const cell = row.appendChild(new Element('td'));
            const orderImage = cell.appendChild(new Element('img'));
            const wrapper = field.appendChild(new Element('div', scrollClass));
            const table = wrapper.appendChild(new Element('table'));
            const image = wrapper.appendChild(new Element('img', '', {width: '320'}));
            let measurements = 0;
            Object.defineProperty(image, 'clientWidth', {
                get() {
                    measurements++;
                    return Number(this.getAttribute('width') ?? 320);
                }
            });
            load();
            flush();
            assert.equal(wrapper.scrollWidth, 320);
            assert.equal(wrapper.tabIndex, -1);
            checkEdges(wrapper, false, false);
            Object.defineProperty(neighbor.parentElement, 'scrollWidth', {
                get() { assert.fail('measured a neighboring table'); }
            });

            // The same loaded image changes size without another load or resize event.
            for (const tabindex of [null, '-1', '0']) {
                if (tabindex !== null) {
                    wrapper.setAttribute('tabindex', tabindex);
                }
                for (const width of [680, 320]) {
                    image.setAttribute('width', width);
                    flush();
                    const overflow = width > 320;
                    assert.equal(table.clientWidth, 320);
                    assert.equal(wrapper.clientWidth, 320);
                    assert.equal(wrapper.scrollWidth, width);
                    assert.equal(wrapper.getAttribute('tabindex'), tabindex ?? (overflow ? '0' : '-1'));
                    checkEdges(wrapper, overflow && dir === 'rtl', overflow && dir === 'ltr');
                }
            }

            measurements = 0;
            image.setAttribute('width', 480);
            image.setAttribute('width', 680);
            flush();
            assert.equal(measurements, 1, 'one measurement per mutation batch');
            checkEdges(wrapper, dir === 'rtl', dir === 'ltr');
            image.removeAttribute('width');
            flush();
            checkEdges(wrapper, false, false);
            assert.equal(wrapper.tabIndex, 0);

            measurements = 0;
            table.setAttribute('width', 320);
            orderImage.setAttribute('width', 680);
            flush();
            assert.equal(measurements, 0, 'ignore non-image widths and images outside the wrapper');
            assert.equal(order.parentElement, field);
            assert.equal(order.hasAttribute('tabindex'), false);
            checkEdges(order, false, false);
        });
    }
}

test('font loads measure a shared wrapper once and skip it after removal', () => {
    const {Element, document, body, load, flush} = fixture();
    document.fonts = new EventTarget();
    const field = body.appendChild(new Element('div', 'default-content'));
    const wrapper = field.appendChild(new Element('div', scrollClass));
    const first = wrapper.appendChild(new Element('table'));
    wrapper.appendChild(new Element('table'));
    load();
    load();
    let measurements = 0;
    Object.defineProperty(wrapper, 'scrollWidth', {
        get() {
            measurements++;
            return 680;
        }
    });

    function checkMeasurements(expected) {
        measurements = 0;
        document.fonts.dispatchEvent(new Event('loadingdone'));
        assert.equal(measurements, expected);
    }

    checkMeasurements(1);
    first.remove();
    flush();
    checkMeasurements(1);
    wrapper.remove();
    flush();
    checkMeasurements(0);
    assert.equal(wrapper.hasAttribute('tabindex'), false);
    checkEdges(wrapper, false, false);
    field.appendChild(wrapper);
    flush();
    checkMeasurements(1);
});
