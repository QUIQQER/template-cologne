<?php

namespace {
    if (PHP_SAPI !== 'cli' || realpath($_SERVER['SCRIPT_FILENAME']) !== __FILE__) {
        return;
    }

    final class QUI
    {
        public static bool $loggedIn;

        public static function getUserBySession(): object
        {
            return (object)['authenticated' => self::$loggedIn];
        }

        public static function getUsers(): object
        {
            return new class {
                public function isAuth(object $user): bool
                {
                    return $user->authenticated;
                }
            };
        }

        public static function getRewrite(): object
        {
            return new class {
                public function getPath(): array
                {
                    return [];
                }
            };
        }
    }

    class Attributes
    {
        public array $attributes = [];

        public function setAttributes(array $attributes): void
        {
            $this->attributes = $attributes;
        }

        public function getAttribute(string $key): mixed
        {
            return $this->attributes[$key] ?? null;
        }

        public function setAttribute(string $key, mixed $value): void
        {
            $this->attributes[$key] = $value;
        }
    }

    final class Project
    {
        public array $settings = [];
        public ?object $logo = null;
        public string $language;
        public array $searchSites = [];
        public int $searchQueries = 0;

        public function getSites(array $query): array
        {
            if ($query !== ['where' => ['type' => 'product-search'], 'limit' => 1]) {
                throw new RuntimeException('Unexpected search site query');
            }

            ++$this->searchQueries;
            return $this->searchSites;
        }

        public function getConfig(string $key): mixed
        {
            return $this->settings[$key] ?? null;
        }

        public function getLang(): string
        {
            return $this->language;
        }

        public function getAttribute(string $key): string
        {
            return $key === 'default_lang' ? 'de' : '';
        }

        public function getLanguages(): array
        {
            return ['de', 'en'];
        }

        public function getMedia(): object
        {
            return new class ($this->logo) {
                public function __construct(private ?object $logo)
                {
                }

                public function getLogoImage(): object|false
                {
                    return $this->logo ?? false;
                }
            };
        }
    }

    final class Page extends Attributes implements QUI\Interfaces\Projects\Site
    {
        public function __construct(public int $id, private Project $project, public array $parent = [])
        {
        }

        public function getId(): int
        {
            return $this->id;
        }

        public function getParent(): Page|false
        {
            if (!$this->parent) {
                return false;
            }

            $parent = new Page(1, $this->project);
            $parent->attributes = $this->parent;
            return $parent;
        }

        public function getProject(): Project
        {
            return $this->project;
        }
    }
}

namespace QUI\ERP\Products\Search {
    final class FrontendSearch
    {
        public const SITETYPE_SEARCH = 'product-search';
    }
}

namespace QUI\Interfaces\Projects {
    interface Site
    {
    }
}

namespace QUI\Utils {
    final class Site
    {
        public static function setRecursiveAttribute(\Page $page, string $key): void
        {
        }
    }
}

namespace QUI\TemplateCologne {
    final class Utils
    {
        public static array $cache = [];

        public static function getHeaderTextStyle(\Project $project, \Page $page): string
        {
            return '';
        }

        public static function getBreadcrumbAttributes(\Project $project): array
        {
            return ['paddingBlock' => 'var(--qui-cologne-breadcrumb-spacing)'];
        }

        public static function getConfig(array $params): array
        {
            $key = $params['Site']->id;
            return self::$cache[$key] ??= ['logoHeight' => 80, 'homeLink' => true];
        }
    }

    final class BreadcrumbSettings
    {
        public static function apply(\Page $page, array $path, array $config): array
        {
            return $config;
        }
    }
}

namespace QUI\Controls {
    final class Breadcrumb
    {
        public function __construct(public array $attributes)
        {
        }
    }
}

namespace QUI\Menu {
    final class MegaMenu
    {
        public function __construct(public array $params)
        {
        }
    }
}

namespace QUI\ERP\Money {
    final class Price
    {
        public function getDisplayPrice(): string
        {
            return '0';
        }
    }
}

namespace QUI\ERP\Currency {
    final class Handler
    {
        public static function getRuntimeCurrency(): string
        {
            return 'EUR';
        }
    }
}

namespace QUI\Bricks {
    final class Manager
    {
        public static function init(): self
        {
            return new self();
        }
    }
}

namespace {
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
        if ($Project->getConfig('templateCologne.settings.enableIndependentMenu') && $expected !== null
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
        foreach ([
            'quiqqer/order:types/orderingProcess',
            'quiqqer/order-simple-checkout:types/simpleCheckout',
            'quiqqer/order:types/shoppingCart'
        ] as $type) {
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
        foreach (['', 'quiqqer/products:types/product', 'quiqqer/products:types/category',
            'quiqqer/productsearch:types/search'] as $type) {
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
}
