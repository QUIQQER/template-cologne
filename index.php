<?php

/**
 * cologne template file
 *
 * @var QUI\Projects\Project $Project
 * @var QUI\Projects\Site $Site
 * @var QUI\Interfaces\Template\EngineInterface $Engine
 * @var QUI\Template $Template
 **/

/**
 * Emotion
 */

QUI\Utils\Site::setRecursiveAttribute($Site, 'image_emotion');
QUI\Utils\Site::setRecursiveAttribute($Site, 'layout');

/**
 * Template config
 */
$templateSettings = QUI\TemplateCologne\Utils::getConfig([
    'Project' => $Project,
    'Template' => $Template,
    'Site' => $Site
]);

$templateSettings = QUI\TemplateCologne\BreadcrumbSettings::apply(
    $Site,
    QUI::getRewrite()->getPath(),
    $templateSettings
);

/**
 * Menu
 */
$menuParams = [
    'showStart' => false,
    'data-show-button-on-desktop' => 1,
    'Project' => $Site->getProject()
];

if (isset($templateSettings['homeLink']) && $templateSettings['homeLink']) {
    $menuParams['showStart'] = true;
}

if (isset($templateSettings['homeLinkText']) && $templateSettings['homeLinkText'] !== '') {
    $menuParams['startText'] = $templateSettings['homeLinkText'];
}

$loggedIn = QUI::getUsers()->isAuth(QUI::getUserBySession());
$menuId = QUI\TemplateCologne\IndependentMenu::getProjectMenuId($Project, $loggedIn);
if ($menuId !== null) {
    $menuParams['menuId'] = $menuId;
    $menuParams['showFirstLevelIcons'] = $Project->getConfig('templateCologne.settings.showFirstLevelIcons');
    $menuParams['showStart'] = false;
}

$inherit = filter_var($Project->getConfig('templateCologne.settings.inheritIndependentMenu'), FILTER_VALIDATE_BOOL);
$siteMenuId = QUI\TemplateCologne\IndependentMenu::getSiteMenuId($Site, $loggedIn, $inherit);
if ($siteMenuId !== null) {
    $menuParams['menuId'] = $siteMenuId;
}

$Menu = new QUI\Menu\MegaMenu($menuParams);

/**
 * Basket button
 */
$createBasketButton = true;
$simpleSiteTypes = [
    'quiqqer/order:types/orderingProcess',
    'quiqqer/order:types/shoppingCart',
    'quiqqer/order-simple-checkout:types/simpleCheckout',
];

if (in_array($Site->getAttribute('type'), $simpleSiteTypes)) {
    $createBasketButton = false;
    $Template->setAttribute('content-header', false);
}

$InitialBasketPrice = new QUI\ERP\Money\Price(0, QUI\ERP\Currency\Handler::getRuntimeCurrency());

$Logo = $Project->getMedia()->getLogoImage();
$logoHeight = $templateSettings['logoHeight'];
$logoWidth = $templateSettings['logoWidth'] ?? false;

try {
    if ($Logo && !$logoWidth) {
        $logoWidth = $Logo->getResizeSize(false, $logoHeight)['width'];
    }
} catch (QUI\Exception $Exception) {
    QUI\System\Log::addNotice($Exception->getMessage());
}

$templateSettings['Logo'] = $Logo;
if ($Logo && $templateSettings['showNav']) {
    $templateSettings['navigationLogoVariants'] = [
        'dark' => QUI\TemplateCologne\Utils::getNavigationLogo(
            $Project->getConfig('templateCologne.settings.logoDark')
        ),
        'transparent' => $templateSettings['navInitialTransparent']
            ? QUI\TemplateCologne\Utils::getNavigationLogo(
                $Project->getConfig('templateCologne.settings.navInitialTransparentLogo')
            )
            : null
    ];
}

$templateSettings['logoHeight'] = $logoHeight;
$templateSettings['logoWidth'] = $logoWidth;
$templateSettings['initialBasketPrice'] = $InitialBasketPrice->getDisplayPrice();
$templateSettings['createBasketButton'] = $createBasketButton;

/* product page - for layouts */
$productPage = false;
switch ($Site->getAttribute('type')) {
    case 'quiqqer/products:types/category':
    case 'quiqqer/productsearch:types/search':
        $productPage = true;
        break;
};

/**
 * Flags
 */
$Flags = new QUI\Bricks\Controls\LanguageSwitches\Flags([
    'Site' => $Site,
    'showFlags' => true,
    'showText' => true,
    'all' => true
]);

/**
 * Langguage and currency swtich
 */
//$LangCurrencySwitch = new \QUI\TemplateCologne\Controls\LangCurrencySwitch();
$LangCurrencySwitch = null;

$breadcrumbAttributes = QUI\TemplateCologne\Utils::getBreadcrumbAttributes($Project);
$templateSettings['Breadcrumb'] = new QUI\Controls\Breadcrumb($breadcrumbAttributes);
$templateSettings['breadcrumbShowTitle'] = $breadcrumbAttributes['showTitle'] ?? false;

// array to assign
$templateSettings['BricksManager'] = QUI\Bricks\Manager::init();
$templateSettings['Project'] = $Project;
$templateSettings['Site'] = $Site;
$templateSettings['headerTextStyle'] = QUI\TemplateCologne\Utils::getHeaderTextStyle($Project, $Site);
$templateSettings['Menu'] = $Menu;
$templateSettings['productPage'] = $productPage;
$templateSettings['includeDemoCss'] = !$productPage
    && $Site->getAttribute('type') !== 'quiqqer/products:types/product'
    && filter_var(
        $Project->getConfig('templateCologne.settings.includeDemoStyling'),
        FILTER_VALIDATE_BOOLEAN
    );
$templateSettings['Flags'] = $Flags;
$templateSettings['LangCurrencySwitch'] = $LangCurrencySwitch;
$templateSettings['countLanguages'] = \count($Project->getLanguages());
$templateSettings['contentTablesScrollable'] = in_array(
    $Project->getConfig('templateCologne.settings.typography.contentTablesScrollable'),
    [true, 1, '1'],
    true
);

$templateSettings['Search'] = new QUI\ERP\Products\Search\Controls\SuggestLazy([
    'globalsearch' => true
]);

$searchMode = $Project->getConfig('templateCologne.settings.search');
$templateSettings['productSearchMode'] = match ($searchMode) {
    'hide', 'inputAndIcon' => $searchMode,
    default => 'input'
};
$templateSettings['hideProductSearch'] = true;

if (!empty($templateSettings['showTopBar']) && $searchMode !== 'hide') {
    $searchSites = $Project->getSites([
        'where' => ['type' => QUI\ERP\Products\Search\FrontendSearch::SITETYPE_SEARCH],
        'limit' => 1
    ]);
    $SearchSite = $searchSites[0] ?? null;

    // Suggest falls back to the project root when no search site exists.
    $templateSettings['hideProductSearch'] = !($SearchSite instanceof QUI\Interfaces\Projects\Site)
        || $SearchSite->getAttribute('quiqqer.products.settings.showFreeText');

    if (!$templateSettings['hideProductSearch']) {
        $templateSettings['Search']->setAttribute('Site', $SearchSite);
    }
}

$Template->setAttributes($templateSettings);

$Engine->assign($templateSettings);
