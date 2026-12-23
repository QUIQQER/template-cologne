define('package/quiqqer/template-cologne/bin/javascript/Motion', [], function() {
    'use strict';

    const media = window.matchMedia?.('(prefers-reduced-motion: no-preference)');
    const allowed = () => !!media?.matches;
    const pending = new Map();

    function finishMotion() {
        if (!allowed()) {
            for (const finish of pending.values()) {
                finish();
            }
        }
    }

    if (media?.addEventListener) {
        media.addEventListener('change', finishMotion);
    } else {
        media?.addListener?.(finishMotion);
    }

    function cancel(target) {
        pending.get(target)?.(true);
    }

    function animate(node, styles, options = {}) {
        if (!allowed() || typeof node.animate !== 'function') {
            cancel(node);
            Object.assign(node.style, styles);
            options.callback?.();
            return;
        }

        const current = getComputedStyle(node);
        const from = {};

        for (const property of Object.keys(styles)) {
            from[property] = current[property];
        }

        cancel(node);
        const animation = node.animate([from, styles], {
            duration: options.duration || 500,
            easing: options.equation || 'ease'
        });

        function finish(cancelled) {
            animation.onfinish = null;
            animation.cancel();
            pending.delete(node);
            if (!cancelled) {
                options.callback?.();
            }
        }

        // Cancelling the visual effect must reveal the final state immediately.
        Object.assign(node.style, styles);
        animation.onfinish = () => finish();
        pending.set(node, finish);
    }

    function scroll(target, top, smooth = true) {
        cancel(target);
        let timer;

        function done() {
            clearTimeout(timer);
            target.removeEventListener('scroll', waitForEnd);
            pending.delete(target);
        }

        function waitForEnd() {
            clearTimeout(timer);
            timer = setTimeout(done, 150);
        }

        function finish(cancelled) {
            done();
            if (cancelled) {
                return;
            }

            if (typeof target.scroll === 'function' && 'scrollBehavior' in document.documentElement.style) {
                target.scroll({top, behavior: 'instant'});
            } else if (target === window) {
                window.scrollTo(window.pageXOffset, top);
            } else {
                target.scrollTop = top;
            }
        }

        if (
            !smooth ||
            !allowed() ||
            typeof target.scroll !== 'function' ||
            !('scrollBehavior' in document.documentElement.style)
        ) {
            finish();
            return;
        }

        pending.set(target, finish);
        target.addEventListener('scroll', waitForEnd);
        target.scroll({top, behavior: 'smooth'});
        waitForEnd();
    }

    return {allowed, animate, cancel, scroll};
});
