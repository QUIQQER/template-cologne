(() => {
    'use strict';

    // A child template can include the parent script again.
    const started = Symbol.for('quiqqer/template-cologne/contentTables');
    if (document[started]) {
        return;
    }
    document[started] = true;

    const bindings = new WeakMap();
    const wrapperBindings = new WeakMap();
    const generatedWrappers = new WeakSet();
    const scrollClass = 'template-table-scroll';
    const maskTolerance = 1;
    // The visibility helpers in style.css can change scrollWidth without resizing either observed box.
    const desktop = window.ResizeObserver ? window.matchMedia?.('(min-width: 768px)') : null;

    function isControl(node) {
        return node.hasAttribute('data-brickid') ||
            node.classList.contains('quiqqer-brick-footer') ||
            node.hasAttribute('data-qui');
    }

    function isEditorialTable(table) {
        if (
            table.classList.contains('no-table-scroll') ||
            table.getAttribute('data-qui-disable-table-scroll') === '1' ||
            table.classList.contains('articles-article') ||
            table.classList.contains('articles-sum') ||
            table.classList.contains('product-data-more-details-table') ||
            Array.from(table.classList).some(name => name.startsWith('quiqqer-order-'))
        ) {
            return false;
        }

        // Allow a direct scroll wrapper to be reused, never nest a second one.
        let inField = false;

        for (let node = table; node; node = node.parentElement) {
            if (
                (node !== table.parentElement && node.classList.contains(scrollClass)) ||
                (node !== table && node.tagName === 'TABLE')
            ) {
                return false;
            }

            if (node !== table && node.classList.contains('default-content')) {
                inField = true;
            }

            if (!inField && isControl(node)) {
                return false;
            }
        }

        return inField;
    }

    function setupTable(table) {
        let wrapper = table.parentElement;

        if (!wrapper.classList.contains(scrollClass)) {
            wrapper = document.createElement('div');
            wrapper.className = scrollClass;
            generatedWrappers.add(wrapper);
            table.before(wrapper);
            moveTable(table, wrapper);
        }

        let binding = wrapperBindings.get(wrapper);
        if (!binding) {
            binding = bindWrapper(wrapper);
            wrapperBindings.set(wrapper, binding);
        }

        binding.add(table);
        bindings.set(table, binding);

        return wrapper;
    }

    // Keep generated wrappers that a child template has customized.
    function isPlainWrapper(wrapper) {
        return generatedWrappers.has(wrapper) &&
            wrapper.className === scrollClass &&
            wrapper.getAttributeNames().length === 1;
    }

    function bindWrapper(wrapper) {
        const tables = new Set();
        let automatic = !wrapper.hasAttribute('tabindex');
        let lastTabIndex = null;

        // A child can take over even by writing the current value again.
        const tabIndexObserver = automatic && typeof MutationObserver !== 'undefined'
            ? new MutationObserver(releaseTabIndex)
            : null;
        tabIndexObserver?.observe(wrapper, {attributes: true, attributeFilter: ['tabindex']});

        function releaseTabIndex() {
            automatic = false;
            tabIndexObserver?.disconnect();
        }

        function ownsTabIndex() {
            if (!automatic) {
                return false;
            }

            // Resize or teardown can run before the child's mutation is delivered.
            if (
                tabIndexObserver?.takeRecords().length ||
                wrapper.getAttribute('tabindex') !== lastTabIndex
            ) {
                releaseTabIndex();
                return false;
            }
            return true;
        }

        const updateScroll = () => {
            const overflow = wrapper.scrollWidth - wrapper.clientWidth;
            // RTL scrollLeft runs from zero at the right edge to negative values.
            const rtl = getComputedStyle(wrapper).direction === 'rtl';
            const left = rtl ? overflow + wrapper.scrollLeft : wrapper.scrollLeft;
            const showMask = overflow > maskTolerance;
            wrapper.toggleAttribute('data-table-scroll-left', showMask && left > maskTolerance);
            wrapper.toggleAttribute('data-table-scroll-right', showMask && overflow - left > maskTolerance);

            const next = overflow > 0 ? 0 : -1;
            if (lastTabIndex !== String(next) && ownsTabIndex()) {
                wrapper.tabIndex = next;
                lastTabIndex = String(next);

                // Only the first record is ours. A custom element may react synchronously.
                if (tabIndexObserver?.takeRecords().length > 1) {
                    releaseTabIndex();
                }
            }
        };

        // Image loads do not bubble and can change scrollWidth without resizing either observed box.
        function onImageLoad(event) {
            if (event.target.tagName === 'IMG') {
                updateScroll();
            }
        }

        wrapper.addEventListener('load', onImageLoad, {capture: true});
        wrapper.addEventListener('scroll', updateScroll, {passive: true});
        // A font swap can change text overflow while both observed boxes keep their size.
        document.fonts?.addEventListener?.('loadingdone', updateScroll);
        const observer = window.ResizeObserver ? new ResizeObserver(updateScroll) : null;
        observer?.observe(wrapper);
        if (desktop?.addEventListener) {
            desktop.addEventListener('change', updateScroll);
        } else if (desktop?.addListener) {
            desktop.addListener(updateScroll);
        } else {
            window.addEventListener('resize', updateScroll);
        }

        return {
            wrapper,
            updateScroll,
            add(table) {
                tables.add(table);
                observer?.observe(table);
            },
            remove(table) {
                tables.delete(table);
                if (tables.size) {
                    observer?.unobserve(table);
                    return;
                }

                observer?.disconnect();
                if (desktop?.addEventListener) {
                    desktop.removeEventListener('change', updateScroll);
                } else if (desktop?.addListener) {
                    desktop.removeListener(updateScroll);
                } else {
                    window.removeEventListener('resize', updateScroll);
                }
                wrapper.removeEventListener('load', onImageLoad, {capture: true});
                wrapper.removeEventListener('scroll', updateScroll);
                document.fonts?.removeEventListener?.('loadingdone', updateScroll);
                wrapper.removeAttribute('data-table-scroll-left');
                wrapper.removeAttribute('data-table-scroll-right');
                wrapperBindings.delete(wrapper);

                if (ownsTabIndex()) {
                    releaseTabIndex();
                    wrapper.removeAttribute('tabindex');
                }
            }
        };
    }

    // Stored tables and fields from other packages have no data-name hook.
    function collectTables(nodes, tables) {
        for (const node of nodes) {
            if (node.nodeType !== 1) {
                continue;
            }

            if (node.tagName === 'TABLE') {
                tables.add(node);
            }
            for (const table of node.getElementsByTagName('table')) {
                tables.add(table);
            }
        }
    }

    function collectBoundaryTables({target, attributeName, oldValue}, checked, tables) {
        // Only the first oldValue per element and attribute predates the entire batch.
        const targets = checked[attributeName] ??= new Set();
        if (targets.has(target)) {
            return;
        }
        targets.add(target);

        const isField = target.classList.contains('default-content');
        if (attributeName === 'class') {
            const previous = (oldValue ?? '').split(/[\t\n\f\r ]+/);
            const changed = name => previous.includes(name) !== target.classList.contains(name);

            // A replacement panel can first be measured while Products keeps it hidden.
            const revealedPanel = !window.ResizeObserver &&
                previous.includes('hide') &&
                !target.classList.contains('hide') &&
                target.getAttribute('data-name') === 'panel';
            if (changed(scrollClass) || revealedPanel) {
                // Both changes can affect nested editorial fields.
                collectTables([target], tables);
            } else if (
                previous.includes('default-content') !== isField ||
                (!isField && changed('quiqqer-brick-footer'))
            ) {
                collectFieldTables(target, tables);
            }
            return;
        }

        if (
            !isField &&
            attributeName !== 'data-qui-disable-table-scroll' &&
            (oldValue !== null) !== target.hasAttribute(attributeName)
        ) {
            collectFieldTables(target, tables);
        }
    }

    function collectFieldTables(root, tables) {
        // A closer field or control already determines ownership.
        for (const table of root.getElementsByTagName('table')) {
            let node = table.parentElement;
            while (
                node !== root &&
                node.tagName !== 'TABLE' &&
                !node.classList.contains('default-content') &&
                !isControl(node)
            ) {
                node = node.parentElement;
            }

            if (node === root) {
                tables.add(table);
            }
        }
    }

    function moveTable(table, parent, replacedWrapper = null) {
        if (typeof parent.moveBefore === 'function') {
            parent.moveBefore(table, replacedWrapper);

            // A custom element can take over the wrapper during the move.
            if (
                replacedWrapper &&
                !replacedWrapper.hasChildNodes() &&
                isPlainWrapper(replacedWrapper)
            ) {
                replacedWrapper.remove();
            }
            return;
        }

        const active = document.activeElement;
        const focused = table.contains(active) ? active : null;
        if (replacedWrapper) {
            replacedWrapper.replaceWith(table);
        } else {
            parent.appendChild(table);
        }

        // Only restore when body is the fallback, not an explicit blur handler target.
        if (
            focused &&
            document.activeElement === document.body &&
            !document.body.matches(':focus') &&
            table.contains(focused) &&
            document.body.contains(table)
        ) {
            focused.focus({preventScroll: true});
        }
    }

    function syncTables(tables, wrappers = new Set()) {
        const pending = [];

        // Release old bindings before a replacement table reuses the same wrapper.
        for (const table of tables) {
            const binding = bindings.get(table);
            const parent = table.parentElement;
            const connected = document.body.contains(table);
            const eligible = connected && isEditorialTable(table);

            if (binding) {
                wrappers.add(binding.wrapper);
                if (
                    eligible &&
                    parent === binding.wrapper &&
                    parent.classList.contains(scrollClass)
                ) {
                    continue;
                }
                binding.remove(table);
                bindings.delete(table);
            }

            if (eligible) {
                pending.push(table);
            } else if (connected && generatedWrappers.has(parent)) {
                wrappers.add(parent);
            }
        }

        for (const table of pending) {
            wrappers.add(setupTable(table));
        }

        // Measure each scroll area once after all table replacements in this batch.
        for (const wrapper of wrappers) {
            const binding = wrapperBindings.get(wrapper);
            if (binding) {
                binding.updateScroll();
                continue;
            }

            // A sibling may have kept the wrapper in use until the last removal.
            if (!isPlainWrapper(wrapper) || !document.body.contains(wrapper)) {
                continue;
            }

            const table = wrapper.childNodes[0];
            if (!table) {
                wrapper.remove();
            } else if (
                wrapper.childNodes.length === 1 &&
                table.tagName === 'TABLE' &&
                !isEditorialTable(table)
            ) {
                moveTable(table, wrapper.parentElement, wrapper);
            }
        }
    }

    syncTables(document.body.getElementsByTagName('table'));

    if (typeof MutationObserver !== 'undefined') {
        const hiddenDisplay = /(?:^|;)\s*display\s*:\s*none\s*(?:;|$)/i;
        const observer = new MutationObserver(records => {
            const tables = new Set();
            const wrappers = new Set();
            const checked = Object.create(null);
            for (const record of records) {
                // A loaded image can change width without another load event.
                if (record.attributeName === 'width' && record.target.tagName !== 'IMG') {
                    continue;
                }

                // Legacy Products panels switch display before animating opacity and position.
                if (
                    record.attributeName === 'style' &&
                    !window.ResizeObserver &&
                    record.target.getAttribute('role') === 'tabpanel' &&
                    hiddenDisplay.test(record.oldValue) &&
                    !hiddenDisplay.test(record.target.getAttribute('style'))
                ) {
                    collectTables([record.target], tables);
                }

                const measureOnly = record.attributeName === 'style' || record.attributeName === 'width';
                if (record.type === 'attributes' && !measureOnly) {
                    const visibilityChange = record.attributeName === 'hidden' || record.attributeName === 'open';
                    if (visibilityChange) {
                        if (record.attributeName === 'open' && record.target.tagName !== 'DETAILS') {
                            continue;
                        }
                        if (!window.ResizeObserver) {
                            collectTables([record.target], tables);
                        }
                    } else if (record.attributeName === 'dir') {
                        // At scrollLeft = 0 an inherited direction change can swap edges without a resize.
                        collectTables([record.target], tables);
                    } else if (record.target.tagName === 'TABLE') {
                        tables.add(record.target);
                    } else {
                        collectBoundaryTables(record, checked, tables);
                    }
                    // Inside a wrapper, scrollWidth can change without resizing either observed box.
                    if (record.attributeName !== 'class' && !visibilityChange) {
                        continue;
                    }
                }

                // Cell edits and content beside a table can change scrollWidth without a resize.
                for (let node = record.target; node; node = node.parentElement) {
                    if (wrapperBindings.has(node)) {
                        wrappers.add(node);
                        break;
                    }
                }

                if (record.type === 'childList') {
                    collectTables(record.removedNodes, tables);
                    collectTables(record.addedNodes, tables);
                    if (record.removedNodes.length && generatedWrappers.has(record.target)) {
                        wrappers.add(record.target);
                    }
                }
            }
            syncTables(tables, wrappers);
        });
        observer.observe(document.documentElement, {
            attributes: true,
            attributeOldValue: true,
            attributeFilter: ['dir', 'class', 'hidden']
        });

        observer.observe(document.body, {
            childList: true,
            characterData: true,
            subtree: true,
            attributes: true,
            attributeOldValue: true,
            attributeFilter: [
                'class',
                'data-qui-disable-table-scroll',
                'data-qui',
                'data-brickid',
                'dir',
                'open',
                'hidden',
                'style',
                'width'
            ]
        });
    }
})();
