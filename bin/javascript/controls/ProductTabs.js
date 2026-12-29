define('package/quiqqer/template-cologne/bin/javascript/controls/ProductTabs', [
    'qui/QUI',
    'qui/controls/Control'
], function (QUI, QUIControl) {
    "use strict";

    function isAvailable(tab) {
        // Inactive tabs have tabindex="-1" but remain arrow-key targets.
        if (
            tab.matches(':disabled') ||
            tab.closest('[hidden], [inert], [aria-hidden="true" i], [aria-disabled="true" i]') ||
            !tab.getClientRects().length
        ) {
            return false;
        }

        if (tab.checkVisibility) {
            return tab.checkVisibility({checkOpacity: true, checkVisibilityCSS: true});
        }

        for (let node = tab; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (
                (node === tab && style.visibility !== 'visible') ||
                style.opacity === '0'
            ) {
                return false;
            }
        }
        return true;
    }

    return new Class({
        Extends: QUIControl,
        Type: 'package/quiqqer/template-cologne/bin/javascript/controls/ProductTabs',

        initialize: function (options) {
            this.parent(options);
            this.addEvents({
                onImport: this.$onImport,
                onDestroy: this.$disconnect
            });
        },

        $onImport: function () {
            const previousBinding = this.$variantButtons;
            this.$disconnect();

            const root = this.getElm();
            const list = root.querySelector('[data-name="tabs"]');
            const sheets = root.querySelector('[data-name="panels"]');

            if (!list || !sheets) {
                return;
            }

            const getTabs = () => Array.from(list.querySelectorAll('[data-name="tab"]'));
            const panels = Array.from(sheets.querySelectorAll(':scope > [data-name="panel"]'));
            const article = root.closest('[data-name="product"]');
            const parent = article && article.parentElement;

            // Products caches complete AJAX responses when prices are hidden.
            // Scope the server's ID pairs before Product.js resolves them document-wide.
            const prefix = 'tabs-' + this.getId() + '-';

            for (const tab of getTabs()) {
                const panel = panels.find(item => item.id === tab.getAttribute('aria-controls'));

                if (!panel || tab.id.startsWith(prefix)) {
                    continue;
                }

                tab.id = prefix + tab.id;
                panel.id = prefix + panel.id;
                tab.setAttribute('aria-controls', panel.id);
                panel.setAttribute('aria-labelledby', tab.id);
            }

            const syncTabStop = () => {
                const tabs = getTabs();
                const selected = tabs.find(tab => tab.getAttribute('aria-selected') === 'true');

                // A child template can block the selected tab without changing the active panel.
                const entry = selected && isAvailable(selected) ? selected : tabs.find(isAvailable);

                for (const tab of tabs) {
                    const tabIndex = tab === entry ? 0 : -1;
                    if (tab.tabIndex !== tabIndex) {
                        tab.tabIndex = tabIndex;
                    }
                }

                return selected;
            };

            // Products owns selection, scrolling and animations, including its next/previous buttons.
            const sync = () => {
                // ProductVariant replaces the article via innerHTML without destroying its controls.
                if (parent && !parent.contains(root)) {
                    this.destroy();
                    return;
                }

                const selected = syncTabStop();
                if (!selected) {
                    return;
                }

                for (const panel of panels) {
                    const active = panel.id === selected.getAttribute('aria-controls');
                    panel.tabIndex = active ? 0 : -1;
                    panel.setAttribute('aria-hidden', String(!active));
                    panel.inert = !active;
                    panel.classList.toggle('hide', !active);
                }
            };

            const attributeFilter = [
                'aria-selected',
                'disabled',
                'hidden',
                'open',
                'inert',
                'aria-disabled',
                'aria-hidden',
                'class',
                'style'
            ];
            this.$observer = new MutationObserver(sync);

            // Ancestors can block the whole product. Only watch descendants inside the tab list.
            for (let node = list; node; node = node.parentElement) {
                this.$observer.observe(node, {
                    attributes: true,
                    attributeFilter,
                    childList: node === list || node === parent,
                    subtree: node === list
                });
            }

            sync();

            this.$keys = (event) => {
                const tabs = getTabs();
                let index = tabs.indexOf(event.target);

                if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) {
                    return;
                }

                let step = 1;

                switch (event.key) {
                    case 'ArrowLeft':
                        step = -1;
                        break;
                    case 'ArrowRight':
                        break;
                    case 'Home':
                        index = -1;
                        break;
                    case 'End':
                        index = tabs.length;
                        step = -1;
                        break;
                    default:
                        return; // Native buttons handle Enter and Space.
                }

                event.preventDefault();

                for (let remaining = tabs.length; remaining > 0; remaining--) {
                    index = (index + step + tabs.length) % tabs.length;
                    const target = tabs[index];
                    if (!isAvailable(target)) {
                        continue;
                    }

                    const before = target.ownerDocument.activeElement;
                    target.focus();
                    const focused = target.ownerDocument.activeElement;

                    // A child template may redirect focus outside the tab list.
                    if (focused !== target && focused !== before) {
                        return;
                    }

                    if (focused !== target || !isAvailable(target)) {
                        continue;
                    }

                    if (target.getAttribute('aria-selected') !== 'true') {
                        target.click();
                    }
                    return;
                }
            };

            this.$list = list;
            list.addEventListener('keydown', this.$keys);

            // A media query can change visibility without changing attributes or tab dimensions.
            this.$syncTabStop = syncTabStop;
            window.addEventListener('resize', this.$syncTabStop);

            this.$restoreVariantButtons(root, parent, previousBinding);
        },

        $restoreVariantButtons: function (root, parent, previousBinding) {
            const product = parent && QUI.Controls.getById(parent.dataset.quiid);

            // Products 2.18 re-parses the variant before resetting its tab bar, but keeps
            // the discarded buttons in resize(). Leave the original import untouched.
            if (
                !product ||
                !product.$TabContainer ||
                typeof product.nextTab !== 'function' ||
                typeof product.prevTab !== 'function'
            ) {
                return;
            }

            const previous = root.querySelector('[data-name="previous"]');
            const next = root.querySelector('[data-name="next"]');

            if (!previous || !next) {
                return;
            }

            // Products can reset the tab container while keeping our old button references.
            const owned = previousBinding?.product === product ? previousBinding : null;
            const restorePrevious = owned?.previous && product.$Prev === owned.previous;
            const restoreNext = owned?.next && product.$Next === owned.next;
            const variant = !root.contains(product.$TabContainer);
            const binding = {product};

            if (restorePrevious || (variant && product.$Prev !== previous)) {
                binding.previous = previous;
                binding.prevTab = product.prevTab;
                product.$Prev = previous;
                previous.addEventListener('click', binding.prevTab);
            }

            if (restoreNext || (variant && product.$Next !== next)) {
                binding.next = next;
                binding.nextTab = product.nextTab;
                product.$Next = next;
                next.addEventListener('click', binding.nextTab);
            }

            if (!binding.previous && !binding.next) {
                return;
            }

            this.$variantButtons = binding;
            binding.frame = requestAnimationFrame(() => {
                binding.frame = null;
                if (this.$variantButtons === binding && parent.contains(root)) {
                    product.resize();
                }
            });
        },

        $disconnect: function () {
            if (this.$observer) {
                this.$observer.disconnect();
                this.$list.removeEventListener('keydown', this.$keys);
                window.removeEventListener('resize', this.$syncTabStop);
                this.$syncTabStop = null;
                this.$observer = null;
                this.$list = null;
                this.$keys = null;
            }

            const binding = this.$variantButtons;
            if (binding) {
                this.$variantButtons = null;
                binding.previous?.removeEventListener('click', binding.prevTab);
                binding.next?.removeEventListener('click', binding.nextTab);

                if (binding.frame !== null) {
                    cancelAnimationFrame(binding.frame);
                }
            }
        }
    });
});
