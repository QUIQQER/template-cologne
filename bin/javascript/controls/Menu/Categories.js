/**
 * @module package/quiqqer/template-cologne/bin/javascript/controls/Menu/Categories
 *
 * This modul provides the functionality for slide out menu of product categories.
 *
 * @author www.pcsg.de (Michael Danielczok)
 */
define('package/quiqqer/template-cologne/bin/javascript/controls/Menu/Categories', [

    'qui/QUI',
    'qui/controls/Control',
    'Locale',
    'package/quiqqer/menu/bin/SlideOut',
    'package/quiqqer/order/bin/frontend/controls/basket/Button',
    'package/quiqqer/template-cologne/bin/javascript/MiniBasketRemoval',
    'package/quiqqer/template-cologne/bin/javascript/Motion'

], function (QUI, QUIControl, QUILocale, SlideOut, BasketBtn, MiniBasketRemoval, Motion) {
    "use strict";

    const orderSiteTypes = [
        'quiqqer/order:types/orderingProcess',
        'quiqqer/order:types/shoppingCart',
        'quiqqer/order-simple-checkout:types/simpleCheckout'
    ];

    return new Class({

        Extends: SlideOut,
        Type   : 'package/quiqqer/template-cologne/bin/javascript/controls/Menu/Categories',

        Binds: [
            '$onImport',
            '$onResize',
            '$openNextLevel',
            '$closeCurrentLevel',
            'resetMenu'
        ],

        options: {
            'menu-button'       : false, // html element(s) to open the menu
            'menu-width'        : 450,
            'show-basket-button': false
        },

        initialize: function (options) {
            this.parent(options);

            this.Wrapper        = null; // Control wrapper
            this.menuWidht      = null;
            this.animate        = false; // is the animation is still going on?
            this.FirstLevel     = null;
            this.openNextLevels = null; // button to open next menu level (depth)
            this.menuDepth      = 0; // how depth is menu opened

            this.addEvents({
                onImport: this.$onImport
            });
        },

        /**
         * event : on import
         */
        $onImport: function () {
            this.menuWidht = this.getAttribute('menu-width');

            this.parent();

            var Elm               = this.getElm(),
                self              = this,
                showBasket        = !!this.getAttribute('show-basket-button');

            const wrapper = Elm.getParent('.slideout-menu');
            this.disconnectBasket?.();
            if (this.Wrapper !== wrapper || !showBasket || orderSiteTypes.includes(globalThis.QUIQQER_SITE?.type)) {
                this.releaseBasket?.();
            }
            this.Wrapper = wrapper;

            const slideout = this.Slideout;
            const beforeOpen = () => {
                if (!showBasket || orderSiteTypes.includes(globalThis.QUIQQER_SITE?.type)) {
                    self.releaseBasket?.();
                    return;
                }
                if (self.BasketBtnContainer) {
                    if (wrapper.contains(self.BasketBtnContainer)) {
                        return;
                    }
                    self.releaseBasket();
                }

                var BasketButton = self.createBasketButton();

                if (!BasketButton.mayBeDisplayed()) {
                    BasketButton.destroy();
                    return;
                }

                self.BasketBtnContainer = new Element('div', {
                    'class': 'categories-menu-basketButtonContainer',
                    title  : QUILocale.get('quiqqer/order', 'control.basket.button.text')
                });

                self.BasketBtnContainer.inject(self.Wrapper);

                BasketButton.inject(self.BasketBtnContainer);

                self.BasketBtnContainer.addEventListener('click', function (event) {
                    const button = BasketButton.getElm();

                    if (!button.contains(event.target)) {
                        button.click();
                    }
                });

                const previousHeight = wrapper.style.height;
                wrapper.setStyle('height', 'calc(100vh - ' + self.BasketBtnContainer.getSize().y + 'px)');
                self.releaseBasket = () => {
                    BasketButton.destroy();
                    self.BasketBtnContainer.remove();
                    self.BasketBtnContainer = null;
                    wrapper.style.height = previousHeight;
                    self.releaseBasket = null;
                };
            };

            slideout.on('beforeopen', beforeOpen);
            this.disconnectBasket = () => slideout.off?.('beforeopen', beforeOpen);

            // Older child templates still rely on the direct category binding.
            const openButtons = document.getElements('.shop-category-menu-button:not([data-name="menu-toggle"])');

            if (openButtons) {
                openButtons.each(function (Button) {
                    Button.addEvent('click', self.toggle);
                });
            }

            this.Slideout.on('close', this.resetMenu);

            // first level menu
            this.FirstLevel = Elm.getElement('.categories-menu-list-level-1');

            // next level menu button
            this.openNextLevels = Elm.getElements('.categories-menu-list-entry-next');

            if (this.openNextLevels.length !== 0) {
                this.openNextLevels.each(function (OpenNextLevelButton) {

                    if (this.animate) {
                        return;
                    }

                    OpenNextLevelButton.addEvent('click', this.$openNextLevel);
                }.bind(this));
            }

            // go back button
            this.goBackButtons = Elm.getElements('.categories-menu-list-entry-backButton');

            if (this.goBackButtons.length !== 0) {
                this.goBackButtons.each(function (GoBackButton) {

                    if (this.animate) {
                        return;
                    }

                    GoBackButton.addEvent('click', this.$closeCurrentLevel);
                }.bind(this));
            }
        },

        /**
         * event : on resize
         */
        $onResize: function () {
            if (QUI.getWindowSize().x > this.menuWidht) {
                this.setAttribute('menu-width', this.menuWidht);
                return;
            }

            this.setAttribute('menu-width', QUI.getWindowSize().x);
        },

        /**
         * Open next level menu (slide)
         *
         * @param Button
         */
        $openNextLevel: function (Button) {
            this.animate   = true;
            this.menuDepth = this.menuDepth + 1;

            var self      = this,
                NextLevel = Button.target.getParent().getElement('ul'),
                offset    = 'translateX(-' + this.menuDepth * 100 + '%)';

            NextLevel.setStyle('display', 'block');

            // scroll menu to top if needed
            if (this.getElm().getPosition(this.Wrapper).y !== 0) {
                Motion.scroll(this.Wrapper, 0);
            }

            // slide to show next level
            Motion.animate(this.FirstLevel, {
                height: NextLevel.getSize().y + 'px',
                transform: offset
            }, {
                duration: 500,
                equation: 'cubic-bezier(0.77, 0, 0.175, 1)',
                callback: function () {
                    self.animate = false;
                }
            });
        },

        /**
         * Close current level menu (slide)
         *
         * @param Button
         */
        $closeCurrentLevel: function (Button) {
            this.animate   = true;
            this.menuDepth = this.menuDepth - 1;

            if (this.menuDepth < 0) {
                this.menuDepth = 0;
            }

            var self         = this,
                CurrentLevel = Button.target.getParent('ul'),
                ParentLevel  = Button.target.getParent('ul').getParent('ul'),
                offset       = 'translateX(-' + this.menuDepth * 100 + '%)';

            // Workaround to get the original height of parent level menu
            //
            // cache current height of (invisible) parent menu
            var currentHeight = ParentLevel.getSize().y;
            // remove height...
            ParentLevel.setStyle('height', '');
            // ...to get height, that the parent menu need
            var originalHeight = ParentLevel.getSize().y;
            // restore the current height
            ParentLevel.setStyle('height', currentHeight);
            // end workaround

            // slide to show previous level
            Motion.animate(this.FirstLevel, {
                height: originalHeight + 'px',
                transform: offset
            }, {
                duration: 500,
                equation: 'cubic-bezier(0.77, 0, 0.175, 1)',
                callback: function () {
                    CurrentLevel.setStyle('display', '');
                    self.animate = false;
                }
            });
        },

        /**
         * Restore menu to the initial state
         */
        resetMenu: function () {
            Motion.cancel(this.FirstLevel);
            Motion.cancel(this.Wrapper);
            this.animate = false;
            this.menuDepth = 0;

            this.getElm().getElements('ul').each(function (Menu) {
                if (Menu.hasClass('categories-menu-list-level-1')) {
                    Menu.setStyles({
                        transform: 'translateX(0)',
                        height   : ''
                    });
                    return;
                }
                Menu.hide();
            });
        },

        createBasketButton: function () {
            return new BasketBtn({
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
                showMiniBasketOnMouseOver: 0,
                events                   : {
                    onShowBasketEnd: basket => MiniBasketRemoval.open(basket),
                    onDestroy: function() {
                        MiniBasketRemoval.close(this);
                    },
                    onCreate: function (Basket) {
                        var BasketNode = Basket.getElm();

                        // clear default content
                        BasketNode.set('html', '');
                        BasketNode.addClass('category-menu-basketButton');

                        new Element('span', {
                            'class': 'category-menu-basketButton-label',
                            html   : 'Warenkorb'
                        }).inject(BasketNode);

                        new Element('span', {
                            'class': 'category-basketButton-menu-label-icon',
                            html   : '<span class="fa fa-shopping-basket"></span>'
                        }).inject(BasketNode);

                        new Element('span', {
                            'class': 'quiqqer-order-basketButton-quantity category-menu-basketButton-quantity',
                            html   : '0'
                        }).inject(BasketNode);

                        new Element('span', {
                            'class': 'quiqqer-order-basketButton-sum category-menu-basketButton-sum'
                        }).inject(BasketNode);

                    }
                }
            });
        }
    });
});

