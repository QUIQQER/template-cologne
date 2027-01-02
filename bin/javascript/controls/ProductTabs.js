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
            const getPanels = () => Array.from(sheets.querySelectorAll(':scope > [data-name="panel"]'));
            const article = root.closest('[data-name="product"]');
            const parent = article && article.parentElement;

            // Products caches complete AJAX responses when prices are hidden.
            // Scope the server's ID pairs before Product.js resolves them document-wide.
            const prefix = 'tabs-' + this.getId() + '-';

            const scopedId = id => id.startsWith(prefix) ? id : prefix + id;
            const missing = (this.$missingPanels ??= new WeakMap());
            const inactive = (this.$inactivePanels ??= new WeakSet());
            const managedLabels = (this.$panelLabels ??= new WeakMap());

            const findPanel = (tab, panels) => {
                const id = tab.getAttribute('aria-controls') ?? missing.get(tab);
                if (!id) {
                    return null;
                }

                const matches = panels.filter(panel => panel.id && scopedId(panel.id) === scopedId(id));
                return matches.length === 1 ? matches[0] : null;
            };

            const hasAvailablePanel = (tab, panels) => {
                const panel = findPanel(tab, panels);
                return panel && !panel.hidden && (!panel.inert || inactive.has(panel));
            };

            const available = (tab, panels) => hasAvailablePanel(tab, panels) && isAvailable(tab);

            const syncTabStop = () => {
                const tabs = getTabs();
                const panels = getPanels();
                const selected = tabs.find(tab => tab.getAttribute('aria-selected') === 'true');
                const focused = tabs.find(tab => tab.ownerDocument.activeElement === tab);

                // A child template can block the selected tab without changing the active panel.
                const entry = selected && available(selected, panels)
                    ? selected
                    : tabs.find(tab => available(tab, panels));

                for (const tab of tabs) {
                    const tabIndex = tab === entry ? 0 : -1;
                    if (tab.tabIndex !== tabIndex) {
                        tab.tabIndex = tabIndex;
                    }
                }

                if (
                    entry &&
                    focused &&
                    entry !== focused &&
                    (focused === selected || !hasAvailablePanel(focused, panels))
                ) {
                    entry.focus();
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

                const panels = getPanels();
                const labels = new Map();

                for (const tab of getTabs()) {
                    const panel = findPanel(tab, panels);
                    const controls = tab.getAttribute('aria-controls');

                    if (!panel) {
                        if (controls) {
                            missing.set(tab, controls);
                            tab.removeAttribute('aria-controls');
                        }
                        continue;
                    }

                    if (!tab.id.startsWith(prefix)) {
                        tab.id = scopedId(tab.id);
                    }
                    if (!panel.id.startsWith(prefix)) {
                        panel.id = scopedId(panel.id);
                    }
                    if (controls !== panel.id) {
                        tab.setAttribute('aria-controls', panel.id);
                    }
                    missing.delete(tab);
                    labels.set(panel, tab.id);
                }

                const selected = syncTabStop();
                for (const panel of panels) {
                    const label = labels.get(panel);
                    const current = panel.getAttribute('aria-labelledby');
                    if (label && (!current || current === managedLabels.get(panel) || scopedId(current) === label)) {
                        if (current !== label) {
                            panel.setAttribute('aria-labelledby', label);
                        }
                        managedLabels.set(panel, label);
                    } else if (!label && current && current === managedLabels.get(panel)) {
                        panel.removeAttribute('aria-labelledby');
                        managedLabels.delete(panel);
                    }

                    const active = Boolean(selected && label === selected.id && !panel.hidden);
                    if (active && inactive.delete(panel)) {
                        panel.inert = false;
                    } else if (!active && !panel.inert) {
                        panel.inert = true;
                        inactive.add(panel);
                    }
                    panel.tabIndex = active && !panel.inert ? 0 : -1;
                    panel.setAttribute('aria-hidden', String(!active || Boolean(panel.inert)));
                    panel.classList.toggle('hide', !active);
                }
            };

            const attributeFilter = [
                'aria-selected',
                'aria-controls',
                'id',
                'disabled',
                'hidden',
                'open',
                'inert',
                'aria-disabled',
                'aria-hidden',
                'class',
                'style'
            ];
            this.$observer = new MutationObserver(changes => {
                // Ignore changes inside editorial content and nested controls.
                if (changes.some(({target}) =>
                    target === sheets || target.parentElement === sheets || !sheets.contains(target)
                )) {
                    sync();
                }
            });

            // Ancestors can block the whole product. Only watch descendants inside the tab list.
            for (let node = list; node; node = node.parentElement) {
                this.$observer.observe(node, {
                    attributes: true,
                    attributeFilter,
                    childList: node === list || node === parent,
                    subtree: node === list
                });
            }

            this.$observer.observe(sheets, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['id', 'hidden', 'inert', 'aria-labelledby']
            });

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

                const start = event.target;
                let attempted;
                for (let remaining = tabs.length; remaining > 0; remaining--) {
                    index = (index + step + tabs.length) % tabs.length;
                    const target = tabs[index];
                    if (!available(target, getPanels())) {
                        continue;
                    }

                    const before = target.ownerDocument.activeElement;
                    attempted = target;
                    target.focus();
                    const focused = target.ownerDocument.activeElement;

                    // A child template may redirect focus outside the tab list.
                    if (focused !== target && focused !== before && focused !== target.ownerDocument.body) {
                        return;
                    }

                    if (focused !== target || !getTabs().includes(target) || !available(target, getPanels())) {
                        continue;
                    }

                    if (target.getAttribute('aria-selected') !== 'true') {
                        target.click();
                    }
                    return;
                }

                const focused = start.ownerDocument.activeElement;
                if (
                    attempted &&
                    (focused === attempted || focused === start.ownerDocument.body) &&
                    getTabs().includes(start) &&
                    isAvailable(start)
                ) {
                    start.focus();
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
