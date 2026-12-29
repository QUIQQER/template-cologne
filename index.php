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

$enableIndependentMenu = $Project->getConfig('templateCologne.settings.enableIndependentMenu');
$independentMenuId = $Project->getConfig('templateCologne.settings.menuId');

// menu setting may be multilingual: JSON {lang: menuId}; a language without
// its own menu falls back to the default language. A plain menu id (old
// format) applies to all languages.
$menuLanguages = json_decode((string)$independentMenuId, true);

if (is_array($menuLanguages)) {
    $independentMenuId = $menuLanguages[$Project->getLang()] ?? '';

    if (empty($independentMenuId)) {
        $defaultLanguage = $Project->getAttribute('default_lang');

        if (is_string($defaultLanguage) || is_int($defaultLanguage)) {
            $independentMenuId = $menuLanguages[$defaultLanguage] ?? '';
        }
    }
}

if ($enableIndependentMenu && $independentMenuId) {
    $menuParams['menuId'] = $independentMenuId;
    $menuParams['showFirstLevelIcons'] = $Project->getConfig('templateCologne.settings.showFirstLevelIcons');
    $menuParams['showStart'] = false;
}

// Site own / independent menu
if ($Site->getAttribute('templateCologne.independentMenuId')) {
    $menuParams['menuId'] = $Site->getAttribute('templateCologne.independentMenuId');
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
$logoWidth = false;

try {
    if ($Logo) {
        $logoWidth = $Logo->getResizeSize(false, $logoHeight)['width'];
    }
} catch (QUI\Exception $Exception) {
    QUI\System\Log::addNotice($Exception->getMessage());
}

$templateSettings['Logo'] = $Logo;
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

// array to assign
$templateSettings['BricksManager'] = QUI\Bricks\Manager::init();
$templateSettings['Project'] = $Project;
$templateSettings['Menu'] = $Menu;
$templateSettings['productPage'] = $productPage;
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

if (!empty($templateSettings['showTopBar'])) {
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
