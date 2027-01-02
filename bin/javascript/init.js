(() => {
    'use strict';

    // A child footer may include the parent script a second time.
    const started = Symbol.for('quiqqer/template-cologne/init');
    const site = globalThis.QUIQQER_SITE;
    const previous = document[started];
    if (previous && previous.id === site?.id && previous.type === site?.type) {
        return;
    }
    previous?.releaseBasket?.();
    const startup = {id: site?.id, type: site?.type};
    document[started] = startup;

    const initialHash = window.location.hash;
    const inputEvents = ['pointerdown', 'wheel', 'keydown', 'hashchange', 'popstate'];
    let initialScrollCancelled = false;

    function cancelInitialScroll() {
        initialScrollCancelled = true;
        for (const name of inputEvents) {
            window.removeEventListener(name, cancelInitialScroll, true);
        }
    }

    // Observe input while QUI loads and until the first frame after load.
    if (initialHash && initialHash !== '#top') {
        for (const name of inputEvents) {
            window.addEventListener(name, cancelInitialScroll, {capture: true, passive: true});
        }
    }

    function startupFailed(error) {
        cancelInitialScroll();
        delete document[started];
        console.error('Cologne initialization failed', error);
    }

    function start() {
        if (typeof whenQuiLoaded === 'function') {
            whenQuiLoaded().then(loadModules, startupFailed);
            return;
        }

        if (typeof require !== 'function') {
            if (document.readyState !== 'complete') {
                window.addEventListener('load', start, {once: true});
            } else {
                startupFailed(new Error('RequireJS is unavailable'));
            }
            return;
        }

        // Older headers expose the locale modules directly.
        const files = Array.isArray(window.QUIQQER_LOCALE) ? window.QUIQQER_LOCALE : [];
        require(['Locale', ...files], loadModules, startupFailed);
    }

    function loadModules() {
        require([
            'qui/QUI',
            'qui/utils/System',
            'package/quiqqer/template-cologne/bin/javascript/Motion'
        ], initialize, startupFailed);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start, {once: true});
    } else {
        start();
    }

    function initialize(QUI, QUISystemUtils, Motion) {
        // change default loader
        QUI.setAttribute('control-loader-type', 'fa-circle-o-notch');

        initMobileMenu();

        if (QUISystemUtils.iOSversion()) {
            document.body.classList.add('iosFix');
        }

        let revealCategoryTarget;
        if (document.body.classList.contains('type-quiqqer-products-types-category')) {
            revealCategoryTarget = initExpandCategoryContent();
            setSidebarPosition();
        }

        const Header = document.querySelector('.cologne-header');

        /**
         * toTop button
         */
        // Child footers predating data-name have only the .toTop class.
        const toTop = document.querySelector('a[data-name="toTop"][href="#top"]') ||
            document.querySelector('a.toTop[href="#top"]');
        const toTopBar = document.querySelector('a[data-name="toTopBar"][href="#top"]');
        if (toTop) {
            let buttonVisible;

            function isBarVisible() {
                const bar = toTopBar?.getBoundingClientRect();
                if (!bar || bar.top >= window.innerHeight || bar.bottom <= 0 ||
                    Math.min(bar.right, window.innerWidth) <= Math.max(bar.left, 0)) {
                    return false;
                }

                const covered = Header?.classList.contains('cologne-header-fixed')
                    ? Header.getBoundingClientRect().bottom
                    : 0;
                const style = getComputedStyle(toTopBar);
                return Math.min(bar.bottom, window.innerHeight) > Math.max(bar.top, covered, 0) &&
                    style.visibility === 'visible' && style.pointerEvents !== 'none' &&
                    !toTopBar.closest('[inert], [aria-hidden="true"]') &&
                    toTopBar.checkVisibility?.({opacityProperty: true}) !== false;
            }

            function updateToTop() {
                const barVisible = isBarVisible();
                const visible = QUI.getScroll().y > 300 && !barVisible;
                if (buttonVisible === visible) {
                    return;
                }

                buttonVisible = visible;
                if (!visible && document.activeElement === toTop) {
                    if (barVisible) {
                        toTopBar.focus({preventScroll: true});
                    } else {
                        toTop.blur();
                    }
                }
                toTop.classList.toggle('toTop__show', visible);
                toTop.setAttribute('aria-hidden', String(!visible));
                if (visible) {
                    toTop.removeAttribute('tabindex');
                    if (toTopBar && document.activeElement === toTopBar) {
                        toTop.focus({preventScroll: true});
                    }
                } else {
                    toTop.setAttribute('tabindex', '-1');
                }
            }

            updateToTop();
            QUI.addEvent('scroll', updateToTop);
            window.addEventListener('resize', updateToTop);
            window.addEventListener('pageshow', updateToTop);
            if (toTopBar && window.IntersectionObserver) {
                new window.IntersectionObserver(updateToTop).observe(toTopBar);
            }
        }

        function scrollToTop(event) {
            const link = event.currentTarget;
            const target = link.getAttribute('target');
            if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.altKey ||
                link.getAttribute('data-qui-disableTemplateScroll') === '1' ||
                link.hasAttribute('download') ||
                (target && target.toLowerCase() !== '_self')
            ) {
                return;
            }
            event.preventDefault();
            if (document.activeElement === link) {
                focusTarget(document.body);
            }
            Motion.scroll(window, 0);
        }

        toTop?.addEventListener('click', scrollToTop);
        toTopBar?.addEventListener('click', scrollToTop);

        initScrollToAnchor(document.querySelector('[data-name="main-menu"]') || Header, revealCategoryTarget);


        /**
         * Sticky menu
         * @type {boolean}
         */
        const Menu = Header;
        const TopBar = document.querySelector('.topbar');
        const accountContainer = Menu?.querySelector('[data-name="navigation-account"]') || TopBar;
        const accountButton = accountContainer?.querySelector('[data-name="account"][aria-haspopup="menu"]');

        function closeAccountMenu(topbarOnly = false) {
            if (topbarOnly && accountButton && Menu?.contains(accountButton)) {
                return;
            }

            if (accountButton?.getAttribute('aria-expanded') === 'true') {
                accountButton.click();
            }
        }

        if (accountButton && typeof window.IntersectionObserver === 'function') {
            const observer = new IntersectionObserver(entries => {
                if (!entries[entries.length - 1].isIntersecting) {
                    closeAccountMenu();
                }
            });
            observer.observe(accountButton);
        }

        if (Menu) {
            initMenu(Menu, TopBar);
        }

        /**
         * Init basket
         */
        if (document[started] === startup) {
            initBasket(startup);
        }

        // region functions

        /**
         * Init menu
         */
        function initMenu(Menu, TopBar)
        {
            const autoHide = typeof COLOGNE_NAV_AUTO_HIDE !== 'undefined' && COLOGNE_NAV_AUTO_HIDE;
            let downPivot = QUI.getScroll().y;
            let hiddenDistance = 0;
            let anchorTimer;
            const threshold = Number(SHOW_MENU_AFTER_SCROLL_POS);
            const fromTop = typeof COLOGNE_NAV_FROM_TOP !== 'undefined' && COLOGNE_NAV_FROM_TOP;
            let isMenuSticky = false;
            const search = TopBar?.querySelector('[data-name="productSearch"]');
            const form = (search ?? TopBar)?.querySelector('[data-name="suggestForm"]');
            const input = form?.querySelector('[data-name="suggestInput"]');
            const action = form?.querySelector('[data-name="suggestButton"]');
            let trigger = Menu.querySelector('[data-name="searchTrigger"]');
            const MenuWrapper = document.querySelector('.cologne-header-menu-wrapper');

            if (search && form && !input) {
                search.hidden = true;
            } else if (search && form && !action) {
                search.classList.add('hide-on-mobile');
            }

            // Older menuSuffix copies only expose the original trigger class.
            if (!trigger) {
                trigger = Menu.querySelector('.search-button');
                if (trigger) {
                    trigger.hidden = true;
                    trigger.type = 'button';
                    trigger.style.removeProperty('opacity');
                    trigger.setAttribute('aria-label', trigger.title);
                }
            }

            const hasSearch = Boolean(trigger && input && action);
            const useIcon = hasSearch && !search?.hidden && search?.dataset?.searchMode === 'inputAndIcon';
            let iconMode = false;

            function setSearchExpanded(expanded) {
                search.hidden = !expanded;
                trigger.setAttribute('aria-expanded', String(expanded));
            }

            if (hasSearch) {
                if (useIcon) {
                    // Productsearch already supplies its own icon below 768px.
                    const mobile = window.matchMedia('(max-width: 767px)');
                    const updateSearchMode = () => {
                        iconMode = !mobile.matches;
                        if (iconMode) {
                            trigger.hidden = false;
                            if (form.contains(document.activeElement)) {
                                trigger.focus({preventScroll: true});
                            }
                            setSearchExpanded(false);
                            return;
                        }

                        search.hidden = false;
                        trigger.removeAttribute('aria-expanded');
                        if (!isMenuSticky && document.activeElement === trigger) {
                            action.focus({preventScroll: true});
                        }
                        trigger.hidden = !isMenuSticky;
                    };

                    updateSearchMode();
                    mobile.addEventListener('change', updateSearchMode);
                    search.addEventListener('keydown', event => {
                        if (iconMode && event.key === 'Escape' && !event.defaultPrevented) {
                            setSearchExpanded(false);
                            trigger.focus();
                        }
                    });
                }

                trigger.addEventListener('click', () => {
                    // Match Productsearch's breakpoint, independent of the menu setting.
                    if (QUI.getWindowSize().x < 768) {
                        action.click();
                        return;
                    }

                    Motion.scroll(window, 0, false);
                    removeMenuFixed(true);
                });
            }

            /**
             * Stick menu to the top
             *
             * @param smooth {boolean} - helpful on page reload when the page is already scrolled
             */
            function setMenuFixed(smooth)
            {
                if (!autoHide && smooth && Motion.allowed()) {
                    Menu.style.position = 'fixed';
                    Menu.style.transform = 'translateY(-150px)';

                    Motion.animate(Menu, {
                        transform: 'translateY(0)'
                    });
                }

                if (autoHide) {
                    downPivot = QUI.getScroll().y;
                }
                Menu.classList.add('cologne-header-fixed');
                closeAccountMenu(true);
                document.body.classList.add('header-fixed');
                isMenuSticky = true;

                if (hasSearch) {
                    trigger.hidden = false;

                    if (form.contains(document.activeElement)) {
                        trigger.focus({preventScroll: true});
                    }

                    if (iconMode) {
                        setSearchExpanded(false);
                    }
                }
            }

            /**
             * Set menu position to initial
             */
            const removeMenuFixed = function(focusSearch = false) {
                if (autoHide) {
                    revealMenu();
                }
                Motion.cancel(Menu);
                Menu.classList.remove('cologne-header-fixed');
                Menu.style.position = '';
                Menu.style.transform = '';
                document.body.classList.remove('header-fixed');
                isMenuSticky = false;

                if (hasSearch) {
                    if (focusSearch || (!iconMode && document.activeElement === trigger)) {
                        if (iconMode) {
                            setSearchExpanded(true);
                        }

                        const target = QUI.getWindowSize().x < 768 ? action : input;
                        target.focus();
                    }

                    trigger.hidden = !iconMode;
                }
            };

            function revealMenu() {
                hiddenDistance = 0;
                Menu.removeAttribute('data-auto-hidden');
                downPivot = QUI.getScroll().y;
            }

            function holdForAnchor() {
                clearTimeout(anchorTimer);
                anchorTimer = setTimeout(() => {
                    anchorTimer = undefined;
                }, 150);
            }

            if (autoHide) {
                Menu.setAttribute('data-auto-hide', '');
                Menu.addEventListener('focusin', revealMenu);
                Menu.addEventListener('reveal-navigation', () => {
                    revealMenu();
                    holdForAnchor();
                });
                window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', revealMenu);
            }

            function updateAutoHide(position) {
                const basket = Menu.querySelector('[data-cologne-basket-popup]');
                if (anchorTimer || !Motion.allowed() || Menu.contains(document.activeElement) ||
                    Menu.querySelector('[aria-expanded="true"]') || basket?.getClientRects().length) {
                    revealMenu();
                    return;
                }

                if (position > downPivot) {
                    hiddenDistance = Math.min(
                        hiddenDistance + position - downPivot,
                        Menu.getBoundingClientRect().height
                    );
                    downPivot = position;
                    Menu.style.setProperty('--cologne-hidden-distance', hiddenDistance + 'px');
                    Menu.setAttribute('data-auto-hidden', '');
                } else if (downPivot - position > Menu.getBoundingClientRect().height / 2) {
                    revealMenu();
                }
            }

            let restoring = true;

            function updateMenu() {
                if (anchorTimer) {
                    holdForAnchor();
                }
                // Banner images can change the menu position after initialization.
                const menuPos = MenuWrapper?.offsetTop ?? TopBar?.offsetHeight ?? 0;
                const showMenuFrom = threshold > 0 || fromTop ? threshold : menuPos;

                if (QUI.getScroll().y > showMenuFrom) {
                    if (isMenuSticky) {
                        if (autoHide && !restoring) {
                            updateAutoHide(QUI.getScroll().y);
                        }
                        return;
                    }

                    setMenuFixed(!restoring && SHOW_MENU_SMOOTH);
                    return;
                }

                if (!isMenuSticky) {
                    return;
                }


                if (autoHide) {
                    revealMenu();
                }

                // set menu position back on menu initial position
                if (SET_MENU_POS_BACK_ON_INIT === true) {
                    if (QUI.getScroll().y <= menuPos) {
                        removeMenuFixed();
                    }

                    return;
                }

                // set menu position back depend on "show menu from" setting
                removeMenuFixed();
            }

            function restoreMenu() {
                restoring = true;
                Motion.cancel(Menu);
                Menu.classList.add('cologne-header-restoring');
                if (autoHide) {
                    revealMenu();
                }
                updateMenu();

                // History traversal can restore the scroll position after pageshow.
                window.requestAnimationFrame(() => {
                    updateMenu();
                    if (autoHide) {
                        downPivot = QUI.getScroll().y;
                    }
                    Menu.getBoundingClientRect();
                    Menu.classList.remove('cologne-header-restoring');
                    restoring = false;
                });
            }

            window.addEventListener('pageshow', restoreMenu);
            window.addEventListener('resize', updateMenu);
            QUI.addEvent('scroll', updateMenu);

            if (document.readyState === 'complete') {
                restoreMenu();
            } else {
                Menu.classList.add('cologne-header-restoring');
                updateMenu();
            }
        }

        /**
         * Basket
         */
        function isOrderPage() {
            return [
                'quiqqer/order:types/orderingProcess',
                'quiqqer/order:types/shoppingCart',
                'quiqqer/order-simple-checkout:types/simpleCheckout'
            ].includes(globalThis.QUIQQER_SITE?.type);
        }

        function initBasket(state = {})
        {
            let instance;
            let container;
            let headerSeen = false;
            let loading = false;
            let released = false;

            function getBasketContainer() {
                if (isOrderPage()) {
                    return null;
                }
                const header = document.querySelector('[data-name="main-menu"]') ||
                    document.querySelector('.cologne-header');
                if (!header) {
                    // Only legacy layouts without a header need the document fallback.
                    return headerSeen ? null : document.querySelector('.cologne-header-control-basket');
                }
                headerSeen = true;
                return header.querySelector('[data-name="basket"]') ||
                    header.querySelector('.cologne-header-control-basket');
            }

            function syncBasket() {
                if (released) {
                    return;
                }

                const target = getBasketContainer();
                if (instance && (target !== container || !target.contains(instance.getElm()))) {
                    instance.destroy();
                    instance = null;
                }
                if (!target || instance || loading) {
                    return;
                }

                loading = true;
                require([
                    'package/quiqqer/order/bin/frontend/controls/basket/Button',
                    'package/quiqqer/template-cologne/bin/javascript/MiniBasketRemoval'
                ], function(Basket, MiniBasketRemoval) {
                    loading = false;
                    if (released) {
                        return;
                    }
                    container = getBasketContainer();
                    if (container) {
                        instance = createBasket(Basket, MiniBasketRemoval);
                    }
                });
            }

            const observer = typeof MutationObserver === 'function' ? new MutationObserver(syncBasket) : null;
            observer?.observe(document.documentElement, {childList: true, subtree: true});
            state.releaseBasket = () => {
                released = true;
                observer?.disconnect();
                instance?.destroy();
            };
            syncBasket();

            function createBasket(Basket, MiniBasketRemoval) {
                const button = new Basket({
                    action: typeof BASKET_ACTION === 'string' ? BASKET_ACTION : 'openSmallBasket',
                    mobileAction: typeof BASKET_MOBILE_ACTION === 'string' ? BASKET_MOBILE_ACTION : 'openShoppingCart',
                    getNavigationUrl: function(mobile) {
                        return new Promise(function(resolve, reject) {
                            require([
                                'package/quiqqer/template-cologne/bin/javascript/BasketNavigation'
                            ], resolve, reject);
                        }).then(function(BasketNavigation) {
                            return BasketNavigation.getNavigationUrl(mobile);
                        });
                    },
                    events: {
                        onShowBasketEnd: basket => MiniBasketRemoval.open(basket),
                        onDestroy: function() {
                            MiniBasketRemoval.close(this);
                        },
                        onCreate: function(Basket) {
                            const BasketNode = Basket.getElm();
                            let basketStyleCss = '';

                            if (BASKET_STYLE) {
                                basketStyleCss = 'basket-style-' + BASKET_STYLE;
                            }

                            // clear default content
                            BasketNode.set('html', '');
                            BasketNode.addClass('tpl-btn ' + basketStyleCss);

                            new Element('span', {
                                'class': 'quiqqer-order-basketButton-icon-custom',
                                html: '<span class="fa fa-shopping-basket"></span>'
                            }).inject(BasketNode);

                            new Element('span', {
                                'class': 'quiqqer-order-basketButton-quantity quiqqer-order-basketButton-batch-custom',
                                html: '<span class="fa fa-spinner fa-spin"></span>'
                            }).inject(BasketNode);

                            if (BASKET_STYLE && BASKET_STYLE === 'full') {
                                new Element('span', {
                                    'class': 'quiqqer-order-basketButton-sum',
                                    html: INITIAL_BASKET_PRICE
                                }).inject(BasketNode);
                            }

                            container.replaceChildren();
                        },
                        /**
                         * onShowBasketBegin event
                         *
                         * @param Basket
                         * @param pos - position of popup basket
                         * @param height - height of basket button
                         */
                        showBasketBegin: function(Basket, pos, height) {
                            const Header = container.closest('[data-name="main-menu"]') ||
                                container.closest('.cologne-header');
                            if (!Header) {
                                return;
                            }
                            if (typeof COLOGNE_NAV_AUTO_HIDE !== 'undefined' && COLOGNE_NAV_AUTO_HIDE) {
                                Basket.$BasketContainer.setAttribute('data-cologne-basket-popup', '');
                                Header.dispatchEvent(new Event('reveal-navigation'));
                            }
                            // move basket popup from bottom of the page to header
                            // it's better to manage for sticky header
                            Header.querySelector('.cologne-header-control').append(Basket.$BasketContainer);

                            const headerHeight = Header.offsetHeight;

                            // -1px because of header bottom border
                            pos.y = headerHeight - 1;

                            // reset button height
                            // see package/quiqqer/order/bin/frontend/controls/basket/Button.showSmallBasket()
                            height.y = 0;

                            Basket.$BasketContainer.setStyles({
                                right: 0 // right margin from .cologne-header-control-basket
                            });

                            // Do not scroll the page
                            Basket.$BasketContainer.addEvent('focus', function(event) {
                                event.preventDefault();
                            });

                            Basket.$BasketContainer.setStyles({
                                border: '1px solid #ddd'
                            });
                        }
                    }
                });
                button.inject(container);
                return button;
            }
        }

        function initMobileMenu()
        {
            const Header = document.querySelector('[data-name="main-menu"]') ||
                document.querySelector('.cologne-header');
            const Button = Header?.querySelector('[data-name="menu-toggle"]') ||
                Header?.querySelector('.shop-category-menu-button');

            if (!Button) {
                return;
            }

            const width = typeof MENU_BREAK_POINT !== 'undefined' && Number(MENU_BREAK_POINT);
            const mobile = window.matchMedia('(max-width: ' + (width > 0 ? width : 767) + 'px)');
            const legacy = Button.dataset.name !== 'menu-toggle';
            const categoryLabel = Button.dataset.categoryLabel || Button.parentElement.title;
            const observed = new WeakSet();
            const actions = Header.querySelector('[data-name="nav-actions"]');
            const actionsParent = actions?.parentElement;
            const actionsNext = actions?.nextSibling;
            const account = Header.querySelector('[data-name="navigation-account"]');
            const accountParent = account?.parentElement;
            const accountNext = account?.nextSibling;
            let activeMenu;
            let mobileSlot;
            let pending;

            function addSocialLinks(slot) {
                const template = document.querySelector('[data-name="mobile-social-template"]');
                if (!template || slot.querySelector('[data-name="mobile-social"]')) {
                    return;
                }

                const bar = template.content.cloneNode(true);
                const links = bar.querySelector('[data-name="mobile-social-links"]');
                const source = template.parentElement;
                const selector = source.dataset?.name === 'topbar-social-override'
                    ? '[data-name="configured-social-link"]'
                    : '[data-name="topbar-social-link"]';
                for (const link of source.querySelectorAll(selector)) {
                    const href = link.getAttribute('href')?.trim();
                    if (href && href !== '#' && !link.id && !link.querySelector('[id]')) {
                        links.append(link.cloneNode(true));
                    }
                }

                if (links.childElementCount) {
                    slot.append(bar);
                }
            }

            function restoreActions() {
                if (!mobileSlot) {
                    return;
                }

                const focus = document.activeElement;
                const restoreFocus = !focus || focus === document.body || mobileSlot.contains(focus);
                mobileSlot = null;
                if (actions && actions.parentElement !== actionsParent) {
                    // The adjacent account may still be outside the group on mobile.
                    actionsParent.insertBefore(actions, actionsNext === account ? null : actionsNext);
                }
                if (restoreFocus && !Button.disabled) {
                    Button.focus({preventScroll: true});
                }
            }

            function positionAccount() {
                if (!account) {
                    return;
                }

                const parent = mobile.matches ? accountParent.parentElement : accountParent;
                const next = mobile.matches ? accountParent : accountNext;
                if (account.parentElement === parent) {
                    return;
                }

                const focused = account.contains(document.activeElement) ? document.activeElement : null;
                if (parent.moveBefore) {
                    parent.moveBefore(account, next);
                } else {
                    parent.insertBefore(account, next);
                    focused?.focus({preventScroll: true});
                }
            }

            function getTarget() {
                if (!mobile.matches) {
                    return document.querySelector(
                        '[data-qui="package/quiqqer/template-cologne/bin/javascript/controls/Menu/Categories"]'
                    );
                }

                return document.querySelector('[data-slideout="mobileMenu-SlideOut"]') ||
                    document.querySelector('[data-qui="package/quiqqer/menu/bin/SlideOutLazy"]') ||
                    document.querySelector('[data-qui="package/quiqqer/menu/bin/SlideOut"]') ||
                    document.querySelector('[data-qui="package/quiqqer/menu/bin/SlideoutAdvanced"]');
            }

            require(['utils/Controls', 'Locale'], function(Controls, Locale) {
                const menuLabel = Button.getAttribute('aria-label') ||
                    Locale.get('quiqqer/menu', 'frontend.megaMenu.mobileBtnOpener.text');

                function updateMenu() {
                    pending = null;
                    Button.disabled = !getTarget();
                    if (Button.tagName === 'SPAN') {
                        Button.tabIndex = Button.disabled ? -1 : 0;
                    }
                    Button.setAttribute('aria-label', mobile.matches ? menuLabel : categoryLabel || menuLabel);
                    Button.setAttribute('aria-expanded', 'false');
                    activeMenu?.close();
                    activeMenu = null;
                    // Closing can finish after the account has returned to the desktop group.
                    restoreActions();
                    positionAccount();
                }

                if (Button.tagName === 'SPAN') {
                    Button.setAttribute('role', 'button');
                    Button.addEventListener('keydown', function(event) {
                        if (!event.isComposing && (event.key === 'Enter' || event.key === ' ')) {
                            event.preventDefault();
                            if (!event.repeat) {
                                Button.click();
                            }
                        }
                    });
                }

                updateMenu();
                mobile.addEventListener('change', updateMenu);

                Button.addEventListener('click', async function(event) {
                    // Older child openers also have a direct category click listener.
                    if (legacy) {
                        event.stopImmediatePropagation();
                    }

                    const target = getTarget();
                    if (!target || pending) {
                        return;
                    }

                    const request = Symbol();
                    pending = request;
                    try {
                        const control = await Controls.getControlByElement(target);
                        if (!control || request !== pending || target !== getTarget()) {
                            return;
                        }

                        // SlideOutLazy returns the imported control after opening.
                        const opened = await control.toggle();
                        const slideout = opened?.Slideout || control.Slideout;
                        if (!slideout?.isOpen()) {
                            return;
                        }
                        if (request !== pending) {
                            slideout.close();
                            return;
                        }

                        activeMenu = slideout;
                        if (mobile.matches) {
                            const slot = document.querySelector('[data-name="mobile-nav-actions"]');
                            if (slot) {
                                mobileSlot = slot;
                                if (actions) {
                                    slot.prepend(actions);
                                }
                                addSocialLinks(slot);
                            }
                        }
                        Button.setAttribute('aria-expanded', 'true');
                        if (!observed.has(slideout)) {
                            observed.add(slideout);
                            slideout.on('close', function() {
                                if (activeMenu === slideout) {
                                    activeMenu = null;
                                    Button.setAttribute('aria-expanded', 'false');
                                    restoreActions();
                                }
                            });
                        }
                    } catch (error) {
                        console.error('Menu unavailable', error);
                    } finally {
                        if (pending === request) {
                            pending = null;
                        }
                    }
                }, legacy);
            });
        }

        /**
         * Show content of category site after click on button
         */
        function initExpandCategoryContent()
        {
            const ButtonContainer = document.querySelector('.quiqqer-category-content-button');
            const Wrapper = document.querySelector('.quiqqer-category-content-inner');
            const Body = document.querySelector('.quiqqer-category-content-inner-body');
            const Bg = document.querySelector('.quiqqer-category-content-inner-body__bg');

            if (!Wrapper) {
                return;
            }

            const Button = Body && ButtonContainer?.querySelector('button');
            let showTimer;
            function revealTarget(Target) {
                if (!Wrapper.contains(Target)) {
                    return;
                }

                clearTimeout(showTimer);
                Motion.cancel(Wrapper);
                Wrapper.style.maxHeight = '';
                if (Button) {
                    Motion.cancel(Button);
                    Motion.cancel(ButtonContainer);
                    ButtonContainer.remove();
                }

                if (Bg) {
                    Motion.cancel(Bg);
                    Bg.remove();
                }
            }

            // A child template may supply its own category action.
            if (!Button) {
                return revealTarget;
            }

            if (Body.offsetHeight <= Wrapper.offsetHeight) {
                revealTarget(Wrapper);
                return;
            }

            function showButton() {
                Button.style.display = '';

                Motion.animate(Button, {
                    opacity: 1
                }, {
                    duration: 200
                });
            }

            if (Motion.allowed()) {
                showTimer = setTimeout(showButton, 500);
            } else {
                showButton();
            }

            Button.addEventListener('click', function(event) {
                event.preventDefault();
                event.stopPropagation();
                clearTimeout(showTimer);

                Motion.animate(Wrapper, {
                    maxHeight: Body.offsetHeight + 'px'
                }, {
                    callback: function() {
                        Motion.animate(ButtonContainer, {
                            opacity: 0
                        }, {
                            duration: 200,
                            callback: function() {
                                ButtonContainer.remove();
                            }
                        });

                        if (Bg) {
                            Motion.animate(Bg, {
                                opacity: 0
                            }, {
                                duration: 200,
                                callback: function() {
                                    Bg.remove();
                                }
                            });
                        }

                        Wrapper.style.maxHeight = '';
                    }
                });
            }, {once: true});

            return revealTarget;
        }

        /**
         * Change position sticky to initial
         */
        function setSidebarPosition()
        {
            const Sidebar = document.querySelector('.quiqqer-product-sidebar');

            if (!Sidebar) {
                return;
            }

            const sidebarHeight = Sidebar.offsetHeight;
            const windowHeight = QUI.getWindowSize().y;

            if (sidebarHeight > windowHeight - 60) {
                Sidebar.style.position = 'initial';
            }
        }

        function focusTarget(Target, focusRedirected) {
            // A child can keep the SlideOut panel locked, including both footer links.
            if (typeof Target.focus !== 'function' || Target.closest?.('[inert]')) {
                return;
            }

            Target.focus({preventScroll: true});
            if (
                document.activeElement === Target ||
                Target.hasAttribute('tabindex') ||
                Target.closest?.('[inert]') ||
                focusRedirected?.()
            ) {
                return;
            }

            Target.setAttribute('tabindex', '-1');
            Target.addEventListener('blur', function() {
                if (Target.getAttribute('tabindex') === '-1') {
                    Target.removeAttribute('tabindex');
                }
            }, {once: true});
            Target.focus({preventScroll: true});
        }

        /**
         * Scroll same-page links automatically. Keep scrollToLink and data-qui-target
         * for existing controls; data-qui-offset overrides the measured menu height.
         */
        function initScrollToAnchor(Menu, revealCategoryTarget)
        {
            function getAnchorTarget(hash, selector) {
                try {
                    if (selector) {
                        return document.querySelector(selector);
                    }
                    if (!hash || hash === '#') {
                        return null;
                    }

                    const id = decodeURIComponent(hash.substring(1));
                    const exact = document.getElementById(id);
                    if (exact || !id.startsWith('go_')) {
                        return exact;
                    }
                    return document.getElementById(id.slice(3));
                } catch (error) {
                    return null;
                }
            }

            // Older parent templates published a numeric default before the child script.
            // New templates leave the offset unset so the menu is measured at navigation time.
            const usingDefault = typeof COLOGNE_DEFAULT_SCROLL_OFFSET === 'number' &&
                window.SCROLL_OFFSET === COLOGNE_DEFAULT_SCROLL_OFFSET;
            if (
                typeof SCROLL_OFFSET !== 'undefined' &&
                SCROLL_OFFSET !== null &&
                (usingDefault || window.SCROLL_OFFSET == null)
            ) {
                window.SCROLL_OFFSET = SCROLL_OFFSET;
            }

            function getOffset(Target, Link) {
                const offsets = [
                    Link ? Link.getAttribute('data-qui-offset') : null,
                    Target?.getAttribute('data-qui-offset'),
                    window.SCROLL_OFFSET
                ];

                for (const value of offsets) {
                    if (
                        typeof value !== 'number' &&
                        (typeof value !== 'string' || !value.trim())
                    ) {
                        continue;
                    }

                    const offset = Number(value);

                    if (Number.isFinite(offset) && offset >= 0) {
                        return offset;
                    }
                }

                // The expanded menu is taller than the pinned menu, so this also
                // leaves enough room when the menu shrinks during the scroll.
                const menuHeight = Menu ? Menu.getBoundingClientRect().height : 0;

                return menuHeight > 0 ? menuHeight + 20 : 0;
            }

            const closingClass = 'quiqqer-accordion-item--closing';

            function revealAccordionTarget(Target) {
                const selector = 'details[data-name="item"]';

                // pushState and repeat clicks don't fire hashchange. Use the same native
                // state as Bricks, without openFromHash's additional scrollIntoView.
                for (let item = Target.closest?.(selector); item; item = item.parentElement?.closest(selector)) {
                    const accordion = item.closest('[data-qui]');
                    if (accordion?.dataset.qui !== 'package/quiqqer/bricks/bin/Controls/Accordion') {
                        continue;
                    }

                    // Bricks clears open only at the end of the collapse animation.
                    if (item.classList?.contains(closingClass)) {
                        return item;
                    }
                    if (item.open) {
                        continue;
                    }

                    const id = accordion.dataset.quiid;
                    const control = id && QUI.Controls.getById(id);
                    const stayOpen = control
                        ? control.getAttribute('stayopen')
                        : accordion.hasAttribute('data-qui-options-stayopen');

                    if (stayOpen === false) {
                        for (const other of accordion.querySelectorAll(selector + '[open]')) {
                            if (other.closest('[data-qui]') === accordion) {
                                other.open = false;
                            }
                        }
                    }
                    item.open = true;
                }
            }

            function revealNativeDetails(Target) {
                const controls = '[data-qui], [data-brickid], .quiqqer-brick-footer';

                for (let node = Target.parentElement; node; node = node.parentElement) {
                    if (node.tagName !== 'DETAILS' || node.open) {
                        continue;
                    }

                    // A control can contain an editorial field as well as its own disclosures.
                    const owner = node.closest(controls + ', .default-content');
                    if (!owner?.matches(controls)) {
                        node.open = true;
                    }
                }
            }

            function scrollToTarget(Target, Link, smooth) {
                const closing = revealAccordionTarget(Target);
                if (closing) {
                    const events = [...inputEvents, 'click'];
                    const options = {capture: true, passive: true};
                    const observer = new MutationObserver(() => {
                        if (closing.classList.contains(closingClass)) {
                            return;
                        }

                        cancel();
                        if (Target.isConnected) {
                            scrollToTarget(Target, Link, smooth);
                        }
                    });

                    function cancel() {
                        observer.disconnect();
                        for (const name of events) {
                            window.removeEventListener(name, cancel, options);
                        }
                    }

                    observer.observe(closing, {attributes: true, attributeFilter: ['class']});
                    for (const name of events) {
                        window.addEventListener(name, cancel, options);
                    }
                    return;
                }

                revealNativeDetails(Target);
                revealCategoryTarget?.(Target);
                const top = Target.getBoundingClientRect().top + window.scrollY - getOffset(Target, Link);

                if (typeof COLOGNE_NAV_AUTO_HIDE !== 'undefined' && COLOGNE_NAV_AUTO_HIDE) {
                    Menu?.dispatchEvent(new Event('reveal-navigation'));
                }
                focusTarget(Target);
                Motion.scroll(window, Math.max(0, top), smooth);
            }

            function handleAnchor(event) {
                if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey ||
                    event.altKey
                ) {
                    return;
                }

                // The class selector is retained only for the existing opt-in API.
                const Link = event.target.closest?.('a[href], .scrollToLink');

                if (!Link || Link.getAttribute('data-qui-disableTemplateScroll') === '1') {
                    return;
                }

                let url = null;

                if (Link.matches('a[href]')) {
                    const target = Link.getAttribute('target') ||
                        document.querySelector('base[target]')?.getAttribute('target');

                    if (Link.hasAttribute('download') || (target && target.toLowerCase() !== '_self')) {
                        return;
                    }

                    try {
                        url = new URL(Link.href, document.baseURI);
                    } catch (error) {
                        return;
                    }

                    if (
                        url.origin !== window.location.origin ||
                        url.pathname !== window.location.pathname ||
                        url.search !== window.location.search
                    ) {
                        return;
                    }
                }
                const selector = Link.classList.contains('scrollToLink') && Link.getAttribute('data-qui-target');
                if (url?.hash === '#top') {
                    if (!selector) {
                        return;
                    }
                    // Legacy scrollToLink controls may use #top as a placeholder.
                    url = null;
                }

                const Target = getAnchorTarget(url?.hash, selector);
                if (!Target) {
                    return;
                }

                event.preventDefault();
                cancelInitialScroll();

                if (url && url.hash && url.hash !== window.location.hash) {
                    window.history.pushState(null, '', url.href);
                }

                scrollToTarget(Target, Link, true);
                return true;
            }

            document.addEventListener('click', handleAnchor);

            function scrollToInitialHash() {
                const navigation = performance.getEntriesByType('navigation')[0];
                const shouldScroll = !initialScrollCancelled &&
                    window.location.hash === initialHash &&
                    (!navigation || navigation.type === 'navigate');

                cancelInitialScroll();
                if (shouldScroll) {
                    const target = getAnchorTarget(initialHash);
                    if (target) {
                        scrollToTarget(target, null, false);
                    }
                }
            }

            if (initialHash && initialHash !== '#top' && !initialScrollCancelled) {
                const schedule = () => window.requestAnimationFrame(scrollToInitialHash);
                if (document.readyState === 'complete') {
                    schedule();
                } else {
                    window.addEventListener('load', schedule, {once: true});
                }
            }

            return handleAnchor;
        }

        // end region functions

    }
})();
