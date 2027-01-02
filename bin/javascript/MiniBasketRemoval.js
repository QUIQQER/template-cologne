define('package/quiqqer/template-cologne/bin/javascript/MiniBasketRemoval', [
    'package/quiqqer/order/bin/frontend/Basket'
], function(Order) {
    'use strict';

    const selector = '[data-name="remove-product"]';
    const observed = new WeakSet();
    const retired = new WeakSet();
    let active;
    let pending = null;
    let observing;

    function cancel(event) {
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    function matchesOrder(popup, button, position) {
        try {
            const products = Order.getProducts();
            const buttons = Array.from(popup.querySelectorAll(selector));

            return Order.isLoaded?.() !== false
                && buttons.length === products.length
                && buttons[Number(position) - 1] === button
                && buttons.every((item, index) =>
                    item.closest('[data-name="article"]')?.dataset.pos === String(index + 1)
                    && item.dataset.productId === String(products[index].getId())
                );
        } catch {
            return false;
        }
    }

    function capture(event) {
        const popup = event.currentTarget;
        const button = event.target.closest(selector);
        if (!button) {
            return;
        }

        if (observing?.click.currentTarget) {
            cancel(event);
            return;
        }
        observing?.restore();

        const session = active;
        const row = button.closest('[data-name="article"]');
        const position = row?.dataset.pos;
        const productId = button.dataset.productId;
        const valid = () => session === active
            && session?.popup === popup
            && session.basket.$BasketContainer === popup
            && popup.isConnected !== false
            && !(event.detail > 1)
            && !pending
            && !event.defaultPrevented
            && !retired.has(button)
            && popup.contains(button)
            && button.closest('[data-name="article"]') === row
            && button.dataset.productId === productId
            && matchesOrder(popup, button, position);

        if (!valid()) {
            cancel(event);
            return;
        }

        // A popup switch can interrupt propagation before Order's target listener.
        function beforeOrder(click) {
            if (click !== event) {
                return;
            }

            button.removeEventListener('click', beforeOrder, true);
            if (!valid()) {
                cancel(click);
                return;
            }

            const buttons = popup.querySelectorAll(selector);
            const guest = session.basket.$BasketSmall?.isGuest?.() === true;
            const confirmation = guest ? 'removeBegin' : 'remove';
            let cleanup;

            function release() {
                clearTimeout(cleanup);
                Order.removeEvent(confirmation, complete);
                if (observing?.click === click) {
                    observing = null;
                }
                if (pending === complete) {
                    pending = null;
                }
            }

            function complete() {
                if (guest && click.currentTarget !== button) {
                    return;
                }

                for (const item of buttons) {
                    retired.add(item);
                }
                release();
            }

            if (guest) {
                // Guest removal starts synchronously. A new click can clean up
                // a cancelled dispatch before the timer runs.
                Order.addEvent(confirmation, complete);
                observing = {click, restore: release};
                cleanup = setTimeout(release, 0);
                return;
            }

            // Accounts report removal only after the response. Observe the actual
            // Order call during this click, including when propagation stops afterwards.
            const remove = Order.removeProductPos;
            const ownMethod = Object.hasOwn(Order, 'removeProductPos');
            function restore() {
                if (observing?.click !== click) {
                    return;
                }

                observing = null;
                if (Order.removeProductPos !== observeRemoval) {
                    return;
                }

                if (ownMethod) {
                    Order.removeProductPos = remove;
                } else {
                    delete Order.removeProductPos;
                }
            }

            function observeRemoval(pos) {
                if (click.currentTarget !== button || Number(pos) !== Number(position)) {
                    return remove.apply(this, arguments);
                }

                restore();
                Order.addEvent(confirmation, complete);
                pending = complete;
                try {
                    return remove.apply(this, arguments);
                } catch (error) {
                    release();
                    throw error;
                }
            }

            if (typeof remove !== 'function' || !Reflect.set(Order, 'removeProductPos', observeRemoval)) {
                cancel(click);
                return;
            }
            observing = {click, restore};
            setTimeout(restore, 0);
        }

        button.addEventListener('click', beforeOrder, true);
        setTimeout(() => button.removeEventListener('click', beforeOrder, true), 0);
    }

    return {
        open(basket) {
            const popup = basket.$BasketContainer;
            active = {basket, popup};
            if (!observed.has(popup)) {
                popup.addEventListener('click', capture, true);
                observed.add(popup);
            }
        },
        close(basket) {
            if (active?.basket === basket) {
                active = null;
            }
        }
    };
});
