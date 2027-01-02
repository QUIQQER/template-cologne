<?php

if (PHP_SAPI !== 'cli' || realpath($_SERVER['SCRIPT_FILENAME']) !== __FILE__) {
    return;
}

require __DIR__ . '/TemplateSettings/Site.php';
require __DIR__ . '/TemplateSettings/QUI.php';
require __DIR__ . '/TemplateSettings/Attributes.php';
require __DIR__ . '/TemplateSettings/Project.php';
require __DIR__ . '/TemplateSettings/Page.php';
require __DIR__ . '/TemplateSettings/FrontendSearch.php';
require __DIR__ . '/TemplateSettings/SiteUtils.php';
require __DIR__ . '/TemplateSettings/Utils.php';
require __DIR__ . '/TemplateSettings/BreadcrumbSettings.php';
require __DIR__ . '/TemplateSettings/Breadcrumb.php';
require __DIR__ . '/TemplateSettings/MegaMenu.php';
require __DIR__ . '/TemplateSettings/Price.php';
require __DIR__ . '/TemplateSettings/Handler.php';
require __DIR__ . '/TemplateSettings/Manager.php';

require dirname(__DIR__, 2) . '/src/QUI/TemplateCologne/IndependentMenu.php';
class_alias(Project::class, 'QUI\Projects\Project');
class_alias(Attributes::class, 'QUI\Bricks\Controls\LanguageSwitches\Flags');
class_alias(Attributes::class, 'QUI\ERP\Products\Search\Controls\SuggestLazy');

$Project = new Project();
$prefix = 'templateCologne.settings.';
$Project->settings = [
    $prefix . 'enableIndependentMenu' => true,
    $prefix . 'showFirstLevelIcons' => true,
    $prefix . 'menuId' => '{"de":11,"en":12}',
    $prefix . 'menuIdLoggedIn' => '{"de":21,"en":22}'
];
$normal = 'templateCologne.independentMenuId';
$private = $normal . 'LoggedIn';
$render = static function (Page $Site, bool $loggedIn, ?int $expected): Attributes {
    QUI::$loggedIn = $loggedIn;
    $Project = $Site->getProject();
    $Template = new Attributes();
    $Engine = new class extends Attributes {
        public function assign(array $settings): void
        {
            $this->setAttributes($settings);
        }
    };
    require dirname(__DIR__, 2) . '/index.php';

    $breadcrumb = $Template->getAttribute('Breadcrumb');
    if (
        !$breadcrumb instanceof QUI\Controls\Breadcrumb
        || $breadcrumb !== $Engine->getAttribute('Breadcrumb')
        || $breadcrumb->attributes['paddingBlock'] !== 'var(--qui-cologne-breadcrumb-spacing)'
    ) {
        throw new RuntimeException('Unexpected breadcrumb control');
    }

    $params = $Template->getAttribute('Menu')->params;
    if (($params['menuId'] ?? null) !== $expected || $params['Project'] !== $Project) {
        throw new RuntimeException("Unexpected menu for page $Site->id");
    }
    if ($Template->getAttribute('Site') !== $Site || $Engine->getAttribute('Site') !== $Site) {
        throw new RuntimeException("Incorrect current site for page $Site->id");
    }
    if (isset(QUI\TemplateCologne\Utils::$cache[$Site->id]['Site'])) {
        throw new RuntimeException('Site leaked into configuration cache');
    }
    if (
        $Project->getConfig('templateCologne.settings.enableIndependentMenu') && $expected !== null
        && ($params['showStart'] || !$params['showFirstLevelIcons'])
    ) {
        throw new RuntimeException('Project menu options lost');
    }
    return $Template;
};

foreach (['de' => 1, 'en' => 2] as $language => $id) {
    $Project->language = $language;
    $render(new Page($id, $Project), false, 10 + $id);
    $render(new Page($id, $Project), true, 20 + $id);
    $page = new Page($id, $Project);
    $page->attributes = [$normal => 30 + $id, $private => 40 + $id];
    $render($page, false, 30 + $id);
    $render($page, true, 40 + $id);
}

$Project->settings[$prefix . 'menuIdLoggedIn'] = '{"de":21,"en":""}';
$render(new Page(2, $Project), true, 21);
$Project->settings[$prefix . 'menuIdLoggedIn'] = '{"fr":23}';
$render(new Page(2, $Project), true, 12);
$Project->settings[$prefix . 'menuId'] = '{"de":11}';
$render(new Page(2, $Project), false, 11);
$Project->settings[$prefix . 'menuId'] = 51;
$Project->settings[$prefix . 'menuIdLoggedIn'] = 52;
$render(new Page(2, $Project), false, 51);
$render(new Page(2, $Project), true, 52);
$child = new Page(2, $Project, [$normal => 61, $private => 62]);
$render($child, true, 52);
$Project->settings[$prefix . 'inheritIndependentMenu'] = true;
$render($child, true, 62);
$render($child, false, 61);
$child->attributes[$normal] = 63;
$render($child, true, 62);
$render($child, false, 63);
$Project->settings[$prefix . 'menuIdLoggedIn'] = '{"en":[22]}';
$render(new Page(2, $Project), true, 51);
$Project->settings[$prefix . 'menuIdLoggedIn'] = '052';
$render(new Page(2, $Project), true, 52);
$render(new Page(2, $Project, [$normal => 61]), true, 61);
$Project->settings[$prefix . 'enableIndependentMenu'] = false;
$render(new Page(2, $Project), false, null);
$render(new Page(2, $Project), true, null);
$render($page, true, 42);
echo "24 menu and current site cases passed\n";

// Classic and one-page checkout share the Order site type.
$product = 'quiqqer/products:types/product';
foreach ([false, true] as $loggedIn) {
    $checkoutTypes = [
        'quiqqer/order:types/orderingProcess',
        'quiqqer/order-simple-checkout:types/simpleCheckout',
        'quiqqer/order:types/shoppingCart'
    ];
    foreach ($checkoutTypes as $type) {
        foreach ([$product, $type, $product] as $route) {
            $site = new Page(2, $Project);
            $site->attributes['type'] = $route;
            $template = $render($site, $loggedIn, null);
            if ($template->getAttribute('createBasketButton') !== ($route === $product)) {
                throw new RuntimeException("Unexpected basket visibility for $route");
            }
        }
    }
}
echo "18 guest and account basket visibility cases passed\n";

foreach ([null, '0', '1'] as $setting) {
    $Project->settings[$prefix . 'includeDemoStyling'] = $setting;
    $pageTypes = [
        '',
        'quiqqer/products:types/product',
        'quiqqer/products:types/category',
        'quiqqer/productsearch:types/search'
    ];
    foreach ($pageTypes as $type) {
        $site = new Page(2, $Project);
        $site->attributes['type'] = $type;
        $template = $render($site, false, null);
        if ($template->getAttribute('includeDemoCss') !== ($setting === '1' && $type === '')) {
            throw new RuntimeException("Unexpected demo styling for $type / $setting");
        }
    }
}
echo "12 demo styling cases passed\n";

$current = new Page(2, $Project);
$target = new Page(3, $Project);
QUI\TemplateCologne\Utils::$cache[2]['showTopBar'] = true;
foreach ([null, 'input', 'inputAndIcon', 'hide'] as $mode) {
    $Project->settings[$prefix . 'search'] = $mode;
    foreach (['missing', 'available', 'freeText'] as $state) {
        $target->setAttribute('quiqqer.products.settings.showFreeText', $state === 'freeText');
        $Project->searchSites = $state === 'missing' ? [] : [$target];
        $Project->searchQueries = 0;
        $template = $render($current, false, null);
        $visible = $mode !== 'hide' && $state === 'available';
        if (
            $Project->searchQueries !== ($mode === 'hide' ? 0 : 1)
            || $template->getAttribute('productSearchMode') !== ($mode ?? 'input')
            || $template->getAttribute('hideProductSearch') !== !$visible
            || $template->getAttribute('Search')->getAttribute('Site') !== ($visible ? $target : null)
        ) {
            throw new RuntimeException("Unexpected search state for $mode / $state");
        }
    }
}
echo "12 product search cases passed\n";

foreach ([3.0, 0.5] as $ratio) {
    $Project->logo = new class ($ratio) {
        public function __construct(private float $ratio)
        {
        }

        public function getResizeSize(int|false $width, int $height): array
        {
            if ($width !== false || $height !== 72) {
                throw new RuntimeException('Expected proportional logo sizing');
            }
            return ['width' => (int)($height * $this->ratio)];
        }
    };
    foreach ([false, 160] as $configuredWidth) {
        QUI\TemplateCologne\Utils::$cache[2] = [
            'logoHeight' => 72,
            'logoWidth' => $configuredWidth,
            'showNav' => false
        ];
        $Template = $render(new Page(2, $Project), false, null);
        $expected = $configuredWidth ?: (int)(72 * $ratio);
        if ($Template->getAttribute('logoWidth') !== $expected || $Template->getAttribute('logoHeight') !== 72) {
            throw new RuntimeException('Incorrect logo dimensions');
        }
    }
}
echo "4 wide and portrait logo cases passed\n";
