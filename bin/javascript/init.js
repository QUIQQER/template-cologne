window.addEvent('domready', function() {
    'use strict';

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

    require([
        'qui/QUI',
        'qui/utils/System',
        'package/quiqqer/template-cologne/bin/javascript/Motion'
    ], function(QUI, QUISystemUtils, Motion) {

        // change default loader
        QUI.setAttribute('control-loader-type', 'fa-circle-o-notch');

        initMobileMenu();

        if (QUISystemUtils.iOSversion()) {
            document.body.classList.add('iosFix');
        }

        let revealCategoryTarget;
        if (document.body.hasClass('type-quiqqer-products-types-category')) {
            revealCategoryTarget = initExpandCategoryContent();
            setSidebarPosition();
        }

        /**
         * toTop button
         */
        // Child footers predating data-name have only the .toTop class.
        const toTop = document.querySelector('a[data-name="toTop"][href="#top"]') ||
            document.querySelector('a.toTop[href="#top"]');
        if (toTop) {
            let buttonVisible;

            function updateToTop() {
                const visible = QUI.getScroll().y > 300;
                if (buttonVisible === visible) {
                    return;
                }

                buttonVisible = visible;
                if (!visible && document.activeElement === toTop) {
                    toTop.blur();
                }
                toTop.classList.toggle('toTop__show', visible);
                toTop.setAttribute('aria-hidden', String(!visible));
                if (visible) {
                    toTop.removeAttribute('tabindex');
                } else {
                    toTop.setAttribute('tabindex', '-1');
                }
            }

            updateToTop();
            QUI.addEvent('scroll', updateToTop);
            toTop.addEventListener('click', function(event) {
                const target = toTop.getAttribute('target');
                if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey ||
                    event.altKey ||
                    toTop.getAttribute('data-qui-disableTemplateScroll') === '1' ||
                    toTop.hasAttribute('download') ||
                    (target && target.toLowerCase() !== '_self')
                ) {
                    return;
                }

                event.preventDefault();
                Motion.scroll(window, 0);
            });
        }

        const Header = document.getElement('.cologne-header');
        initScrollToAnchor(document.querySelector('[data-name="main-menu"]') || Header, revealCategoryTarget);


        /**
         * Sticky menu
         * @type {boolean}
         */
        const Menu = document.getElement('.cologne-header');
        const TopBar = document.getElement('.topbar');
        const accountButton = TopBar?.querySelector('[data-name="account"][aria-haspopup="menu"]');

        function closeAccountMenu() {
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
        if (document.getElement('.cologne-header-control-basket')) {
            initBasket();
        }

        // region functions

        /**
         * Init menu
         */
        function initMenu(Menu, TopBar)
        {
            let showMenuFrom = TopBar ? TopBar.getSize().y : 0;
            let isMenuSticky = false;
            const search = TopBar?.querySelector('[data-name="productSearch"]');
            const form = (search ?? TopBar)?.querySelector('[data-name="suggestForm"]');
            const input = form?.querySelector('[data-name="suggestInput"]');
            const action = form?.querySelector('[data-name="suggestButton"]');
            let trigger = Menu.querySelector('[data-name="searchTrigger"]');
            const MenuWrapper = document.querySelector('.cologne-header-menu-wrapper');
            const menuPos = MenuWrapper ? MenuWrapper.offsetTop : 0;

            if (SHOW_MENU_AFTER_SCROLL_POS && SHOW_MENU_AFTER_SCROLL_POS.toInt() > 0) {
                showMenuFrom = SHOW_MENU_AFTER_SCROLL_POS.toInt();
            }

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
            if (hasSearch) {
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
                if (smooth && Motion.allowed()) {
                    Menu.style.position = 'fixed';
                    Menu.style.transform = 'translateY(-150px)';

                    Motion.animate(Menu, {
                        transform: 'translateY(0)'
                    });
                }

                Menu.addClass('cologne-header-fixed');
                closeAccountMenu();
                document.body.addClass('header-fixed');
                isMenuSticky = true;

                if (hasSearch) {
                    trigger.hidden = false;

                    if (form.contains(document.activeElement)) {
                        trigger.focus({preventScroll: true});
                    }
                }
            }

            /**
             * Set menu position to initial
             */
            const removeMenuFixed = function(focusSearch = false) {
                Motion.cancel(Menu);
                Menu.removeClass('cologne-header-fixed');
                Menu.setStyle('position', null);
                document.body.removeClass('header-fixed');
                isMenuSticky = false;

                if (hasSearch) {
                    if (focusSearch || document.activeElement === trigger) {
                        const target = QUI.getWindowSize().x < 768 ? action : input;
                        target.focus();
                    }

                    trigger.hidden = true;
                }
            };

            // check on page load if menu should stick to the top
            // delay 500ms for performance reasons on page load
            setTimeout(() => {
                if (QUI.getScroll().y > showMenuFrom) {
                    if (isMenuSticky) {
                        return;
                    }

                    let showMenuSmooth = false;

                    if (MenuWrapper && QUI.getScroll().y > MenuWrapper.offsetHeight + MenuWrapper.offsetTop) {
                        showMenuSmooth = true;
                    }

                    setMenuFixed(showMenuSmooth);
                }
            }, 500);

            QUI.addEvent('scroll', function() {
                if (QUI.getScroll().y > showMenuFrom) {
                    if (isMenuSticky) {
                        return;
                    }

                    setMenuFixed(SHOW_MENU_SMOOTH);
                    return;
                }

                if (!isMenuSticky) {
                    return;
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
            });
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

        function initBasket()
        {
            if (isOrderPage()) {
                return;
            }

            require([
                'package/quiqqer/order/bin/frontend/controls/basket/Button'
            ], function(Basket) {
                if (isOrderPage()) {
                    return;
                }

                new Basket({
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

                            document.getElement('.cologne-header-control-basket').set('html', '');
                        },
                        /**
                         * onShowBasketBegin event
                         *
                         * @param Basket
                         * @param pos - position of popup basket
                         * @param height - height of basket button
                         */
                        showBasketBegin: function(Basket, pos, height) {

                            // move basket popup from bottom of the page to header
                            // it's better to manage for sticky header
                            Header.getElement('.cologne-header-control').adopt(Basket.$BasketContainer);

                            const headerHeight = Header.getSize().y;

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
                }).inject(document.getElement('.cologne-header-control-basket'));
            });
        }

        /**
         * Menu mobile
         *
         * In mobile resolution (less than MENU_BREAK_POINT, default 767) opens category menu button
         * the mobile navigation instead category navigation.
         */
        function initMobileMenu()
        {
            if (QUI.getWindowSize().x > MENU_BREAK_POINT) {
                return;
            }

            let OpenCategoryBtn = document.getElement('.shop-category-menu-button'),
                MenuElm = document.getElement('[data-qui="package/quiqqer/menu/bin/SlideOut"]');

            if (!MenuElm) {
                MenuElm = document.getElement('[data-qui="package/quiqqer/menu/bin/SlideoutAdvanced"]');
            }

            if (!MenuElm) {
                console.debug('Neither SlideOut nor SlideoutAdvanced found.');
                return;
            }

            if (!OpenCategoryBtn) {
                console.debug('Open Category Button ".shop-category-menu-button" not found.');
                return;
            }

            require(['utils/Controls'], function(Controls) {
                Controls.getControlByElement(MenuElm).then(function(MenuControl) {
                    OpenCategoryBtn.removeEvents('click');
                    OpenCategoryBtn.addEvent('click', function() {
                        MenuControl.toggle();
                    });
                });
            });
        }

        /**
         * Show content of category site after click on button
         */
        function initExpandCategoryContent()
        {
            const ButtonContainer = document.getElement('.quiqqer-category-content-button');
            const Wrapper = document.getElement('.quiqqer-category-content-inner');
            const Body = document.getElement('.quiqqer-category-content-inner-body');
            const Bg = document.getElement('.quiqqer-category-content-inner-body__bg');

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
            const Sidebar = document.getElement('.quiqqer-product-sidebar');

            if (!Sidebar) {
                return;
            }

            const sidebarHeight = Sidebar.getSize().y;
            const windowHeight = QUI.getWindowSize().y;

            if (sidebarHeight > windowHeight - 60) {
                Sidebar.setStyle('position', 'initial');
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

            // A child const can follow the head script. Preserve an explicit window override.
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

    });
});
