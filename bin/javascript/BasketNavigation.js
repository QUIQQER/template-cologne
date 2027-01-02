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

    function isValidDestination(destination, target) {
        if (target.protocol !== 'https:' && target.protocol !== 'http:') {
            return false;
        }

        // Check explicit hosts before URL normalization hides empty ports or shortened IPv4 addresses.
        const authority = destination.match(/^(?:https?:)?\/\/([^/?#]*)/i);
        if (!authority) {
            return !/^[^/?#]*:/.test(destination);
        }

        if (
            !authority[1] ||
            /@|:$|:\d{6,}$/.test(authority[1]) ||
            target.port === '0' ||
            /[\s<>"]/u.test(destination) ||
            /^(?:https?:)?\/\/https?\/\//i.test(destination)
        ) {
            return false;
        }

        const host = target.hostname.replace(/\.$/, '');
        if (host.startsWith('[')) {
            return true; // URL already validated the IPv6 literal.
        }
        if (/^\d+(?:\.\d+){3}$/.test(host)) {
            return host === authority[1].split(':')[0].replace(/\.$/, '');
        }

        return host.length <= 253 && host.split('.').every(label =>
            /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)
        );
    }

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
            if (
                typeof url !== 'string' ||
                /^[\s\p{Cf}]*(?:#|$)/u.test(url) ||
                /[\p{Cc}\\]/u.test(url)
            ) {
                throw new Error('No basket destination available.');
            }

            const destination = url.trim();
            const target = new URL(destination, document.baseURI);

            if (!isValidDestination(destination, target)) {
                throw new Error('Invalid basket destination.');
            }

            return destination;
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
