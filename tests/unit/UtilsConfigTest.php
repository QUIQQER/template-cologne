<?php

namespace QUI\TemplateCologne\Tests\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use QUI;
use QUI\Projects\Project;
use QUI\Projects\Site;
use QUI\TemplateCologne\Utils;

class UtilsConfigTest extends TestCase
{
    /** @var list<string> */
    private array $cacheNames = [];

    public function testOverlineSettingsUseValidatedProjectValues(): void
    {
        $config = $this->getConfig('layout/noSidebar', [
            'templateCologne.settings.overline.style' => 'dot',
            'templateCologne.settings.overline.textColor' => 'primary'
        ]);
        self::assertSame('dot', $config['overlineStyle']);
        self::assertSame('primary', $config['overlineColor']);

        $invalid = $this->getConfig('layout/noSidebar', [
            'templateCologne.settings.overline.style' => 'invalid',
            'templateCologne.settings.overline.textColor' => 'invalid'
        ]);
        self::assertSame('line', $invalid['overlineStyle']);
        self::assertSame('neutral', $invalid['overlineColor']);
    }

    public function testFullWidthPageAppearanceRespectsFooterVisibility(): void
    {
        $settings = [
            'templateCologne.settings.breadcrumb.appearance' => 'pill-border',
            'templateCologne.settings.breadcrumb.spacing' => 'large',
            'templateCologne.settings.footer.backgroundImageEnabled' => true,
            'templateCologne.settings.footer.backgroundImage' => 'image',
            'templateCologne.settings.footer.backgroundImageFit' => 'contain',
            'templateCologne.settings.footer.backgroundImagePosition' => 'right bottom'
        ];
        $config = $this->getConfig('layout/fullWidth', $settings);
        self::assertSame('pill-border', $config['breadcrumbAppearance']);
        self::assertSame('2rem', $config['breadcrumbSpacing']);
        self::assertSame('image', $config['footerBackgroundImage']);
        self::assertSame('contain', $config['footerBackgroundFit']);
        self::assertSame('right bottom', $config['footerBackgroundPosition']);

        $hidden = $this->getConfig('layout/fullWidth', $settings, [], true, false);
        self::assertSame('', $hidden['footerBackgroundImage']);
    }

    protected function tearDown(): void
    {
        foreach ($this->cacheNames as $cacheName) {
            QUI\Cache\Manager::clear($cacheName);
        }

        parent::tearDown();
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function layoutProvider(): iterable
    {
        yield 'start page' => ['layout/startPage', 'layout-start-page'];
        yield 'wide content' => ['layout/noSidebar', 'layout-no-sidebar'];
        yield 'full width' => ['layout/fullWidth', 'layout-no-sidebar'];
        yield 'thin content' => ['layout/noSidebarThin', 'layout-no-sidebar layout-no-sidebar-thin'];
        yield 'right sidebar' => ['layout/rightSidebar', 'layout-right-sidebar'];
        yield 'left sidebar' => ['layout/leftSidebar', 'layout-left-sidebar'];
    }

    #[DataProvider('layoutProvider')]
    public function testConfigMapsEveryLayoutAndProducesSettingsCss(
        string $layout,
        string $expectedSiteType
    ): void {
        $config = $this->getConfig($layout);

        self::assertSame($expectedSiteType, $config['siteType']);
        self::assertSame('afterNav', $config['header']);
        self::assertSame('both', $config['pageTitle']);
        self::assertSame('enable', $config['settings.pageShortDesc']);
        self::assertSame('type-quiqqer-products-types-list', $config['typeClass']);
        self::assertSame('openSmallBasket', $config['basketAction']);
        self::assertSame('openShoppingCart', $config['basketMobileAction']);
        self::assertStringContainsString('--qui-nav-height: 72px', $config['settingsCSS']);
        self::assertStringContainsString('max-width: 900px', $config['settingsCSS']);
        self::assertStringContainsString('--qui-cologne-page-header-min-height: 320px;', $config['settingsCSS']);
        self::assertStringContainsString('--qui-header-img-position: center center;', $config['settingsCSS']);
        self::assertStringContainsString('min-height: var(--qui-cologne-page-header-min-height);', $config['settingsCSS']);
        self::assertStringContainsString('object-position: var(--qui-header-img-position);', $config['settingsCSS']);
    }

    public function testLogoWidthRequiresAPositiveInteger(): void
    {
        foreach (['', 0, -1, '12px', '1.5', '160'] as $width) {
            $config = $this->getConfig('layout/noSidebar', [
                'templateCologne.settings.logoWidth' => $width
            ]);
            self::assertSame($width === '160' ? 160 : false, $config['logoWidth']);
            self::assertSame($width === '160', str_contains($config['settingsCSS'], '--qui-cologne-logo-width: 160px;'));
        }
    }

    public function testTransparentNavigationRequiresAnImageAfterTheMenu(): void
    {
        $settings = ['templateCologne.settings.navInitialTransparent' => true];
        $image = ['image_emotion' => 'image'];

        self::assertTrue($this->getConfig('layout/noSidebar', $settings, $image)['navInitialTransparent']);
        self::assertFalse($this->getConfig('layout/noSidebar', $settings)['navInitialTransparent']);
        self::assertFalse($this->getConfig('layout/noSidebar', [], $image)['navInitialTransparent']);
        self::assertFalse($this->getConfig('layout/noSidebar', $settings, $image, false)['navInitialTransparent']);

        $image['templateCologne.header'] = 'beforeContent';
        self::assertFalse($this->getConfig('layout/noSidebar', $settings, $image)['navInitialTransparent']);
    }

    public function testOnlySavedPalettesOverrideComponentDefaults(): void
    {
        $configured = $this->getConfig('layout/noSidebar', [
            'quiqqer.colors.palette' => '{"version":2,"colors":{"primary":{"value":"#123456"}}}'
        ]);
        $reset = $this->getConfig('layout/noSidebar');
        foreach (['primary', 'background'] as $role) {
            $mapping = "--_q-controlConf-cologne-$role: var(--qui-project-color-$role);";
            self::assertStringContainsString($mapping, $configured['settingsCSS']);
            self::assertStringNotContainsString($mapping, $reset['settingsCSS']);
        }
    }

    public function testPrimaryContrastAndButtonColorAreIndependent(): void
    {
        $config = $this->getConfig('layout/noSidebar', [
            'templateCologne.settings.colorMainContrast' => '#111111',
            'templateCologne.settings.buttonFontColor' => '#222222'
        ]);
        self::assertStringContainsString('--_q-controlConf-cologne-primary-contrast: #111111;', $config['settingsCSS']);
        self::assertStringContainsString('--_q-controlConf-cologne-buttonColor: #222222;', $config['settingsCSS']);
    }

    public function testNavigationAndFooterSettingsProduceIndependentCssVariables(): void
    {
        $config = $this->getConfig('layout/noSidebar', [
            'templateCologne.settings.navAlignment' => 'right',
            'templateCologne.settings.navLink' => '#123456',
            'templateCologne.settings.colorFooterLinkHover' => '#654321'
        ]);

        self::assertStringContainsString('--_q-controlConf-nav-alignment: flex-end;', $config['settingsCSS']);
        self::assertStringContainsString('--_q-controlConf-nav-link: #123456;', $config['settingsCSS']);
        self::assertStringContainsString('--_q-controlConf-footer-link-hover: #654321;', $config['settingsCSS']);
        self::assertStringNotContainsString('--_q-controlConf-footer-link:', $config['settingsCSS']);
    }

    public function testEachSidebarInheritsItsOwnShortDescriptionSetting(): void
    {
        $settings = [
            'templateCologne.settings.shortDescLeftSidebar' => true,
            'templateCologne.settings.shortDescRightSidebar' => false
        ];
        $attributes = ['templateCologne.pageDesc' => 'default'];

        $left = $this->getConfig('layout/leftSidebar', $settings, $attributes);
        $right = $this->getConfig('layout/rightSidebar', $settings, $attributes);

        self::assertTrue($left['settings.pageShortDesc']);
        self::assertFalse($right['settings.pageShortDesc']);
    }

    /**
     * @return iterable<string, array{string, bool, bool, bool, bool}>
     */
    public static function checkoutAppearanceProvider(): iterable
    {
        yield 'compact' => ['compact', false, false, true, true];
        yield 'full' => ['full', true, false, true, true];
        yield 'minimal' => ['minimal', false, true, false, false];
        yield 'unknown falls back to minimal' => ['unknown', false, true, false, false];
    }

    #[DataProvider('checkoutAppearanceProvider')]
    public function testConfigAppliesCheckoutAppearance(
        string $appearance,
        bool $showBreadcrumb,
        bool $minimalDesign,
        bool $showNavigation,
        bool $showFooter
    ): void {
        $config = $this->getConfig(
            'layout/noSidebar',
            [
                'templateCologne.settings.checkoutAppearance' => $appearance
            ],
            [
                'type' => 'quiqqer/order:types/shoppingCart',
                'templateCologne.header' => false,
                'templateCologne.pageTitle' => false,
                'templateCologne.pageDesc' => false
            ]
        );

        self::assertSame($showBreadcrumb, $config['showBreadcrumb']);
        self::assertSame($minimalDesign, $config['minimalDesign']);
        self::assertSame($showNavigation, $config['showNav']);
        self::assertSame($showFooter, $config['showFooter']);
        self::assertSame(
            $minimalDesign ? 'type-minimal-design' : '',
            $config['minimalDesignClass']
        );
    }

    /**
     * @return iterable<string, array{string, bool, bool}>
     */
    public static function languageCurrencyProvider(): iterable
    {
        yield 'only currency' => ['onlyCurrency', false, true];
        yield 'only language' => ['onlyLang', true, false];
        yield 'disabled' => ['disabled', false, false];
        yield 'combined' => ['currencyAndLang', true, true];
        yield 'unknown defaults to combined' => ['unexpected', true, true];
    }

    #[DataProvider('languageCurrencyProvider')]
    public function testConfigMapsLanguageAndCurrencyVisibility(
        string $controlType,
        bool $showLanguage,
        bool $showCurrency
    ): void {
        $config = $this->getConfig('layout/noSidebar', [
            'templateCologne.settings.currencyLangSwitch.controlType' => $controlType
        ]);

        self::assertSame($showLanguage, $config['showTopbarLanguageSwitch']);
        self::assertSame($showCurrency, $config['showTopbarCurrencySwitch']);
    }

    public function testNavigationStylesAndWidthUseSafeDefaults(): void
    {
        $defaults = $this->getConfig('layout/noSidebar', []);
        self::assertSame('default', $defaults['navStyle']);
        self::assertStringNotContainsString('--_q-controlConf-nav-max-width:', $defaults['settingsCSS']);

        foreach (['pill', 'defaultWithBigButtons', 'style1'] as $style) {
            $config = $this->getConfig('layout/noSidebar', [
                'templateCologne.settings.navStyle' => $style,
                'templateCologne.settings.navMaxWidth' => 1200
            ]);
            self::assertSame($style === 'style1' ? 'default' : $style, $config['navStyle']);
            self::assertStringContainsString('--_q-controlConf-nav-max-width: 1200px;', $config['settingsCSS']);
        }
    }

    public function testNavigationSettingsRespectTheFooterAndProjectLanguage(): void
    {
        $settings = [
            'templateCologne.settings.currencyLangSwitch.languagePosition' => 'both',
            'templateCologne.settings.navAutoHide' => '1',
            'templateCologne.settings.accountPosition' => 'before',
            'templateCologne.settings.logoTitle' => '{"en":"Shop & Market","de":"Laden"}'
        ];
        $config = $this->getConfig('layout/noSidebar', $settings);
        self::assertTrue($config['showFooterLanguageSwitch']);
        self::assertTrue($config['showTopbarLanguageSwitch']);
        self::assertTrue($config['navAutoHide']);
        self::assertSame('before', $config['accountPosition']);
        self::assertSame('Shop & Market', $config['logoTitle']);

        $hidden = $this->getConfig('layout/noSidebar', $settings, [], true, false);
        self::assertFalse($hidden['showFooterLanguageSwitch']);
        self::assertTrue($hidden['showTopbarLanguageSwitch']);
    }

    public function testConfigAppliesNavigationAndApplicationOverrides(): void
    {
        $config = $this->getConfig(
            'layout/noSidebar',
            [
                'templateCologne.settings.basketStyle' => 'compact',
                'templateCologne.settings.basketAction' => 'openOrderProcessUrl',
                'templateCologne.settings.basketMobileAction' => 'openOrderProcessUrl',
                'templateCologne.settings.homeLink' => true,
                'templateCologne.settings.homeLinkText' => '{"en":"Store"}',
                'templateCologne.settings.showNavAfterScroll' => 120,
                'templateCologne.settings.setMenuPosBackOnInit' => true
            ],
            [
                'templateCologne.pageCustomClass' => 'seasonal',
                'templateCologne.largeSpacing' => true
            ],
            false,
            false
        );

        self::assertFalse($config['showTopBar']);
        self::assertFalse($config['showNav']);
        self::assertFalse($config['showFooter']);
        self::assertSame('compact', $config['basketStyle']);
        self::assertSame('openOrderProcessUrl', $config['basketAction']);
        self::assertSame('openOrderProcessUrl', $config['basketMobileAction']);
        self::assertTrue($config['homeLink']);
        self::assertSame('Store', $config['homeLinkText']);
        self::assertSame(120, $config['showNavAfterScroll']);
        self::assertTrue($config['showMenuSmooth']);
        self::assertTrue($config['setMenuPosBackOnInit']);
        self::assertSame('seasonal templateCologne__seasonal', $config['pageCustomClass']);
        self::assertStringContainsString('--_q-controlConf-main-spacing-bottom: 5em;', $config['settingsCSS']);
    }

    public function testMobileHeightAndIndependentMainSpacing(): void
    {
        $settings = [
            'templateCologne.settings.headerHeightMobile' => 180,
            'templateCologne.settings.mainContentSpacingTop' => 'small',
            'templateCologne.settings.mainContentSpacingBottom' => 'large'
        ];
        $attributes = [
            'templateCologne.mainContent.spacingTop' => 'disabled',
            'templateCologne.mainContent.spacingBottom' => 'inherit'
        ];
        $css = $this->getConfig('layout/noSidebarThin', $settings, $attributes)['settingsCSS'];
        self::assertStringContainsString('--qui-cologne-page-header-min-height-mobile: 180px;', $css);
        self::assertStringContainsString('--_q-controlConf-main-spacing-top: 0;', $css);
        self::assertStringContainsString('--_q-controlConf-main-spacing-bottom: calc(var(--qui-cologne-row-spacer) * 3);', $css);
        self::assertStringNotContainsString('.control-template', $css);

        $settings['templateCologne.settings.headerHeightMobile'] = '';
        $css = $this->getConfig('layout/noSidebarThin', $settings, $attributes)['settingsCSS'];
        self::assertStringNotContainsString('--qui-cologne-page-header-min-height-mobile:', $css);
        self::assertStringContainsString('var(--qui-cologne-page-header-min-height-mobile, var(--qui-cologne-page-header-min-height))', $css);
    }

    public function testSiteThresholdAndFooterBarReachTemplateConfiguration(): void
    {
        $settings = [
            'templateCologne.settings.showNavAfterScroll' => 120,
            'templateCologne.settings.showToTopBar' => '1',
            'templateCologne.settings.toTopBarStyle' => 'outline-light'
        ];
        $site = ['templateCologne.showNavAfterScroll' => '0'];
        $config = $this->getConfig('layout/noSidebar', $settings, $site);

        self::assertSame(0, $config['showNavAfterScroll']);
        self::assertTrue($config['navFromTop']);
        self::assertFalse($config['showMenuSmooth']);
        self::assertTrue($config['showToTopBar']);
        self::assertSame('outline-light', $config['toTopBarStyle']);

        $hidden = $this->getConfig('layout/noSidebar', $settings, [], true, false);
        self::assertFalse($hidden['showToTopBar']);
        self::assertSame(120, $hidden['showNavAfterScroll']);
        self::assertFalse($hidden['navFromTop']);
    }

    public function testConfigBuildsLocalizedPredefinedFooterLinks(): void
    {
        $standardSites = [];
        $siteDefinitions = [
            'quiqqer/products:types/search' => ['Search', '/search'],
            'quiqqer/sitetypes:types/legalnotes' => ['Legal notes', '/legal'],
            'quiqqer/sitetypes:types/privacypolicy' => ['Privacy', '/privacy'],
            'quiqqer/sitetypes:types/generalTermsAndConditions' => ['Terms', '/terms']
        ];

        foreach ($siteDefinitions as $type => [$title, $url]) {
            $Site = $this->createMock(Site::class);
            $Site->method('getAttribute')->with('title')->willReturn($title);
            $Site->method('getUrlRewritten')->willReturn($url);
            $standardSites[$type] = [$Site];
        }

        $config = $this->getConfig(
            'layout/noSidebar',
            [
                'templateCologne.settings.predefinedFooter.shortText' => true,
                'templateCologne.settings.predefinedFooter.shortText.title' => '{"en":"About us"}',
                'templateCologne.settings.predefinedFooter.urlList' => true,
                'templateCologne.settings.predefinedFooter.urlList.title' => '{"en":"Useful links"}',
                'templateCologne.settings.predefinedFooter.urlList.showStandardSites' => true
            ],
            [],
            true,
            true,
            $standardSites
        );

        self::assertSame(['title' => 'About us'], $config['shortText']);
        self::assertSame('Useful links', $config['urlList']['title']);
        self::assertSame([], $config['urlList']['sites']);
        self::assertSame(['title' => 'Search', 'url' => '/search'], $config['urlList']['productSearch']);
        self::assertSame(['title' => 'Legal notes', 'url' => '/legal'], $config['urlList']['legalNotes']);
        self::assertSame(['title' => 'Privacy', 'url' => '/privacy'], $config['urlList']['privacyPolicy']);
        self::assertSame(['title' => 'Terms', 'url' => '/terms'], $config['urlList']['generalTermsAndConditions']);
    }

    /**
     * @return array<string, mixed>
     */
    private function getConfig(
        string $layout,
        array $settingsOverrides = [],
        array $attributeOverrides = [],
        bool $templateHeader = true,
        bool $templateFooter = true,
        array $standardSites = []
    ): array {
        $settings = [
            'templateCologne.settings.logoHeight' => '72',
            'templateCologne.settings.headerStartPage' => 'beforeContent',
            'templateCologne.settings.pageTitleStartPage' => 'header',
            'templateCologne.settings.shortDescStartPage' => true,
            'templateCologne.settings.showBreadcrumbStartPage' => true,
            'templateCologne.settings.headerNoSidebar' => 'beforeContent',
            'templateCologne.settings.pageTitleNoSidebar' => 'header',
            'templateCologne.settings.shortDescNoSidebar' => true,
            'templateCologne.settings.showBreadcrumbNoSidebar' => true,
            'templateCologne.settings.headerNoSidebarThin' => 'beforeContent',
            'templateCologne.settings.pageTitleNoSidebarThin' => 'header',
            'templateCologne.settings.shortDescNoSidebarThin' => true,
            'templateCologne.settings.showBreadcrumbNoSidebarThin' => true,
            'templateCologne.settings.headerRightSidebar' => 'beforeContent',
            'templateCologne.settings.pageTitleRightSidebar' => 'header',
            'templateCologne.settings.shortDescRightSidebar' => true,
            'templateCologne.settings.showBreadcrumbRightSidebar' => true,
            'templateCologne.settings.headerLeftSidebar' => 'beforeContent',
            'templateCologne.settings.pageTitleLeftSidebar' => 'header',
            'templateCologne.settings.shortDescLeftSidebar' => true,
            'templateCologne.settings.showBreadcrumbLeftSidebar' => true,
            'templateCologne.settings.basketAction' => 'invalid-action',
            'mobileMenu.settings.breakPoint' => 900,
            'templateCologne.settings.headerImagePosition' => 'center center',
            'templateCologne.settings.headerHeight' => 320,
            'templateCologne.settings.currencyLangSwitch.controlType' => 'currencyAndLang'
        ];

        $settings = array_replace($settings, $settingsOverrides);
        $projectName = 'phpunit-template-cologne-' . md5(serialize([
            $layout,
            $settingsOverrides,
            $attributeOverrides,
            $templateHeader,
            $templateFooter
        ]));
        $Project = $this->createMock(Project::class);
        $Project->method('getName')->willReturn($projectName);
        $Project->method('getLang')->willReturn('en');
        $Project->method('getLanguages')->willReturn(['en', 'de']);
        $Project->method('getConfig')->willReturnCallback(
            static fn(string $name): mixed => $settings[$name] ?? false
        );
        $Project->method('getSites')->willReturnCallback(
            static function (array $params) use ($standardSites): array {
                $type = $params['where']['type']['value'] ?? '';

                return $standardSites[$type] ?? [];
            }
        );

        $attributes = [
            'layout' => $layout,
            'type' => 'quiqqer/products:types/list',
            'templateCologne.header' => 'afterNav',
            'templateCologne.pageTitle' => 'both',
            'templateCologne.pageDesc' => 'enable',
            'templateCologne.pageCustomClass' => false,
            'templateCologne.largeSpacing' => false
        ];
        $attributes = array_replace($attributes, $attributeOverrides);
        $Site = $this->createMock(Site::class);
        $Site->method('getId')->willReturn(crc32($layout));
        $Site->method('getAttribute')->willReturnCallback(
            static fn(string $name): mixed => $attributes[$name] ?? false
        );

        $Template = $this->createMock(QUI\Template::class);
        $Template->method('getAttribute')->willReturnCallback(
            static fn(string $name): bool => match ($name) {
                'template-header' => $templateHeader,
                'template-footer' => $templateFooter,
                default => false
            }
        );

        $cacheName = 'quiqqer/templateCologne/' . md5(
            $Site->getId() . $Project->getName() . $Project->getLang()
        );
        $this->cacheNames[] = $cacheName;
        $this->cacheNames[] = Utils::sharedCachePath($Project);
        QUI\Cache\Manager::clear(Utils::sharedCachePath($Project));
        QUI\Cache\Manager::clear($cacheName);

        return Utils::getConfig([
            'Site' => $Site,
            'Project' => $Project,
            'Template' => $Template
        ]);
    }
}
