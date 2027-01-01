/**
 * Shared header/category-menu basket navigation, loaded and resolved on click.
 */
define('package/quiqqer/template-cologne/bin/javascript/BasketNavigation', [
    'qui/QUI',
    'Ajax',
    'Locale'
], function(QUI, QUIAjax, QUILocale) {
    'use strict';

    const pending = {mobile: null, desktop: null};

    const getNavigationUrl = function(mobile) {
        const device = mobile ? 'mobile' : 'desktop';
        if (pending[device]) {
            return pending[device];
        }

        let timer;
        pending[device] = new Promise(function(resolve, reject) {
            timer = setTimeout(() => reject(new Error('Basket navigation timed out')), 30000);
            QUIAjax.get('package_quiqqer_template-cologne_ajax_getNavigationUrl', resolve, {
                'package': 'quiqqer/template-cologne',
                mobile: mobile ? '1' : '0',
                showError: false,
                onError: reject,
                onCancel: reject
            });
        }).then(function(url) {
            if (typeof url !== 'string' || !url) {
                throw new Error('No basket destination available.');
            }

            return url;
        }).catch(function() {
            QUI.getMessageHandler().then(function(Messages) {
                Messages.addAttention(QUILocale.get('quiqqer/template-cologne', 'basket.navigation.unavailable'));
            }).catch(function(error) {
                console.error('Basket navigation message unavailable', error);
            });
            return null;
        }).finally(function() {
            clearTimeout(timer);
            pending[device] = null;
        });

        return pending[device];
    };

    return {
        getNavigationUrl: getNavigationUrl
    };
});
