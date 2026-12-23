window.addEvent('domready', function() {
    'use strict';

    require([
        'qui/QUI',
        'qui/utils/System',
        'package/quiqqer/template-cologne/bin/javascript/Motion'
    ], function(QUI, QUISystemUtils, Motion) {

        // change default loader
        QUI.setAttribute('control-loader-type', 'fa-circle-o-notch');

        initMobileMenu();
        initScrollToAnchor();

        if (QUISystemUtils.iOSversion()) {
            document.body.classList.add('iosFix');
        }

        if (document.body.hasClass('type-quiqqer-products-types-category')) {
            initExpandCategoryContent();
            setSidebarPosition();
        }

        /**
         * toTop button
         */
        if (document.getElements('[href=#top]')) {
            const toTop = document.getElements('[href=#top]');
            let buttonVisible = false;

            // show on load after 1s delay
            if (QUI.getScroll().y > 300) {
                toTop.addClass('toTop__show');
                buttonVisible = true;
            }

            // show button toTop after scrolling down
            QUI.addEvent('scroll', function() {
                if (QUI.getScroll().y > 300) {
                    if (!buttonVisible) {
                        toTop.addClass('toTop__show');
                        buttonVisible = true;
                    }
                    return;
                }

                if (!buttonVisible) {
                    return;
                }
                toTop.removeClass('toTop__show');
                buttonVisible = false;
            });

            // scroll to top
            toTop.addEvent('click', function(event) {
                event.stop();
                Motion.scroll(window, 0);
            });
        }

        const Header = document.getElement('.cologne-header');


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
            const SearchBtn = Menu.getElement('.search-button');
            const SearchInput = TopBar ? TopBar.getElement('.template-search input[type="search"]') : null;
            const MenuWrapper = document.querySelector('.cologne-header-menu-wrapper');
            const menuPos = MenuWrapper ? MenuWrapper.offsetTop : 0;

            if (SHOW_MENU_AFTER_SCROLL_POS && SHOW_MENU_AFTER_SCROLL_POS.toInt() > 0) {
                showMenuFrom = SHOW_MENU_AFTER_SCROLL_POS.toInt();
            }

            if (SearchBtn && SearchInput) {
                const ActionSearchBtn = document.getElement('.quiqqer-products-search-suggest-form-button');

                if (!ActionSearchBtn) {
                    return;
                }

                let clickEvent = function() {
                    Motion.scroll(window, 0, true, function() {
                        if (window.pageYOffset !== 0) {
                            return;
                        }

                        if (isMenuSticky) {
                            removeMenuFixed();
                            hideSearchBtn();
                        }
                        SearchInput.focus({preventScroll: true});
                    });
                };

                if (QUI.getWindowSize().x <= MENU_BREAK_POINT) {
                    // https://dev.quiqqer.com/quiqqer/template-cologne/-/issues/104
                    ActionSearchBtn.removeAttribute('type');

                    clickEvent = function() {
                        ActionSearchBtn.click();
                    };
                }

                SearchBtn.addEvent('click', clickEvent);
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
            }

            /**
             * Show search button
             */
            const showSearchBtn = function() {
                if (!SearchBtn) {
                    return;
                }

                Motion.animate(SearchBtn, {
                    opacity: 1,
                    transform: 'scale(1)'
                }, {
                    duration: 300,
                    equation: 'cubic-bezier(0.6, -0.4, 0.2, 2.11)'
                });
            };

            /**
             * Hide search button
             */
            const hideSearchBtn = function() {
                if (!SearchBtn) {
                    return;
                }

                if (document.activeElement === SearchBtn && SearchInput) {
                    SearchInput.focus({preventScroll: true});
                }

                Motion.animate(SearchBtn, {
                    opacity: 0,
                    transform: 'scale(0)'
                }, {
                    duration: 300
                });
            };

            /**
             * Set menu position to initial
             */
            const removeMenuFixed = function() {
                Motion.cancel(Menu);
                Menu.removeClass('cologne-header-fixed');
                Menu.setStyle('position', null);
                document.body.removeClass('header-fixed');
                isMenuSticky = false;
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
                    showSearchBtn();
                }
            }, 500);

            QUI.addEvent('scroll', function() {
                if (QUI.getScroll().y > showMenuFrom) {
                    if (isMenuSticky) {
                        return;
                    }

                    setMenuFixed(SHOW_MENU_SMOOTH);
                    showSearchBtn();
                    return;
                }

                if (!isMenuSticky) {
                    return;
                }


                // set menu position back on menu initial position
                if (SET_MENU_POS_BACK_ON_INIT === true) {
                    if (QUI.getScroll().y <= menuPos) {

                        removeMenuFixed();
                        hideSearchBtn();

                    }

                    return;
                }

                // set menu position back depend on "show menu from" setting
                removeMenuFixed();
                hideSearchBtn();
            });
        }

        /**
         * Basket
         */
        function initBasket()
        {
            if (globalThis.QUIQQER_SITE?.type === 'quiqqer/order-simple-checkout:types/simpleCheckout') {
                return;
            }

            require([
                'package/quiqqer/order/bin/frontend/controls/basket/Button'
            ], function(Basket) {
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

            if (!ButtonContainer || !Wrapper || !Body) {
                return;
            }

            const Button = ButtonContainer.getElement('button');
            const realHeight = Body.getSize().y;

            if (!Button) {
                return;
            }

            if (Wrapper.getSize().y >= realHeight) {
                // content is small, no button needed
                Wrapper.setStyle('max-height', null);
                Button.destroy();

                if (Bg) {
                    Bg.destroy();
                }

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
                setTimeout(showButton, 500);
            } else {
                showButton();
            }

            Button.addEvent('click', function(event) {
                event.stop();

                Motion.animate(Wrapper, {
                    maxHeight: realHeight + 'px'
                }, {
                    callback: function() {
                        Motion.animate(ButtonContainer, {
                            opacity: 0
                        }, {
                            duration: 200,
                            callback: function() {
                                ButtonContainer.destroy();
                            }
                        });

                        if (Bg) {
                            Motion.animate(Bg, {
                                opacity: 0
                            }, {
                                duration: 200,
                                callback: function() {
                                    Bg.destroy();
                                }
                            });
                        }

                        Wrapper.setStyle('maxHeight', null);
                    }
                });
            });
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

        /**
         * Scroll same-page links automatically. Keep scrollToLink and data-qui-target
         * for existing controls; data-qui-offset overrides the measured menu height.
         */
        function initScrollToAnchor()
        {
            const Menu = document.querySelector('[data-name="main-menu"]');
            let initialScrollCancelled = false;

            function cancelInitialScroll() {
                initialScrollCancelled = true;
            }

            function getHashTarget(hash) {
                if (!hash || hash === '#') {
                    return null;
                }

                try {
                    return document.getElementById(decodeURIComponent(hash.substring(1)));
                } catch (error) {
                    return null;
                }
            }

            function getOffset(Target, Link) {
                const offsets = [
                    Link ? Link.getAttribute('data-qui-offset') : null,
                    Target.getAttribute('data-qui-offset'),
                    window.SCROLL_OFFSET
                ];

                for (const value of offsets) {
                    if (value === null || typeof value === 'undefined' || String(value).trim() === '') {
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

            function scrollToTarget(Target, Link, smooth) {
                const top = Target.getBoundingClientRect().top + window.scrollY - getOffset(Target, Link);

                if (typeof Target.focus === 'function') {
                    Target.focus({preventScroll: true});

                    if (document.activeElement !== Target && !Target.hasAttribute('tabindex')) {
                        Target.setAttribute('tabindex', '-1');
                        Target.addEventListener('blur', function() {
                            if (Target.getAttribute('tabindex') === '-1') {
                                Target.removeAttribute('tabindex');
                            }
                        }, {once: true});
                        Target.focus({preventScroll: true});
                    }
                }

                Motion.scroll(window, Math.max(0, top), smooth);
            }

            document.addEventListener('click', function(event) {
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

                let Target = url ? getHashTarget(url.hash) : null;
                const selector = Link.getAttribute('data-qui-target');

                if (Link.classList.contains('scrollToLink') && selector) {
                    try {
                        Target = document.querySelector(selector);
                    } catch (error) {
                        return;
                    }
                }

                if (!Target) {
                    return;
                }

                event.preventDefault();
                cancelInitialScroll();

                if (url && url.hash && url.hash !== window.location.hash) {
                    window.history.pushState(null, '', url.href);
                }

                scrollToTarget(Target, Link, true);
            });

            function scrollToInitialHash() {
                for (const eventName of ['pointerdown', 'wheel', 'keydown']) {
                    window.removeEventListener(eventName, cancelInitialScroll);
                }

                const navigation = performance.getEntriesByType('navigation')[0];

                // Reload and back/forward navigation keep the browser's saved position.
                if (initialScrollCancelled || (navigation && navigation.type !== 'navigate')) {
                    return;
                }

                const Target = getHashTarget(window.location.hash);

                if (Target) {
                    window.requestAnimationFrame(function() {
                        if (!initialScrollCancelled) {
                            scrollToTarget(Target, null, false);
                        }
                    });
                }
            }

            if (!window.location.hash) {
                return;
            }

            if (document.readyState === 'complete') {
                scrollToInitialHash();
            } else {
                for (const eventName of ['pointerdown', 'wheel', 'keydown']) {
                    window.addEventListener(eventName, cancelInitialScroll, {passive: true, once: true});
                }

                window.addEventListener('load', scrollToInitialHash, {once: true});
            }
        }

        // end region functions

    });
});
