<?php

/**
 * This file contains QUI\TemplateCologne\Utils
 */

namespace QUI\TemplateCologne;

use QUI;
use QUI\Database\Exception;
use QUI\ERP\Order\CancellationPolicy\CancellationFormHelper;
use QUI\ERP\Shipping\Shipping;
use QUI\ERP\StockManagement\StockManager;
use QUI\Projects\Colors;
use QUI\Projects\Project;
use QUI\TemplateCologne\Controls\Payments;
use ReflectionClass;

use function class_exists;
use function count;

/**
 * Class Utils
 */
class Utils
{
    /**
     * Get user avatar. If no avatar available return false.
     *
     * @param $User QUI\Interfaces\Users\User
     *
     * @return QUI\Projects\Media\Image|false
     * @throws QUI\Exception
     *
     */
    public static function getAvatar(mixed $User): QUI\Projects\Media\Image | bool
    {
        if (!$User instanceof QUI\Interfaces\Users\User) {
            throw new QUI\Exception([
                QUI::getLocale()->get(
                    'quiqqer/template-cologne',
                    'exception.user.required'
                )
            ]);
        }

        $result = QUI::getEvents()->fireEvent('userGetAvatar', [$User]);

        foreach ($result as $Entry) {
            if ($Entry instanceof QUI\Projects\Media\Image) {
                return $Entry;
            }
        }

        $avatar = $User->getAttribute('avatar');

        if (!QUI\Projects\Media\Utils::isMediaUrl($avatar)) {
            return false;
        }

        try {
            return QUI\Projects\Media\Utils::getImageByUrl($avatar);
        } catch (QUI\Exception) {
        }

        return false;
    }

    public static function getNavigationLogo(mixed $source): ?QUI\Projects\Media\Image
    {
        if (!is_string($source) || $source === '' || !QUI\Projects\Media\Utils::isMediaUrl($source)) {
            return null;
        }

        try {
            $Image = QUI\Projects\Media\Utils::getImageByUrl($source);
            return self::activeLogo($Image);
        } catch (QUI\Exception) {
            return null;
        }
    }

    private static function activeLogo(?QUI\Projects\Media\Image $Image): ?QUI\Projects\Media\Image
    {
        return $Image?->isActive() ? $Image : null;
    }

    public static function getConfiguredLogoWidth(Project $Project): int|false
    {
        return filter_var(
            $Project->getConfig('templateCologne.settings.logoWidth'),
            FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 1]]
        );
    }

    public const ORDER_SITE_TYPES = [
        'quiqqer/order:types/orderingProcess',
        'quiqqer/order:types/shoppingCart',
        'quiqqer/order-simple-checkout:types/simpleCheckout'
    ];

    /**
     * Returns config. If a cache exists, it will be returned.
     *
     * @param array{
     *     Site: QUI\Projects\Site,
     *     Project: QUI\Projects\Project,
     *     Template: QUI\Template
     * } $params
     *
     * @return array<string, mixed>
     * @throws QUI\Exception
     */
    public static function getConfig(array $params): array
    {
        /** @var QUI\Projects\Site $Site */
        $Site = $params['Site'];

        /** @var QUI\Projects\Project $Project */
        $Project = $params['Project'];

        /** @var QUI\Template $Template */
        $Template = $params['Template'];

        $showNav = (bool)$Template->getAttribute('template-header');
        $showFooter = (bool)$Template->getAttribute('template-footer');
        // A parent save can change the resolved layout without clearing this child's cache.
        $layout = $Site->getAttribute('layout');
        $cacheName = self::siteCachePath($Site, $Project);
        $cacheName .= '/h' . (int)$showNav . 'f' . (int)$showFooter . '/settings-v11';
        $cacheName .= '/' . md5((string)$layout);

        try {
            $cachedConfig = QUI\Cache\Manager::get($cacheName);
        } catch (QUI\Exception) {
            $cachedConfig = null;
        }

        if (is_array($cachedConfig)) {
            return self::withSharedData($cachedConfig, $Project, $Site);
        }

        $config = [];

        $lang = $Project->getLang();

        /**
         * Logo height
         */
        $logoHeight = (int)$Project->getConfig('templateCologne.settings.logoHeight');
        $logoHeight = $logoHeight > 0 ? $logoHeight : 60;
        $logoWidth = self::getConfiguredLogoWidth($Project);

        /**
         * no header?
         * no breadcrumb?
         * Body Class
         *
         * own site type
         */
        $header = 'hide';
        $pageTitle = 'breadcrumb'; // where to show page title: in header, in breadcrumb or both?
        $pageShortDesc = false;
        $showBreadcrumb = false;
        $showTopBar = $showNav;
        $minimalDesign = false;
        $siteType = 'no-sidebar';

        switch ($layout) {
            case 'layout/startPage':
                $header = $Project->getConfig('templateCologne.settings.headerStartPage');
                $pageTitle = $Project->getConfig('templateCologne.settings.pageTitleStartPage');
                $pageShortDesc = $Project->getConfig('templateCologne.settings.shortDescStartPage');
                $showBreadcrumb = $Project->getConfig('templateCologne.settings.showBreadcrumbStartPage');
                $siteType = 'layout-start-page';
                break;

            case 'layout/fullWidth':
            case 'layout/noSidebar':
                $header = $Project->getConfig('templateCologne.settings.headerNoSidebar');
                $pageTitle = $Project->getConfig('templateCologne.settings.pageTitleNoSidebar');
                $pageShortDesc = $Project->getConfig('templateCologne.settings.shortDescNoSidebar');
                $showBreadcrumb = $Project->getConfig('templateCologne.settings.showBreadcrumbNoSidebar');
                $siteType = 'layout-no-sidebar';
                break;

            case 'layout/noSidebarThin':
                $header = $Project->getConfig('templateCologne.settings.headerNoSidebarThin');
                $pageTitle = $Project->getConfig('templateCologne.settings.pageTitleNoSidebarThin');
                $pageShortDesc = $Project->getConfig('templateCologne.settings.shortDescNoSidebarThin');
                $showBreadcrumb = $Project->getConfig('templateCologne.settings.showBreadcrumbNoSidebarThin');
                $siteType = 'layout-no-sidebar layout-no-sidebar-thin';
                break;

            case 'layout/rightSidebar':
                $header = $Project->getConfig('templateCologne.settings.headerRightSidebar');
                $pageTitle = $Project->getConfig('templateCologne.settings.pageTitleRightSidebar');
                $pageShortDesc = $Project->getConfig('templateCologne.settings.shortDescRightSidebar');
                $showBreadcrumb = $Project->getConfig('templateCologne.settings.showBreadcrumbRightSidebar');
                $siteType = 'layout-right-sidebar';
                break;

            case 'layout/leftSidebar':
                $header = $Project->getConfig('templateCologne.settings.headerLeftSidebar');
                $pageTitle = $Project->getConfig('templateCologne.settings.pageTitleLeftSidebar');
                $pageShortDesc = $Project->getConfig('templateCologne.settings.shortDescLeftSidebar');
                $showBreadcrumb = $Project->getConfig('templateCologne.settings.showBreadcrumbLeftSidebar');
                $siteType = 'layout-left-sidebar';
                break;
        }

        $isOrderSite = in_array($Site->getAttribute('type'), self::ORDER_SITE_TYPES, true);

        if ($isOrderSite) {
            switch ($Project->getConfig('templateCologne.settings.checkoutAppearance')) {
                case 'compact':
                    $showBreadcrumb = false;
                    break;

                case 'full':
                    $showBreadcrumb = true;
                    break;

                case 'minimal':
                default:
                    $showTopBar = false;
                    $showNav = false;
                    $showFooter = false;
                    $showBreadcrumb = false;
                    $minimalDesign = true;
                    break;
            }
        }

        /* site own show header */
        switch ($Site->getAttribute('templateCologne.header')) {
            case 'afterNav':
            case 'beforeContent':
            case 'hide':
                $header = $Site->getAttribute('templateCologne.header');
        }

        /* site own page title settings */
        switch ($Site->getAttribute('templateCologne.pageTitle')) {
            case 'header':
            case 'breadcrumb':
            case 'both':
            case 'disable':
                $pageTitle = $Site->getAttribute('templateCologne.pageTitle');
        }

        /* site own page description settings */
        switch ($Site->getAttribute('templateCologne.pageDesc')) {
            case 'enable':
                $pageShortDesc = $Site->getAttribute('templateCologne.pageDesc');
                break;

            case 'disable':
                $pageShortDesc = false;
        }

        // basket style
        $basketStyle = 'full';

        if ($Project->getConfig('templateCologne.settings.basketStyle')) {
            $basketStyle = $Project->getConfig('templateCologne.settings.basketStyle');
        }

        // basket open
        $basketAction = BasketNavigation::getAction($Project, false);
        $basketMobileAction = BasketNavigation::getAction($Project, true);

        $menuBreakPoint = intval($Project->getConfig('mobileMenu.settings.breakPoint'));

        if (!$menuBreakPoint) {
            $menuBreakPoint = 767;
        }

        $settingsCSS = include 'settings.css.php';

        /**
         * Categories Menu
         */
        $showCategoryMenu = $showNav && $Project->getConfig('templateCologne.settings.showCategoryMenu');

        if ($showCategoryMenu) {
            $config['categoryOptions'] = [
                'showDescFor' => $Project->getConfig('templateCologne.settings.showCategoryShortFor'),
                'startId' => $Project->getConfig('templateCologne.settings.categoryStartId'),
                'showBasketButton' => !$isOrderSite
                    && $Project->getConfig('templateCologne.settings.showBasketButton')
            ];
        }

        /***
         * Mega menu settings
         */
        $homeLink = false;
        $homeLinkText = '';

        if ($Project->getConfig('templateCologne.settings.homeLink')) {
            $homeLink = $Project->getConfig('templateCologne.settings.homeLink');
        }

        if ($Project->getConfig('templateCologne.settings.homeLinkText')) {
            $text = json_decode($Project->getConfig('templateCologne.settings.homeLinkText'), true);

            if (isset($text[$lang]) && $text[$lang] !== '') {
                $homeLinkText = $text[$lang];
            }
        }

        $setMenuPosBackOnInit = false;

        if ($Project->getConfig('templateCologne.settings.setMenuPosBackOnInit')) {
            $setMenuPosBackOnInit = true;
        }

        /* page custom class */
        $pageCustomClass = $Site->getAttribute('templateCologne.pageCustomClass');

        if ($pageCustomClass) {
            $pageCustomClass .= ' templateCologne__' . $pageCustomClass;
        }

        // predefined footer
        $config += self::getPredefinedFooter($Project);

        $config['navInitialTransparent'] = $header === 'afterNav'
            && $showNav
            && filter_var($Project->getConfig('templateCologne.settings.navInitialTransparent'), FILTER_VALIDATE_BOOLEAN);
        $config['header'] = $header;
        $config['logoHeight'] = $logoHeight;
        $config['logoWidth'] = $logoWidth;
        $config['pageTitle'] = $pageTitle;
        $config['settings.pageShortDesc'] = $pageShortDesc;
        $config['showBreadcrumb'] = $showBreadcrumb;
        $config['minimalDesign'] = $minimalDesign;
        $config['showTopBar'] = $showTopBar;
        $config['showNav'] = $showNav;
        $config += self::getOverlineSettings($Project);
        $config['showFooter'] = $showFooter;
        $config += self::getPageAppearance($Project, $showFooter);
        $config['settingsCSS'] = '<style data-no-cache="1">' . $settingsCSS . '</style>';
        $config['typeClass'] = 'type-' . str_replace(['/', ':'], '-', $Site->getAttribute('type'));
        $config['minimalDesignClass'] = $minimalDesign ? 'type-minimal-design' : '';
        $config['siteType'] = $siteType;
        $config['pageCustomClass'] = $pageCustomClass;
        $config['basketStyle'] = $basketStyle;
        $config['basketAction'] = $basketAction['value'];
        $config['basketMobileAction'] = $basketMobileAction['value'];
        $config['showCategoryMenu'] = $showCategoryMenu;
        $config['homeLink'] = $homeLink;
        $config['homeLinkText'] = $homeLinkText;
        $config['useSlideOutMenu'] = true; // for now is always true because quiqqer use currently only SlideOut nav
        $config['setMenuPosBackOnInit'] = $setMenuPosBackOnInit;
        $config += self::getNavigationSettings(
            $Project,
            $showFooter,
            $Site->getAttribute('templateCologne.showNavAfterScroll')
        );
        $config['menuBreakPoint'] = $menuBreakPoint;

        QUI\Cache\Manager::set($cacheName, $config);

        return self::withSharedData($config, $Project, $Site);
    }

    public static function siteCachePath(QUI\Interfaces\Projects\Site $Site, Project $Project): string
    {
        return 'quiqqer/templateCologne/' . md5($Site->getId() . $Project->getName() . $Project->getLang());
    }

    public static function sharedCachePath(Project $Project): string
    {
        return 'quiqqer/templateCologne/shared/' . md5($Project->getName() . '/' . $Project->getLang());
    }

    /**
     * @param array<string, mixed> $config
     * @return array<string, mixed>
     */
    private static function withSharedData(array $config, Project $Project, QUI\Interfaces\Projects\Site $Site): array
    {
        // The image can be inherited from a parent that changed since the page was cached.
        $config['navInitialTransparent'] = $config['navInitialTransparent'] && $Site->getAttribute('image_emotion');

        if (isset($config['categoryOptions'])) {
            $Menu = new Controls\Menu\Categories($config['categoryOptions']);
            $config['CategoriesMenu'] = QUI\ControlUtils::parse($Menu);
            unset($config['categoryOptions']);
        }

        $key = self::sharedCachePath($Project) . '/links';

        try {
            $links = QUI\Cache\Manager::get($key);
        } catch (QUI\Exception) {
            $links = null;
        }

        if (!is_array($links)) {
            $links = self::getSharedLinks($Project);
            QUI\Cache\Manager::set($key, $links);
        }

        return $config + $links;
    }

    /** @return array<string, mixed> */
    private static function getSharedLinks(Project $Project): array
    {
        $urlToRevocationForm = false;

        if (
            $Project->getConfig('templateCologne.settings.showRevocationFormLink')
            && QUI::getPackageManager()->isInstalled('quiqqer/order-cancellation-policy')
            && class_exists(CancellationFormHelper::class)
        ) {
            try {
                $CancellationFormSite = CancellationFormHelper::getCancellationFormSite($Project);

                if ($CancellationFormSite instanceof QUI\Projects\Site) {
                    $urlToRevocationForm = $CancellationFormSite->getUrlRewritten();
                }
            } catch (QUI\Exception $Exception) {
                QUI\System\Log::writeException($Exception);
            }
        }

        return [
            'urlList' => self::getFooterLinks($Project),
            'urlToRevocationForm' => $urlToRevocationForm
        ];
    }

    /** @return array<string, string> */
    public static function getOverlineSettings(Project $Project): array
    {
        $style = $Project->getConfig('templateCologne.settings.overline.style');
        $color = $Project->getConfig('templateCologne.settings.overline.textColor');
        $styles = [
            'line',
            'dot',
            'bar',
            'number',
            'line-number',
            'badge',
            'badge-dot',
            'badge-ghost',
            'underline',
            'slash',
            'hash',
            'hash-fa',
            'plain',
        ];

        return [
            'overlineStyle' => in_array($style, $styles, true) ? $style : 'line',
            'overlineColor' => $color === 'primary' ? 'primary' : 'neutral'
        ];
    }

    /** @return array<string, string|bool> */
    public static function getBreadcrumbAttributes(Project $Project): array
    {
        $prefix = 'templateCologne.settings.breadcrumb.';
        $attributes = ['paddingBlock' => 'var(--qui-cologne-breadcrumb-spacing)'];
        $showTitle = $Project->getConfig($prefix . 'showTitle');
        if (in_array($showTitle, ['enable', 'disable'], true)) {
            $attributes['showTitle'] = $showTitle === 'enable';
        }

        $options = [
            'fontSize' => ['xs', 's', 'normal', 'lg', 'xl'],
            'lastItemStyle' => ['none', 'primary', 'bold', 'primary-bold']
        ];
        foreach ($options as $name => $allowed) {
            $value = $Project->getConfig($prefix . $name);
            if (in_array($value, $allowed, true)) {
                $attributes[$name] = $value;
            }
        }

        foreach (['titleText', 'firstItemText'] as $name) {
            $value = self::breadcrumbText($Project->getConfig($prefix . $name), $Project->getLang());
            if ($value !== '') {
                $attributes[$name] = $value;
            }
        }

        $separator = $Project->getConfig($prefix . 'separator');
        if (is_string($separator) && trim($separator) !== '') {
            $attributes['separator'] = trim($separator);
        }

        return $attributes;
    }

    private static function breadcrumbText(mixed $value, string $language): string
    {
        if (!is_string($value)) {
            return '';
        }

        $translations = json_decode($value, true);
        if (is_array($translations)) {
            $value = $translations[$language] ?? '';
        }

        return is_string($value) ? trim($value) : '';
    }

    /** @return array<string, string> */
    public static function getPageAppearance(Project $Project, bool $showFooter): array
    {
        $prefix = 'templateCologne.settings.';
        $appearance = $Project->getConfig($prefix . 'breadcrumb.appearance');
        $spacing = $Project->getConfig($prefix . 'breadcrumb.spacing');
        $config = [
            'breadcrumbAppearance' => match ($appearance) {
                'none', 'subtle-surface', 'pill-surface', 'pill-border' => $appearance,
                default => 'default'
            },
            'breadcrumbSpacing' => match ($spacing) {
                'disabled' => '0',
                'small' => '0.5rem',
                'large' => '2rem',
                default => '1rem'
            },
            'footerBackgroundImage' => ''
        ];

        $prefix .= 'footer.backgroundImage';
        if (!$showFooter || !in_array($Project->getConfig($prefix . 'Enabled'), [true, 1, '1'], true)) {
            return $config;
        }

        $image = $Project->getConfig($prefix);
        if (!is_string($image) || trim($image) === '') {
            return $config;
        }

        $position = $Project->getConfig($prefix . 'Position');
        $config['footerBackgroundImage'] = trim($image);
        $config['footerBackgroundFit'] = $Project->getConfig($prefix . 'Fit') === 'contain' ? 'contain' : 'cover';
        $config['footerBackgroundPosition'] = match ($position) {
            'left top', 'center top', 'right top',
            'left center', 'right center',
            'left bottom', 'center bottom', 'right bottom' => $position,
            default => 'center center'
        };

        return $config;
    }

    /** @return array<string, bool|string|int|array<string, array{url: string, icon: string}>> */
    public static function getNavigationSettings(
        Project $Project,
        bool $showFooter,
        mixed $siteThreshold = null
    ): array {
        $config = [];
        $lang = $Project->getLang();
        $controlType = $Project->getConfig('templateCologne.settings.currencyLangSwitch.controlType');
        $showLanguage = !in_array($controlType, ['onlyCurrency', 'disabled'], true)
            && count($Project->getLanguages()) > 1;
        $config['showTopbarCurrencySwitch'] = !in_array($controlType, ['onlyLang', 'disabled'], true);
        $languagePosition = $Project->getConfig('templateCologne.settings.currencyLangSwitch.languagePosition');
        $config['showFooterLanguageSwitch'] = $showFooter && $showLanguage
            && in_array($languagePosition, ['footer', 'both'], true);
        $config['showTopbarLanguageSwitch'] = $showLanguage && $languagePosition !== 'footer';

        $display = $Project->getConfig('templateCologne.settings.currencyLangSwitch.languageDisplay');
        $config['languageDisplay'] = match ($display) {
            'flag', 'text', 'flagAndText' => $display,
            default => 'default'
        };
        $config['languageButtonShowFlag'] = $display !== 'text';
        $config['languageButtonText'] = in_array($display, ['text', 'flagAndText'], true)
            ? 'abbreviation'
            : false;

        $socialMode = $Project->getConfig('templateCologne.settings.social.nav');
        $config['useTopbarSocialContent'] = !in_array($socialMode, ['configured', 'disabled'], true);
        $footerSocial = $showFooter && filter_var(
            $Project->getConfig('templateCologne.settings.social.show.footer'),
            FILTER_VALIDATE_BOOLEAN
        );
        $links = $footerSocial || $socialMode === 'configured' ? self::getNavigationSocialLinks($Project) : [];
        $config['navigationSocialLinks'] = $socialMode === 'configured' ? $links : [];
        $config['footerSocialLinks'] = $footerSocial ? $links : [];

        $navStyle = $Project->getConfig('templateCologne.settings.navStyle');
        $config['navStyle'] = in_array($navStyle, ['defaultWithBigButtons', 'pill'], true)
            ? $navStyle
            : 'default';

        $accountPosition = $Project->getConfig('templateCologne.settings.accountPosition');
        $config['accountPosition'] = in_array($accountPosition, ['before', 'after', 'disabled'], true)
            ? $accountPosition
            : 'topbar';

        // Project zero uses the menu position below the banner and top bar. An explicit site zero starts at the first pixel.
        $showNavAfterScroll = max(0, (int)$Project->getConfig('templateCologne.settings.showNavAfterScroll'));
        $navFromTop = false;

        if ((is_string($siteThreshold) || is_int($siteThreshold)) && ctype_digit(trim((string)$siteThreshold))) {
            $showNavAfterScroll = (int)$siteThreshold;
            $navFromTop = $showNavAfterScroll === 0;
        }

        $showMenuSmooth = $showNavAfterScroll > 0;
        $toTopBarStyle = $Project->getConfig('templateCologne.settings.toTopBarStyle');

        if (!in_array($toTopBarStyle, ['default', 'outline', 'outline-light', 'badge', 'dashed', 'stacked'], true)) {
            $toTopBarStyle = 'default';
        }

        $config['showToTopBar'] = $showFooter && filter_var(
            $Project->getConfig('templateCologne.settings.showToTopBar'),
            FILTER_VALIDATE_BOOL
        );
        $config['toTopBarStyle'] = $toTopBarStyle;
        $config['navFromTop'] = $navFromTop;
        $config['showNavAfterScroll'] = $showNavAfterScroll;
        $config['showMenuSmooth'] = $showMenuSmooth;

        $config['navAutoHide'] = filter_var(
            $Project->getConfig('templateCologne.settings.navAutoHide'),
            FILTER_VALIDATE_BOOL
        );
        $titles = json_decode((string)$Project->getConfig('templateCologne.settings.logoTitle'), true);
        $config['logoTitle'] = is_string($titles[$lang] ?? null) ? trim($titles[$lang]) : '';

        return $config;
    }

    /** @return array<string, array{url: string, icon: string}> */
    private static function getNavigationSocialLinks(Project $Project): array
    {
        $icons = [
            'Facebook' => 'fa-square-facebook',
            'X' => 'fa-x-twitter',
            'Instagram' => 'fa-instagram',
            'LinkedIn' => 'fa-linkedin',
            'Pinterest' => 'fa-pinterest',
            'YouTube' => 'fa-youtube',
            'TikTok' => 'fa-tiktok',
            'WhatsApp' => 'fa-whatsapp',
            'Telegram' => 'fa-telegram',
            'GitHub' => 'fa-github',
            'GitLab' => 'fa-gitlab'
        ];
        $links = [];
        $seenUrls = [];
        foreach ($icons as $name => $icon) {
            $url = trim((string)$Project->getConfig('templateCologne.settings.social.' . strtolower($name)));
            if (
                isset($seenUrls[$url])
                || !preg_match('~^https?://~i', $url)
                || !filter_var($url, FILTER_VALIDATE_URL)
                || preg_match('/[\x00-\x20\x7f"<>]/', $url)
                || str_contains($url, '\\')
                || parse_url($url, PHP_URL_USER) !== null
            ) {
                continue;
            }

            $seenUrls[$url] = true;
            $links[$name] = ['url' => $url, 'icon' => $icon];
        }

        return $links;
    }

    /**
     * Returns data for predefined footer if enabled.
     *
     * @param Project $Project
     *
     * @return array<string, mixed> Data for the predefined footer.
     * @throws Exception
     */
    private static function getPredefinedFooter(Project $Project): array
    {
        $lang = $Project->getLang();

        /** Predefined footer: short text */
        $shortText = [];

        if ($Project->getConfig('templateCologne.settings.predefinedFooter.shortText')) {
            $titles = json_decode(
                $Project->getConfig(
                    'templateCologne.settings.predefinedFooter.shortText.title'
                ),
                true
            );

            $title = false;

            if (isset($titles[$lang])) {
                $title = $titles[$lang];
            }

            $shortText['title'] = $title;
        }

        /** Featured products */
        $featuredProducts = [];

        if ($Project->getConfig('templateCologne.settings.predefinedFooter.featuredProducts')) {
            $FeaturedProduct = new QUI\ProductBricks\Controls\FeaturedProducts([
                'featured1.categoryId' => $Project->getConfig(
                    'templateCologne.settings.predefinedFooter.featuredProducts.category'
                )
            ]);

            $featuredProducts['controlParsed'] = QUI\ControlUtils::parse($FeaturedProduct);

            $titles = json_decode(
                $Project->getConfig(
                    'templateCologne.settings.predefinedFooter.featuredProducts.title'
                ),
                true
            );

            $title = false;

            if (isset($titles[$lang])) {
                $title = $titles[$lang];
            }

            $featuredProducts['title'] = $title;
        }

        /** Predefined footer: Payments Control */
        $paymentsData = [];

        if (
            $Project->getConfig('templateCologne.settings.predefinedFooter.payments')
            && class_exists('\QUI\ERP\Accounting\Payments\Payments')
        ) {
            $PaymentsControl = new Payments([
                'template' => $Project->getConfig('templateCologne.settings.predefinedFooter.payments.layout')
            ]);

            $paymentsData['controlParsed'] = QUI\ControlUtils::parse($PaymentsControl);

            $titles = json_decode(
                $Project->getConfig(
                    'templateCologne.settings.predefinedFooter.payments.title'
                ),
                true
            );

            $title = false;

            if (isset($titles[$lang])) {
                $title = $titles[$lang];
            }

            $paymentsData['title'] = $title;
        }

        return [
            'shortText' => $shortText,
            'featuredProducts' => $featuredProducts,
            'paymentsData' => $paymentsData
        ];
    }

    /** @return array<string, mixed> */
    private static function getFooterLinks(Project $Project): array
    {
        $lang = $Project->getLang();
        /** Predefined footer: url list */
        $urlList = [];

        if ($Project->getConfig('templateCologne.settings.predefinedFooter.urlList')) {
            $titles = json_decode(
                $Project->getConfig(
                    'templateCologne.settings.predefinedFooter.urlList.title'
                ),
                true
            );

            $title = false;

            if (isset($titles[$lang])) {
                $title = $titles[$lang];
            }

            $siteIds = $Project->getConfig('templateCologne.settings.predefinedFooter.urlList.sites');
            $sites = [];

            if ($siteIds) {
                $sites = QUI\Projects\Site\Utils::getSitesByInputList($Project, $siteIds, [
                    'where' => [
                        'active' => 1
                    ],
                    'limit' => 10,
                    'order' => $Project->getConfig('templateCologne.settings.predefinedFooter.urlList.sites.order')
                ]);
            }

            $sitesData = [];

            foreach ($sites as $Site) {
                $sitesData[] = [
                    'title' => $Site->getAttribute('title'),
                    'url' => $Site->getUrlRewritten()
                ];
            }

            $urlList['title'] = $title;
            $urlList['sites'] = $sitesData;
            $urlList['productSearch'] = false;
            $urlList['legalNotes'] = false;
            $urlList['privacyPolicy'] = false;
            $urlList['generalTermsAndConditions'] = false;

            if ($Project->getConfig('templateCologne.settings.predefinedFooter.urlList.showStandardSites')) {
                /** productSearch */
                $searchTypes = [
                    'quiqqer/productsearch:types/search',
                    'quiqqer/products:types/search'
                ];

                foreach ($searchTypes as $searchType) {
                    $productSearch = $Project->getSites([
                        'where' => [
                            'type' => [
                                'type' => 'IN',
                                'value' => $searchType
                            ]
                        ],
                        'limit' => 1
                    ]);

                    $ProductSearchSite = self::getFirstSite($productSearch);

                    if ($ProductSearchSite === null) {
                        continue;
                    }

                    $url = $ProductSearchSite->getUrlRewritten();

                    if ($url === '') {
                        continue;
                    }

                    $urlList['productSearch'] = [
                        'title' => $ProductSearchSite->getAttribute('title'),
                        'url' => $url
                    ];
                    break;
                }

                /** legal notes (Impressum) */
                $legalNotes = $Project->getSites([
                    'where' => [
                        'type' => [
                            'type' => 'IN',
                            'value' => 'quiqqer/sitetypes:types/legalnotes'
                        ]
                    ],
                    'limit' => 1
                ]);

                $LegalNotesSite = self::getFirstSite($legalNotes);

                if ($LegalNotesSite) {
                    $urlList['legalNotes'] = [
                        'title' => $LegalNotesSite->getAttribute('title'),
                        'url' => $LegalNotesSite->getUrlRewritten()
                    ];
                }

                /** privacy policy (Datenschutzerklärung) */
                $privacyPolicy = $Project->getSites([
                    'where' => [
                        'type' => [
                            'type' => 'IN',
                            'value' => 'quiqqer/sitetypes:types/privacypolicy'
                        ]
                    ],
                    'limit' => 1
                ]);

                $PrivacyPolicySite = self::getFirstSite($privacyPolicy);

                if ($PrivacyPolicySite) {
                    $urlList['privacyPolicy'] = [
                        'title' => $PrivacyPolicySite->getAttribute('title'),
                        'url' => $PrivacyPolicySite->getUrlRewritten()
                    ];
                }

                /** general terms and conditinos (AGB) */
                $generalTermsAndConditions = $Project->getSites([
                    'where' => [
                        'type' => [
                            'type' => 'IN',
                            'value' => 'quiqqer/sitetypes:types/generalTermsAndConditions'
                        ]
                    ],
                    'limit' => 1
                ]);

                $TermsSite = self::getFirstSite($generalTermsAndConditions);

                if ($TermsSite) {
                    $urlList['generalTermsAndConditions'] = [
                        'title' => $TermsSite->getAttribute('title'),
                        'url' => $TermsSite->getUrlRewritten()
                    ];
                }
            }
        }

        return $urlList;
    }

    /**
     * @param array<int, mixed>|int $sites
     */
    private static function getFirstSite(array | int $sites): ?QUI\Interfaces\Projects\Site
    {
        if (!is_array($sites)) {
            return null;
        }

        $Site = reset($sites);

        return $Site instanceof QUI\Interfaces\Projects\Site ? $Site : null;
    }

    /**
     * Get FrontendView of ShippingTime field
     *
     * requires quiqqer/shipping to be installed
     *
     * @param int $productId
     *
     * @return false|QUI\ERP\Products\Field\View
     */
    public static function getShippingTimeFrontendView(int $productId): bool | QUI\ERP\Products\Field\View
    {
        try {
            $Product = QUI\ERP\Products\Handler\Products::getProduct($productId);
        } catch (\Exception $Exception) {
            QUI\System\Log::writeException($Exception);

            return false;
        }

        if (class_exists('QUI\ERP\StockManagement\StockManager')) {
            return StockManager::getShippingTimeFrontendViewByProduct($Product);
        }

        if (!QUI::getPackageManager()->isInstalled('quiqqer/shipping')) {
            return false;
        }

        if (!class_exists('QUI\ERP\Shipping\Shipping')) {
            return false;
        }

        $reflection = new ReflectionClass(Shipping::class);

        if (!$reflection->hasConstant('PRODUCT_FIELD_SHIPPING_TIME')) {
            return false;
        }

        try {
            $ShippingField = $Product->getField(Shipping::PRODUCT_FIELD_SHIPPING_TIME);
        } catch (\Exception $Exception) {
            QUI\System\Log::writeException($Exception);

            return false;
        }

        return $ShippingField->getFrontendView();
    }

    /**
     * Get FrontendView of DeliveryTime field
     *
     * requires quiqqer/stock-management to be installed
     *
     * @param int $productId
     *
     * @return false|QUI\ERP\Products\Field\View
     */
    public static function getStockFrontendView(int $productId): bool | QUI\ERP\Products\Field\View
    {
        try {
            $Project = QUI::getRewrite()->getProject();

            if (!$Project instanceof Project) {
                return false;
            }

            $showStock = $Project->getConfig('templateCologne.settings.showStock');

            if (empty($showStock)) {
                return false;
            }
        } catch (\Exception $Exception) {
            QUI\System\Log::writeException($Exception);

            return false;
        }

        if (!QUI::getPackageManager()->isInstalled('quiqqer/stock-management')) {
            return false;
        }

        if (!class_exists('QUI\ERP\StockManagement\StockManager')) {
            return false;
        }

        try {
            $Product = QUI\ERP\Products\Handler\Products::getProduct($productId);
            $StockField = $Product->getField(StockManager::PRODUCT_FIELD_STOCK);
        } catch (\Exception $Exception) {
            QUI\System\Log::writeException($Exception);

            return false;
        }

        $StockView = $StockField->getFrontendView();

        $StockView->setProduct($Product);

        return $StockView;
    }

    public static function getFooterGridClasses(QUI\Bricks\Brick $Brick): string
    {
        $grid = [];
        foreach ($Brick->getAttribute('classes') as $class) {
            if (preg_match('/^(?:mobile-)?grid-[0-9]+$/D', $class)) {
                $grid[] = $class;
            }
        }

        if (!$Brick->hasCSSClass('grid-*')) {
            $grid[] = 'grid-100';
        }

        return implode(' ', $grid);
    }

    public static function getHeaderTextStyle(Project $Project, QUI\Interfaces\Projects\Site $Site): string
    {
        $color = match ($Site->getAttribute('templateCologne.header.textColor.enable')) {
            'useSiteSetting' => $Site->getAttribute('templateCologne.header.textColor.color'),
            'useDefaultColor' => '',
            default => $Project->getConfig('templateCologne.settings.header.textColor')
        };
        $color = self::toCssColor($color);
        $alignment = $Project->getConfig('templateCologne.settings.header.textAlign');
        // Child stylesheets may still set a fixed foreground on the header container.
        $style = $color === '' ? '' : "color: var(--qui-cologne-page-header-text-color, $color);";
        if (in_array($alignment, ['left', 'center', 'right'], true)) {
            $style .= "text-align: var(--qui-cologne-page-header-text-align, $alignment);";
            // Move the capped text block as well as the text inside it.
            if ($alignment !== 'left') {
                $style .= '--_q-controlConf-header-margin-left: auto;';
            }
            if ($alignment === 'center') {
                $style .= '--_q-controlConf-header-margin-right: auto;';
            }
        }

        return $style;
    }

    public static function getSeparatorStyle(QUI\Bricks\Brick $Brick, string $position): string
    {
        $style = '';
        foreach (['width', 'height'] as $dimension) {
            $value = $Brick->getSetting("brickSeparator$position.$dimension");
            if (is_string($value) && preg_match('/^\d+(?:\.\d+)?(?:px|%|em|rem|vw|vh)$/D', $value)) {
                $style .= "--qui-cologne-separator-$dimension: $value;";
            }
        }

        return $style;
    }

    public static function getVerticalSpacing(mixed $value): string
    {
        return match ($value) {
            'disabled' => '0',
            'small' => 'calc(var(--qui-cologne-row-spacer) * 0.5)',
            'base' => 'var(--qui-cologne-row-spacer)',
            'medium' => 'calc(var(--qui-cologne-row-spacer) * 2)',
            'large' => 'calc(var(--qui-cologne-row-spacer) * 3)',
            'extraLarge' => 'calc(var(--qui-cologne-row-spacer) * 5)',
            default => ''
        };
    }

    public static function getBrickSpacing(QUI\Bricks\Brick $Brick): string
    {
        $style = '';
        foreach (['Top', 'Bottom'] as $side) {
            $spacing = self::getVerticalSpacing($Brick->getSetting('verticalSpacing' . $side));
            if ($spacing !== '') {
                $style .= 'padding-' . strtolower($side) . ": $spacing;";
            }
        }

        return $style;
    }

    /**
     * @param array<array-key, array{url: string, ...}> $links
     * @return array<array-key, array{url: string, ...}>
     */
    public static function filterFooterSocialLinks(array $links, string $html): array
    {
        if (!$links || trim($html) === '') {
            return $links;
        }

        $document = new \DOMDocument();
        $document->loadHTML($html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
        $urls = [];
        foreach ($document->getElementsByTagName('a') as $anchor) {
            $urls[trim($anchor->getAttribute('href'))] = true;
        }

        return array_filter($links, static fn(array $link): bool => !isset($urls[$link['url']]));
    }

    public static function getBrickColors(QUI\Bricks\Brick $Brick): string
    {
        $style = '';
        foreach (['BgColor' => 'background-color', 'TextColor' => 'color'] as $setting => $property) {
            $mode = $Brick->getSetting('enableBrick' . $setting);
            if ($mode === 'enable.useBrickSetting') {
                $value = $Brick->getSetting('brick' . $setting);
            } elseif ($mode === 'enable.useTemplateSetting') {
                $Site = $Brick->getAttribute('Site');
                $Project = $Site instanceof QUI\Interfaces\Projects\Site
                    ? $Site->getProject()
                    : QUI::getProjectManager()->getProject((string)$Brick->getAttribute('project'));
                $value = $Project->getConfig('templateCologne.settings.bricks.' . lcfirst($setting));
            } else {
                continue;
            }

            $color = self::toCssColor($value);
            if ($color !== '') {
                $style .= $property . ': ' . $color . ';';
            }
        }

        return $style;
    }

    public static function getProjectColorCss(Project $Project): string
    {
        $colors = [
            'cologne-primary-contrast' => 'colorMainContrast',
            'cologne-buttonColor' => 'buttonFontColor',
            'nav-background' => 'navBackground',
            'nav-fixed-background' => 'navFixedBackground',
            'nav-link' => 'navLink',
            'nav-link-hover' => 'navLinkHover',
            'nav-hover-background' => 'navHoverBackground',
            'nav-initial-link' => 'navInitialLink',
            'nav-initial-link-hover' => 'navInitialLinkHover',
            'nav-initial-hover-background' => 'navInitialHoverBackground',
            'footer-link' => 'colorFooterLink',
            'footer-link-hover' => 'colorFooterLinkHover'
        ];

        $css = '';
        // Core also publishes a default palette after a reset. Keep Cologne's component defaults then.
        if ($Project->getConfig('quiqqer.colors.palette')) {
            foreach (['primary', 'secondary', 'light', 'dark', 'background'] as $role) {
                $css .= "    --_q-controlConf-cologne-$role: var(--qui-project-color-$role);\n";
            }
        }

        foreach ($colors as $property => $setting) {
            $color = self::toCssColor($Project->getConfig('templateCologne.settings.' . $setting));
            if ($color !== '') {
                $css .= "    --_q-controlConf-$property: $color;\n";
            }
        }

        return $css;
    }

    public static function toCssColor(mixed $value): string
    {
        if (!is_string($value) || $value === '') {
            return '';
        }

        if (self::supportsCssColors(Colors::class)) {
            return Colors::toCss($value);
        }

        // Older Core versions only support plain hex colors.
        return preg_match('/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/iD', $value) ? $value : '';
    }

    private static function supportsCssColors(string $class): bool
    {
        return method_exists($class, 'toCss');
    }

    /**
     * Add a suffix to brick css class(es)
     *
     * @param array<int, string> $classes
     *
     * @return string
     */
    public static function convertBrickCSSClass(array $classes): string
    {
        if (count($classes) < 1) {
            return '';
        }

        $text = '';

        foreach ($classes as $classString) {
            $text .= ' brick-container__' . $classString;
        }

        return $text;
    }

    /**
     * Get template setting for given string.
     * By passing setting name you can omit template prefix setting name ("templateCologne.settings.")
     *
     * Usage:
     *   QUI\TemplateCologne\Utils::getSettings('homeLink');
     *   or
     *   QUI\TemplateCologne\Utils::getSettings('templateCologne.settings.homeLink');
     *
     * @param string $settingName
     * @return bool|array<array-key, mixed>|int|string
     */
    public static function getSetting(string $settingName): bool | array | int | string
    {
        if (empty($settingName)) {
            return false;
        }

        if (!str_contains($settingName, 'templateCologne.settings.')) {
            $settingName = 'templateCologne.settings.' . $settingName;
        }

        try {
            $Project = QUI::getRewrite()->getProject();

            if (!$Project instanceof Project) {
                return '';
            }

            return $Project->getConfig($settingName);
        } catch (\Exception $Exception) {
            QUI\System\Log::writeException($Exception);

            return '';
        }
    }
}
