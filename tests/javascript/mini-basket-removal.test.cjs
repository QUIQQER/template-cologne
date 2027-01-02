const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

function fixture(guest) {
    const ids = [42, 87];
    const calls = [];
    const listeners = new Map();
    const order = {
        removeProductPos(position) {
            calls.push(position);
            if (guest) {
                for (const listener of listeners.keys()) listener();
                confirm();
            }
        },
        getProducts: () => ids.map(id => ({getId: () => id})),
        addEvent(name, listener) {
            assert.equal(name, guest ? 'removeBegin' : 'remove');
            listeners.set(listener, name);
        },
        removeEvent(name, listener) {
            listeners.delete(listener);
        }
    };

    function confirm() {
        ids.shift();
        if (!guest) {
            for (const listener of listeners.keys()) listener();
        }
    }

    let guard;
    vm.runInNewContext(readFileSync('bin/javascript/MiniBasketRemoval.js', 'utf8'), {
        setTimeout, clearTimeout,
        define: (name, dependencies, factory) => { guard = factory(order); }
    });

    function popup() {
        const container = new EventTarget();
        const basket = {
            $BasketContainer: container,
            $BasketSmall: {isGuest: () => guest}
        };
        function draw() {
            const buttons = ids.map((id, index) => {
                const button = new EventTarget();
                const row = {dataset: {pos: String(index + 1)}};
                button.dataset = {productId: String(id)};
                button.closest = selector => selector.includes('article') ? row : button;
                return button;
            });
            container.querySelectorAll = () => buttons;
            container.contains = node => buttons.includes(node);
            return buttons;
        }
        const buttons = draw();
        return {
            buttons, draw,
            open: () => guard.open(basket),
            detach: () => { container.isConnected = false; },
            click(button, between = () => {}, stopped = false, detail = 1) {
                const event = new Event('click', {cancelable: true});
                Object.defineProperty(event, 'detail', {value: detail});
                Object.defineProperty(event, 'target', {value: button});
                if (!container.dispatchEvent(event)) return;
                between();
                if (!button.dispatchEvent(event) || stopped) return;
                // Node dispatches listeners in registration order. Model the
                // separate target phase while the Order handler runs.
                Object.defineProperty(event, 'currentTarget', {value: button, configurable: true});
                try {
                    order.removeProductPos(Number(button.closest('article').dataset.pos));
                } finally {
                    delete event.currentTarget;
                }
            }
        };
    }

    return {
        header: popup(), menu: popup(), calls, ids, confirm, order, listeners,
        switchAccess(isGuest) {
            guest = isGuest;
        }
    };
}

for (const guest of [true, false]) {
    test(`reopened basket follows the switch from ${guest ? 'guest' : 'account'} access`, () => {
        const f = fixture(guest);
        f.header.open();
        f.switchAccess(!guest);
        const [button] = f.header.draw();
        f.header.open();
        f.header.click(button);
        assert.deepEqual(f.calls, [1]);
        if (guest) f.confirm();
        assert.deepEqual(f.ids, [87]);
        assert.equal(f.listeners.size, 0);
    });
}

test('guest: an unrelated removal signal after cancellation cannot retire the row', () => {
    const {header, calls, listeners} = fixture(true);
    header.open();
    header.click(header.buttons[0], undefined, true);
    for (const listener of listeners.keys()) {
        listener();
    }
    header.click(header.buttons[0]);
    assert.deepEqual(calls, [1]);
});

test('a stopped guest click releases the guard without retiring the row', async () => {
    const {header, calls} = fixture(true);
    header.open();
    header.click(header.buttons[0], () => {}, true);
    await new Promise(resolve => setTimeout(resolve, 0));
    header.click(header.buttons[0]);
    assert.deepEqual(calls, [1]);
});

for (const guest of [true, false]) {
    const session = guest ? 'guest' : 'account';
    test(session + ': switching popups immediately after cancellation allows one removal', () => {
        const {header, menu, calls, listeners} = fixture(guest);
        header.open();
        header.click(header.buttons[0], undefined, true);
        menu.open();
        menu.click(menu.buttons[0]);
        menu.click(menu.buttons[0]);
        assert.deepEqual(calls, [1]);
        assert.equal(listeners.size, guest ? 0 : 1);
    });

    test(session + ': a duplicate and a cached click cannot remove the next product', () => {
        const {header, menu, calls, ids, confirm} = fixture(guest);
        header.open();
        header.click(header.buttons[0]);
        header.click(header.buttons[0]);
        menu.open();
        menu.click(menu.buttons[0]);
        if (!guest) confirm();
        menu.click(menu.buttons[0]);
        header.click(header.buttons[0]);
        assert.deepEqual(calls, [1]);
        assert.deepEqual(ids, [87]);
        menu.click(menu.draw()[0]);
        assert.deepEqual(calls, [1, 1]);
    });

    test(session + ': a double click cannot delete the replacement row after redraw', () => {
        const {header, calls, confirm} = fixture(guest);
        header.open();
        header.click(header.buttons[0]);
        if (!guest) confirm();
        const next = header.draw()[0];
        header.click(next, undefined, false, 2);
        assert.deepEqual(calls, [1]);
        header.click(next);
        assert.deepEqual(calls, [1, 1]);
    });

    test(session + ': a click cannot follow a different product into the same position', () => {
        const {header, calls, ids} = fixture(guest);
        header.open();
        header.click(header.buttons[0], () => {
            ids.reverse();
            header.buttons.forEach((button, index) => {
                button.dataset.productId = String(ids[index]);
            });
        });
        assert.deepEqual(calls, []);
        header.click(header.buttons[0]);
        assert.deepEqual(calls, [1]);
    });

    test(session + ': detaching the popup during capture leaves the other opener usable', () => {
        const {header, menu, calls} = fixture(guest);
        header.open();
        header.click(header.buttons[0], header.detach);
        assert.deepEqual(calls, []);
        menu.open();
        menu.click(menu.buttons[0]);
        assert.deepEqual(calls, [1]);
    });

    test(session + ': switching popups during capture cancels the old click', () => {
        const {header, menu, calls} = fixture(guest);
        header.open();
        header.click(header.buttons[0], menu.open);
        header.click(header.buttons[0]);
        menu.click(menu.buttons[0], menu.open);
        assert.deepEqual(calls, []);
        menu.click(menu.buttons[0]);
        assert.deepEqual(calls, [1]);
    });
}

test('account: a click stopped before Order leaves the other popup usable', async () => {
    const {header, menu, calls, order, listeners} = fixture(false);
    const original = order.removeProductPos;
    header.open();
    header.click(header.buttons[0], () => {}, true);
    assert.equal(listeners.size, 0);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(order.removeProductPos, original);
    menu.open();
    menu.click(menu.buttons[0]);
    assert.deepEqual(calls, [1]);
});

test('account: an immediate retry after cancellation restores the original method', () => {
    const {header, calls, order, listeners} = fixture(false);
    const original = order.removeProductPos;
    header.open();
    header.click(header.buttons[0], undefined, true);
    header.click(header.buttons[0]);
    assert.deepEqual(calls, [1]);
    assert.equal(listeners.size, 1);
    assert.equal(order.removeProductPos, original);
});

test('account: a synchronous Order error leaves the next attempt usable', () => {
    const {header, calls, order, listeners} = fixture(false);
    const original = order.removeProductPos;
    order.removeProductPos = () => {
        throw new Error('Removal failed');
    };
    header.open();
    assert.throws(() => header.click(header.buttons[0]), /Removal failed/);
    assert.equal(listeners.size, 0);
    order.removeProductPos = original;
    header.click(header.buttons[0]);
    assert.deepEqual(calls, [1]);
});

test('account: a delayed response keeps both popups locked until confirmation', async () => {
    const {header, menu, calls, confirm, order, listeners} = fixture(false);
    const original = order.removeProductPos;
    header.open();
    header.click(header.buttons[0]);
    assert.equal(order.removeProductPos, original);
    await new Promise(resolve => setTimeout(resolve, 0));
    menu.open();
    menu.click(menu.buttons[0]);
    assert.deepEqual(calls, [1]);
    assert.equal(listeners.size, 1);
    confirm();
    menu.click(menu.draw()[0]);
    assert.deepEqual(calls, [1, 1]);
});
