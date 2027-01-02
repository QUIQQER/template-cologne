<?php

namespace QUI\Projects {
    final class Project
    {
        public array $settings = [];
        public string $lang = 'de';
        public array $languages = ['de', 'en'];

        public function getLanguages(): array
        {
            return $this->languages;
        }

        public function getConfig(string $name): mixed
        {
            return $this->settings[$name] ?? false;
        }

        public function getLang(): string
        {
            return $this->lang;
        }
    }
}

namespace {
    use QUI\Projects\Project;
    use QUI\TemplateCologne\Utils;

    if (PHP_SAPI !== 'cli' || realpath($_SERVER['SCRIPT_FILENAME']) !== __FILE__) {
        return;
    }

    require dirname(__DIR__, 2) . '/src/QUI/TemplateCologne/Utils.php';

    $Project = new Project();
    $prefix = 'templateCologne.settings.';
    $defaults = ['paddingBlock' => 'var(--qui-cologne-breadcrumb-spacing)'];
    if (Utils::getBreadcrumbAttributes($Project) !== $defaults) {
        throw new RuntimeException('Unexpected breadcrumb defaults');
    }

    foreach ([
        [null, null, 'line', 'neutral'],
        ['invalid', 'invalid', 'line', 'neutral'],
        ['dot', 'primary', 'dot', 'primary'],
        ['number', 'neutral', 'number', 'neutral'],
        ['hash-fa', 'primary', 'hash-fa', 'primary']
    ] as [$style, $color, $expectedStyle, $expectedColor]) {
        $Project->settings[$prefix . 'overline.style'] = $style;
        $Project->settings[$prefix . 'overline.textColor'] = $color;
        $actual = Utils::getOverlineSettings($Project);
        if ($actual['overlineStyle'] !== $expectedStyle || $actual['overlineColor'] !== $expectedColor) {
            throw new RuntimeException('Unexpected overline settings');
        }
    }
    echo "5 overline settings cases passed\n";

    $Project->settings[$prefix . 'breadcrumb.titleText'] = '{"de":" Pfad ","en":"Path"}';
    $Project->settings[$prefix . 'breadcrumb.firstItemText'] = '{"de":"Start"}';
    $Project->settings[$prefix . 'breadcrumb.fontSize'] = 'lg';
    $Project->settings[$prefix . 'breadcrumb.separator'] = ' / ';
    $Project->settings[$prefix . 'breadcrumb.lastItemStyle'] = 'primary-bold';
    foreach (['de' => 'Pfad', 'en' => 'Path'] as $language => $title) {
        $Project->lang = $language;
        foreach (['enable' => true, 'disable' => false] as $setting => $enabled) {
            $Project->settings[$prefix . 'breadcrumb.showTitle'] = $setting;
            $expected = $defaults + [
                'showTitle' => $enabled,
                'fontSize' => 'lg',
                'lastItemStyle' => 'primary-bold',
                'titleText' => $title
            ];
            if ($language === 'de') {
                $expected['firstItemText'] = 'Start';
            }
            $expected['separator'] = '/';
            if (Utils::getBreadcrumbAttributes($Project) !== $expected) {
                throw new RuntimeException("Unexpected breadcrumb attributes for $language and $setting");
            }
        }
    }
    $Project->lang = 'de';
    echo "5 breadcrumb control cases passed\n";

    foreach (['none', 'default', 'subtle-surface', 'pill-surface', 'pill-border', 'invalid'] as $appearance) {
        $Project->settings[$prefix . 'breadcrumb.appearance'] = $appearance;
        foreach ([
            'disabled' => '0',
            'small' => '0.5rem',
            'normal' => '1rem',
            'large' => '2rem',
            'invalid' => '1rem'
        ] as $spacing => $padding) {
            $Project->settings[$prefix . 'breadcrumb.spacing'] = $spacing;
            $actual = Utils::getPageAppearance($Project, true);
            $expected = $appearance === 'invalid' ? 'default' : $appearance;
            if ($actual['breadcrumbAppearance'] !== $expected || $actual['breadcrumbSpacing'] !== $padding) {
                throw new RuntimeException("Unexpected breadcrumb settings for $appearance and $spacing");
            }
        }
    }

    $imageKey = $prefix . 'footer.backgroundImage';
    $Project->settings[$imageKey] = ' image ';
    foreach ([[false, true], [true, false]] as [$enabled, $visible]) {
        $Project->settings[$imageKey . 'Enabled'] = $enabled;
        if (Utils::getPageAppearance($Project, $visible)['footerBackgroundImage'] !== '') {
            throw new RuntimeException('Hidden footer image');
        }
    }
    $Project->settings[$imageKey . 'Enabled'] = '1';
    $Project->settings[$imageKey] = '  ';
    if (Utils::getPageAppearance($Project, true)['footerBackgroundImage'] !== '') {
        throw new RuntimeException('Empty footer image');
    }
    $Project->settings[$imageKey] = ' image ';
    foreach (['cover', 'contain', 'invalid'] as $fit) {
        foreach (['left top', 'center center', 'right bottom', 'invalid'] as $position) {
            $Project->settings[$imageKey . 'Fit'] = $fit;
            $Project->settings[$imageKey . 'Position'] = $position;
            $actual = Utils::getPageAppearance($Project, true);
            if (
                $actual['footerBackgroundImage'] !== 'image'
                || $actual['footerBackgroundFit'] !== ($fit === 'invalid' ? 'cover' : $fit)
                || $actual['footerBackgroundPosition'] !== ($position === 'invalid' ? 'center center' : $position)
            ) {
                throw new RuntimeException("Unexpected footer image settings for $fit and $position");
            }
        }
    }
    echo "30 breadcrumb and 15 footer appearance cases passed\n";

    $defaults = Utils::getNavigationSettings($Project, true);
    if ($defaults['accountPosition'] !== 'topbar' || $defaults['navAutoHide'] ||
        !$defaults['showTopbarLanguageSwitch'] || $defaults['showFooterLanguageSwitch']) {
        throw new RuntimeException('Navigation defaults changed');
    }

    foreach (['default', 'defaultWithBigButtons', 'pill', 'style1', 'pill" onclick="alert(1)'] as $style) {
        $Project->settings[$prefix . 'navStyle'] = $style;
        $expected = in_array($style, ['defaultWithBigButtons', 'pill'], true) ? $style : 'default';
        if (Utils::getNavigationSettings($Project, true)['navStyle'] !== $expected) {
            throw new RuntimeException('Unexpected navigation style');
        }
    }

    $Project->settings[$prefix . 'showNavAfterScroll'] = 120;
    foreach (['', null, false, ' ', -1, '12px', '0', 0, '025'] as $value) {
        $config = Utils::getNavigationSettings($Project, true, $value);
        $expected = match ($value) {
            '0', 0 => 0,
            '025' => 25,
            default => 120
        };
        if ($config['showNavAfterScroll'] !== $expected ||
            $config['navFromTop'] !== ($expected === 0) ||
            $config['showMenuSmooth'] !== ($expected > 0)) {
            throw new RuntimeException('Unexpected site navigation threshold');
        }
    }

    $Project->settings[$prefix . 'showNavAfterScroll'] = 0;
    $config = Utils::getNavigationSettings($Project, true);
    if ($config['navFromTop'] || $config['showToTopBar'] || $config['toTopBarStyle'] !== 'default') {
        throw new RuntimeException('Unexpected project defaults');
    }

    $Project->settings[$prefix . 'showToTopBar'] = '1';
    foreach (['default', 'outline', 'outline-light', 'badge', 'dashed', 'stacked', 'invalid'] as $style) {
        $Project->settings[$prefix . 'toTopBarStyle'] = $style;
        $config = Utils::getNavigationSettings($Project, true);
        $expected = $style === 'invalid' ? 'default' : $style;
        if (!$config['showToTopBar'] || $config['toTopBarStyle'] !== $expected ||
            Utils::getNavigationSettings($Project, false)['showToTopBar']) {
            throw new RuntimeException("Unexpected footer bar settings for $style");
        }
    }

    foreach (['onlyLang', 'onlyCurrency', 'currencyAndLang', 'disabled'] as $mode) {
        $Project->settings[$prefix . 'currencyLangSwitch.controlType'] = $mode;
        foreach (['topbar', 'footer', 'both'] as $position) {
            $Project->settings[$prefix . 'currencyLangSwitch.languagePosition'] = $position;
            foreach ([true, false] as $footer) {
                $config = Utils::getNavigationSettings($Project, $footer);
                $language = $mode === 'onlyLang' || $mode === 'currencyAndLang';
                $currency = $mode === 'onlyCurrency' || $mode === 'currencyAndLang';
                if ($config['showTopbarCurrencySwitch'] !== $currency ||
                    $config['showTopbarLanguageSwitch'] !== ($language && $position !== 'footer') ||
                    $config['showFooterLanguageSwitch'] !== ($footer && $language && $position !== 'topbar')) {
                    throw new RuntimeException("Unexpected switch settings for $mode / $position");
                }
            }
        }
    }

    foreach ([
        'flag' => [true, false],
        'text' => [false, 'abbreviation'],
        'flagAndText' => [true, 'abbreviation'],
        'invalid' => [true, false]
    ] as $display => $expected) {
        $Project->settings[$prefix . 'currencyLangSwitch.languageDisplay'] = $display;
        $config = Utils::getNavigationSettings($Project, true);
        if (
            $config['languageDisplay'] !== ($display === 'invalid' ? 'default' : $display)
            || [$config['languageButtonShowFlag'], $config['languageButtonText']] !== $expected
        ) {
            throw new RuntimeException("Unexpected language button for $display");
        }
    }

    $Project->settings[$prefix . 'social.facebook'] = ' https://example.test/shop?ref=1&lang=en ';
    $Project->settings[$prefix . 'social.x'] = 'javascript:alert(1)';
    $Project->settings[$prefix . 'social.instagram'] = '#';
    $Project->settings[$prefix . 'social.linkedin'] = 'https://example.test/"onclick';
    $Project->settings[$prefix . 'social.youtube'] = '//example.test';
    $Project->settings[$prefix . 'social.github'] = 'https://example.test/shop?ref=1&lang=en';
    foreach (['legacy', 'configured', 'disabled'] as $mode) {
        $Project->settings[$prefix . 'social.nav'] = $mode;
        $config = Utils::getNavigationSettings($Project, true);
        $expected = $mode === 'configured' ? [
            'Facebook' => ['url' => 'https://example.test/shop?ref=1&lang=en', 'icon' => 'fa-square-facebook']
        ] : [];
        if (
            $config['useTopbarSocialContent'] !== ($mode === 'legacy')
            || $config['navigationSocialLinks'] !== $expected
        ) {
            throw new RuntimeException("Unexpected navigation links for $mode");
        }
    }

    $demo = simplexml_load_file(dirname(__DIR__, 2) . '/demodata.xml', SimpleXMLElement::class, LIBXML_NONET);
    $content = $demo->xpath('//brick[@identifier="brick.footer.logoAndSocial"]/attributes/attribute[@name="content"]');
    $brickHtml = (string)$content[0];
    $emptyProject = new Project();
    $Project->settings[$prefix . 'social.facebook'] = 'http://www.facebook.com';
    unset($Project->settings[$prefix . 'social.github']);
    foreach (['configured', 'disabled'] as $mode) {
        $Project->settings[$prefix . 'social.nav'] = $mode;
        $emptyProject->settings[$prefix . 'social.nav'] = $mode;
        foreach (['0', '1'] as $footerEnabled) {
            $Project->settings[$prefix . 'social.show.footer'] = $footerEnabled;
            $emptyProject->settings[$prefix . 'social.show.footer'] = $footerEnabled;
            foreach ([true, false] as $largeFooter) {
                $empty = Utils::getNavigationSettings($emptyProject, $largeFooter);
                if ($empty['navigationSocialLinks'] || $empty['footerSocialLinks']) {
                    throw new RuntimeException('Empty settings must not create social groups');
                }
                $config = Utils::getNavigationSettings($Project, $largeFooter);
                $navigation = $mode === 'configured';
                $footer = $largeFooter && $footerEnabled === '1';
                if (
                    count($config['navigationSocialLinks']) !== (int)$navigation
                    || count($config['footerSocialLinks']) !== (int)$footer
                ) {
                    throw new RuntimeException('Social links must follow independent settings');
                }
                if (Utils::filterFooterSocialLinks($config['footerSocialLinks'], $brickHtml) !== []) {
                    throw new RuntimeException('The demo brick already renders the configured Facebook link');
                }
            }
        }
    }
    echo "8 social settings combinations with empty links and the demo brick passed\n";

    $Project->languages = ['de'];
    $Project->settings[$prefix . 'currencyLangSwitch.controlType'] = 'currencyAndLang';
    $config = Utils::getNavigationSettings($Project, true);
    if ($config['showTopbarLanguageSwitch'] || $config['showFooterLanguageSwitch'] ||
        !$config['showTopbarCurrencySwitch']) {
        throw new RuntimeException('Single-language projects must only offer currencies');
    }

    foreach (['before', 'after', 'disabled', 'topbar', 'invalid'] as $position) {
        $Project->settings[$prefix . 'accountPosition'] = $position;
        $expected = $position === 'invalid' ? 'topbar' : $position;
        if (Utils::getNavigationSettings($Project, true)['accountPosition'] !== $expected) {
            throw new RuntimeException("Unexpected account position for $position");
        }
    }

    $titles = ['de' => '„Laden“ & "Markt" <1>', 'en' => 'Shop "A" & B', 'fr' => ' '];
    $Project->settings[$prefix . 'logoTitle'] = json_encode($titles);
    foreach (['de', 'en', 'fr', 'es'] as $lang) {
        $Project->lang = $lang;
        $title = Utils::getNavigationSettings($Project, true)['logoTitle'];
        if ($title !== trim($titles[$lang] ?? '')) {
            throw new RuntimeException("Unexpected title for $lang");
        }
    }

    echo "Navigation settings, language display and social link checks passed\n";
}
