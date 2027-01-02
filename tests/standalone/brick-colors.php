<?php

namespace {
    if (PHP_SAPI !== 'cli' || realpath($_SERVER['SCRIPT_FILENAME']) !== __FILE__) {
        return;
    }
}

namespace {
    final class QUI
    {
        public static function getPackage(string $name): object
        {
            return new class ($name) {
                public function __construct(private string $name)
                {
                }

                public function getTemplateParent(): ?self
                {
                    return $this->name === 'test/child' ? new self('quiqqer/template-cologne') : null;
                }

                public function getName(): string
                {
                    return $this->name;
                }
            };
        }
    }
}

namespace QUI\Interfaces\Projects {
    interface Site
    {
        public function getProject(): object;
    }
}

namespace QUI\Projects {
    final class Project
    {
        public array $settings = [];
        public string $template = 'quiqqer/template-cologne';

        public function getConfig(string $name): mixed
        {
            return $this->settings[$name] ?? '';
        }

        public function getTemplate(): string
        {
            return $this->template;
        }
    }

    if (!in_array('--legacy', $argv, true)) {
        final class Colors
        {
            public static function toCss(string $value): string
            {
                if ($value === 'project.primary') {
                    return 'var(--qui-colors-primary)';
                }

                return in_array($value, ['#ffffff', '#111111', '#eeeeee', '#222222', '#AbC'], true) ? $value : '';
            }
        }
    }
}

namespace QUI\Projects\Media {
    final class Image
    {
        public function __construct(private bool $active)
        {
        }

        public function isActive(): bool
        {
            return $this->active;
        }
    }

    final class Utils
    {
        public static function isMediaUrl(string $source): bool
        {
            return str_starts_with($source, 'image.php?');
        }

        public static function getImageByUrl(string $source): ?Image
        {
            return match ($source) {
                'image.php?id=1' => new Image(true),
                'image.php?id=2' => new Image(false),
                default => null
            };
        }
    }
}

namespace QUI\Events\Editor {
    final class EditorGetSettingsEvent
    {
        public function __construct(public \QUI\Projects\Project $Project, private array $settings)
        {
        }

        public function getSettings(): array
        {
            return $this->settings;
        }

        public function setSettings(array $settings): void
        {
            $this->settings = $settings;
        }
    }
}

namespace QUI\Bricks {
    final class Brick
    {
        public function __construct(private array $settings)
        {
        }

        public function getSetting(string $key): mixed
        {
            return $this->settings[$key] ?? null;
        }

        public function hasCSSClass(string $key): bool
        {
            return in_array('grid-50', $this->settings['classes'] ?? [], true);
        }

        public function getAttribute(string $key): object|array
        {
            if ($key === 'classes') {
                return $this->settings['classes'] ?? [];
            }

            return new class implements \QUI\Interfaces\Projects\Site {
                public function getProject(): object
                {
                    return $this;
                }

                public function getConfig(string $key): string
                {
                    return match ($key) {
                        'templateCologne.settings.bricks.bgColor' => '#eeeeee',
                        'templateCologne.settings.bricks.textColor' => '#222222'
                    };
                }
            };
        }
    }
}

namespace {
    use QUI\Bricks\Brick;
    use QUI\TemplateCologne\Utils;

    $renderLayout = in_array('--layout', $argv, true);
    if ($renderLayout) {
        ob_start();
    }

    require dirname(__DIR__, 2) . '/src/QUI/TemplateCologne/Utils.php';

    $values = ['brickBgColor' => '#ffffff', 'brickTextColor' => '#111111'];
    $modes = ['disable', 'enable.useBrickSetting', 'enable.useTemplateSetting'];
    $background = ['', 'background-color: #ffffff;', 'background-color: #eeeeee;'];
    $text = ['', 'color: #111111;', 'color: #222222;'];

    foreach ($modes as $bgIndex => $bgMode) {
        foreach ($modes as $textIndex => $textMode) {
            $Brick = new Brick($values + ['enableBrickBgColor' => $bgMode, 'enableBrickTextColor' => $textMode]);
            if (Utils::getBrickColors($Brick) !== $background[$bgIndex] . $text[$textIndex]) {
                throw new RuntimeException("Unexpected colors for $bgMode and $textMode");
            }
        }
    }

    $invalid = new Brick(['enableBrickBgColor' => 'enable.useBrickSetting', 'brickBgColor' => 'invalid']);
    if (Utils::getBrickColors($invalid) !== '' || Utils::getBrickColors(new Brick($values)) !== '') {
        throw new RuntimeException('Invalid or legacy settings must not emit CSS');
    }

    $legacy = in_array('--legacy', $argv, true);
    $cases = [
        [['#111111'], ''],
        ['#fff; color: red', ''],
        ['project.primary', $legacy ? '' : 'color: var(--qui-colors-primary);'],
        ['#AbC', 'color: #AbC;']
    ];
    foreach ($cases as [$value, $expected]) {
        $Brick = new Brick([
            'enableBrickTextColor' => 'enable.useBrickSetting',
            'brickTextColor' => $value
        ]);

        if (Utils::getBrickColors($Brick) !== $expected) {
            throw new RuntimeException('Unexpected color conversion');
        }
    }

    $footer = new Brick(['classes' => ['grid-50', 'mobile-grid-100', 'custom']]);
    if (Utils::getFooterGridClasses($footer) !== 'grid-50 mobile-grid-100'
        || Utils::getFooterGridClasses(new Brick([])) !== 'grid-100'
    ) {
        throw new RuntimeException('Unexpected footer grid classes');
    }

    $Site = new class {
        public bool $largeSpacing = false;
        public array $spacing = [];

        public function getAttribute(string $name): mixed
        {
            return $this->spacing[$name] ?? ($name === 'templateCologne.largeSpacing' && $this->largeSpacing);
        }
    };
    $Project = new \QUI\Projects\Project();
    $prefix = 'templateCologne.settings.';
    foreach (['colorMainContrast' => 'primary-contrast', 'buttonFontColor' => 'buttonColor'] as $name => $token) {
        foreach (['#111111', '', 'red; color: red'] as $value) {
            $Project->settings = [$prefix . $name => $value];
            $expected = $value === '#111111' ? "    --_q-controlConf-cologne-$token: #111111;\n" : '';
            if (Utils::getProjectColorCss($Project) !== $expected) {
                throw new RuntimeException("Unexpected project color for $name");
            }
        }
    }
    $Project->settings = [];
    $HeaderSite = new class implements \QUI\Interfaces\Projects\Site {
        public string $mode = '';

        public function getProject(): object
        {
            return $this;
        }

        public function getAttribute(string $name): string
        {
            return $name === 'templateCologne.header.textColor.enable' ? $this->mode : '#111111';
        }
    };
    $Project->settings[$prefix . 'header.textColor'] = '#222222';
    foreach (['left', 'center', 'right'] as $alignment) {
        $Project->settings[$prefix . 'header.textAlign'] = $alignment;
        $colors = [
            'useTemplateSetting' => 'color: var(--qui-cologne-page-header-text-color, #222222);',
            'useSiteSetting' => 'color: var(--qui-cologne-page-header-text-color, #111111);',
            'useDefaultColor' => ''
        ];
        foreach ($colors as $mode => $color) {
            $HeaderSite->mode = $mode;
            $expected = $color . "text-align: var(--qui-cologne-page-header-text-align, $alignment);";
            if ($alignment !== 'left') {
                $expected .= '--_q-controlConf-header-margin-left: auto;';
            }
            if ($alignment === 'center') {
                $expected .= '--_q-controlConf-header-margin-right: auto;';
            }
            if (Utils::getHeaderTextStyle($Project, $HeaderSite) !== $expected) {
                throw new RuntimeException("Unexpected header style for $mode and $alignment");
            }
        }
    }
    $HeaderSite->mode = '';
    $Project->settings[$prefix . 'header.textAlign'] = 'right; color:red';
    $Project->settings[$prefix . 'header.textColor'] = 'invalid';
    if (Utils::getHeaderTextStyle($Project, $HeaderSite) !== '') {
        throw new RuntimeException('Invalid header values must fall back to CSS');
    }
    unset($Project->settings[$prefix . 'header.textAlign'], $Project->settings[$prefix . 'header.textColor']);

    $Brick = new Brick([
        'brickSeparatorTop.width' => '80%',
        'brickSeparatorTop.height' => '20px',
        'brickSeparatorBottom.width' => '12rem',
        'brickSeparatorBottom.height' => '4px; color:red'
    ]);
    if (Utils::getSeparatorStyle($Brick, 'Top') !== '--qui-cologne-separator-width: 80%;--qui-cologne-separator-height: 20px;'
        || Utils::getSeparatorStyle($Brick, 'Bottom') !== '--qui-cologne-separator-width: 12rem;'
        || Utils::getSeparatorStyle(new Brick([]), 'Top') !== ''
    ) {
        throw new RuntimeException('Unexpected separator dimensions');
    }

    foreach ([true, false] as $fullWidth) {
        foreach ([true, false] as $noSpacing) {
            $settings = [
                'general.fullWidth' => $fullWidth,
                'general.noSpacing' => $noSpacing
            ];
            if (Utils::getBrickSpacing(new Brick($settings)) !== '') {
                throw new RuntimeException('Legacy spacing must remain controlled by the existing classes');
            }
            $settings['verticalSpacingTop'] = 'disabled';
            if (Utils::getBrickSpacing(new Brick($settings)) !== 'padding-top: 0;') {
                throw new RuntimeException('A top override must preserve legacy bottom spacing');
            }
            $settings['verticalSpacingBottom'] = 'large';
            if (Utils::getBrickSpacing(new Brick($settings)) !== 'padding-top: 0;padding-bottom: calc(var(--qui-cologne-row-spacer) * 3);') {
                throw new RuntimeException('Unexpected independent spacing');
            }
        }
    }

    $links = [
        'Facebook' => ['url' => 'https://example.test/shop?a=1&b=2'],
        'X' => ['url' => 'https://example.test/other']
    ];
    $brickHtml = '<a href="/"><img alt="Logo"></a><a href="https://example.test/shop?a=1&amp;b=2">Facebook</a>';
    if (Utils::filterFooterSocialLinks($links, $brickHtml) !== ['X' => $links['X']]
        || Utils::filterFooterSocialLinks($links, '') !== $links
        || Utils::filterFooterSocialLinks([], $brickHtml) !== []
        || Utils::filterFooterSocialLinks(['Facebook' => $links['Facebook']], $brickHtml) !== []
    ) {
        throw new RuntimeException('Unexpected footer link filtering');
    }
    echo "Header, separator, independent spacing and footer link checks passed\n";

    $settingsFile = dirname(__DIR__, 2) . '/src/QUI/TemplateCologne/settings.css.php';
    foreach ([
        ['text.fontSize', 'text-size', 18, '18px'],
        ['text.fontSize', 'text-size', '16', '16px'],
        ['text.fontWeight', 'text-weight', '500', '500'],
        ['heading.fontWeight', 'heading-weight', 700, '700']
    ] as [$field, $property, $value, $expected]) {
        $key = $prefix . 'typography.' . $field;
        $token = "--_q-controlConf-cologne-$property:";
        $Project->settings[$key] = $value;
        $css = include $settingsFile;
        if (!str_contains($css, "$token $expected;")) {
            throw new RuntimeException("Missing typography setting $field");
        }
        foreach (['', 0, true, -1, 101, '18px', '700; color:red'] as $invalid) {
            $Project->settings[$key] = $invalid;
            $css = include $settingsFile;
            if (str_contains($css, $token)) {
                throw new RuntimeException("Unexpected typography override for $field");
            }
        }
        unset($Project->settings[$key]);
    }
    echo "Typography settings and fallbacks passed\n";

    foreach ([0, -1, 960, 1200] as $width) {
        $Project->settings[$prefix . 'navMaxWidth'] = $width;
        $css = include $settingsFile;
        $property = '--_q-controlConf-nav-max-width:';
        if (str_contains($css, $property) !== ($width > 0)
            || ($width > 0 && !str_contains($css, "$property {$width}px;"))
        ) {
            throw new RuntimeException('Unexpected navigation width');
        }
    }

    $alignments = ['left' => 'flex-start', 'center' => 'center', 'right' => 'flex-end', '' => 'center'];
    foreach ($alignments as $alignment => $expected) {
        $Project->settings[$prefix . 'navAlignment'] = $alignment;
        $css = include $settingsFile;
        if (!str_contains($css, "--_q-controlConf-nav-alignment: $expected;")) {
            throw new RuntimeException("Unexpected alignment for $alignment");
        }
    }

    foreach (['', '#111111'] as $normal) {
        foreach (['', '#222222'] as $hover) {
            $Project->settings = [
                $prefix . 'colorFooterLink' => $normal,
                $prefix . 'colorFooterLinkHover' => $hover,
                $prefix . 'navBackground' => '#ffffff',
                $prefix . 'navFixedBackground' => '#eeeeee',
                $prefix . 'navLink' => '#111111',
                $prefix . 'navLinkHover' => '#222222',
                $prefix . 'navHoverBackground' => '#AbC',
                $prefix . 'navInitialLink' => '#ffffff',
                $prefix . 'navInitialLinkHover' => '#eeeeee',
                $prefix . 'navInitialHoverBackground' => '#111111'
            ];
            $css = include $settingsFile;
            $expected = [
                'footer-link' => $normal,
                'footer-link-hover' => $hover,
                'nav-background' => '#ffffff',
                'nav-fixed-background' => '#eeeeee',
                'nav-link' => '#111111',
                'nav-link-hover' => '#222222',
                'nav-hover-background' => '#AbC',
                'nav-initial-link' => '#ffffff',
                'nav-initial-link-hover' => '#eeeeee',
                'nav-initial-hover-background' => '#111111'
            ];
            foreach ($expected as $key => $value) {
                $property = "--_q-controlConf-$key:";
                if ($value === '' ? str_contains($css, $property) : !str_contains($css, "$property $value;")) {
                    throw new RuntimeException("Unexpected CSS for $key");
                }
            }
        }
    }

    $Project->settings = [
        $prefix . 'navAlignment' => 'left; color:red',
        $prefix . 'navLink' => '#fff; color:red',
        $prefix . 'colorFooterLink' => 'project.primary'
    ];
    $css = include $settingsFile;
    if (str_contains($css, 'color:red')
        || !str_contains($css, '--_q-controlConf-nav-alignment: center;')
        || str_contains($css, '--_q-controlConf-footer-link: var(--qui-colors-primary);') === $legacy
    ) {
        throw new RuntimeException('Unexpected project color or alignment handling');
    }

    require dirname(__DIR__, 2) . '/src/QUI/TemplateCologne/EventHandler.php';
    $initial = ['cssFiles' => ['child.css'], 'bodyClass' => 'page-content'];
    foreach (['project.primary', '#111111', ''] as $value) {
        $Project->settings = [$prefix . 'colorFooterLink' => $value];
        $event = new \QUI\Events\Editor\EditorGetSettingsEvent($Project, $initial);
        \QUI\TemplateCologne\EventHandler::onEditorGetSettings($event);
        \QUI\TemplateCologne\EventHandler::onEditorGetSettings($event);
        $settings = $event->getSettings();
        $files = $settings['cssFiles'];
        $expected = Utils::getProjectColorCss($Project);
        if ($settings['bodyClass'] !== 'page-content default-content' || array_pop($files) !== 'child.css') {
            throw new RuntimeException('Editor class or child stylesheet lost');
        }
        if ($expected === '') {
            if ($files !== []) {
                throw new RuntimeException('Empty editor override');
            }
        } elseif (
            count($files) !== 1
            || !str_ends_with(base64_decode(explode(',', $files[0])[1]), ':where(:root) {' . $expected . '}')
        ) {
            throw new RuntimeException('Editor and frontend colors differ');
        }
    }

    // Simulate Core's fresh project palette and reuse the previous editor's Cologne overrides.
    $originalProject = $Project;
    $projects = [new \QUI\Projects\Project(), new \QUI\Projects\Project()];
    $cached = $initial;
    $previousPalette = null;
    foreach ([[0, '#111111'], [1, '#222222'], [0, '#eeeeee'], [0, '']] as [$index, $value]) {
        $current = $projects[$index];
        $Project = $current;
        $current->settings = [
            'quiqqer.colors.palette' => $value === '' ? '' : json_encode([
                'version' => 2,
                'colors' => ['primary' => ['value' => $value]]
            ])
        ];
        $primary = $value ?: '#2f8fc6';
        $palette = 'data:text/css;base64,' . base64_encode(":root {--qui-project-color-primary:$primary;}");
        $base = $initial;
        array_unshift($base['cssFiles'], $palette);
        $cached['cssFiles'] = array_values(array_filter(
            $cached['cssFiles'],
            static fn(string $file): bool => $file !== $previousPalette
        ));
        array_unshift($cached['cssFiles'], $palette);
        $previousPalette = $palette;
        $fresh = new \QUI\Events\Editor\EditorGetSettingsEvent($current, $base);
        $reused = new \QUI\Events\Editor\EditorGetSettingsEvent($current, $cached);
        \QUI\TemplateCologne\EventHandler::onEditorGetSettings($fresh);
        \QUI\TemplateCologne\EventHandler::onEditorGetSettings($reused);
        $cached = $reused->getSettings();
        $frontend = include $settingsFile;
        $editor = '';
        foreach ($cached['cssFiles'] as $file) {
            if (str_starts_with($file, 'data:text/css;base64,')) {
                $editor .= base64_decode(explode(',', $file)[1]);
            }
        }
        foreach (['primary', 'secondary', 'light', 'dark', 'background'] as $role) {
            $alias = "--_q-controlConf-cologne-$role: var(--qui-project-color-$role);";
            if (str_contains($editor, $alias) !== ($value !== '')
                || str_contains($frontend, $alias) !== ($value !== '')
            ) {
                throw new RuntimeException("Unexpected $role palette mapping in editor or frontend");
            }
        }
        if ($cached !== $fresh->getSettings() || !in_array($palette, $cached['cssFiles'], true)) {
            throw new RuntimeException('Editor did not preserve the current project palette');
        }
    }

    $Project = $originalProject;
    $childCss = 'data:text/css;base64,' . base64_encode(':where(:root) {--child: red;}');
    $initial['cssFiles'][] = $childCss;
    $Project->template = 'test/child';
    $initial['bodyClass'] = 'child-content';
    $cached = $initial;
    foreach (['#111111', '#222222', ''] as $value) {
        $Project->settings = [$prefix . 'navLink' => $value];
        $fresh = new \QUI\Events\Editor\EditorGetSettingsEvent($Project, $initial);
        $reused = new \QUI\Events\Editor\EditorGetSettingsEvent($Project, $cached);
        \QUI\TemplateCologne\EventHandler::onEditorGetSettings($fresh);
        \QUI\TemplateCologne\EventHandler::onEditorGetSettings($reused);
        $cached = $reused->getSettings();
        if (
            $cached !== $fresh->getSettings()
            || $cached['bodyClass'] !== 'child-content default-content'
            || count($cached['cssFiles']) !== ($value === '' ? 2 : 3)
            || array_slice($cached['cssFiles'], -2) !== $initial['cssFiles']
        ) {
            throw new RuntimeException('Cached editor colors differ or child styles were changed');
        }
    }

    $Project->template = 'test/unrelated';
    $event = new \QUI\Events\Editor\EditorGetSettingsEvent($Project, $initial);
    \QUI\TemplateCologne\EventHandler::onEditorGetSettings($event);
    if ($event->getSettings() !== $initial) {
        throw new RuntimeException('Unrelated editor settings changed');
    }

    $Project->template = 'quiqqer/template-cologne';
    $logoHeight = 72;
    $Project->settings = [];
    foreach (['' => 250, 'invalid' => 250, 0 => 0, 320 => 320] as $desktop => $expectedHeight) {
        $Project->settings[$prefix . 'headerHeight'] = $desktop;
        $css = include $settingsFile;
        if (!str_contains($css, "--qui-cologne-page-header-min-height: {$expectedHeight}px;")) {
            throw new RuntimeException("Unexpected desktop minimum for value: $desktop");
        }
    }
    $Project->settings = [
        $prefix . 'headerHeight' => 320,
        $prefix . 'headerImagePosition' => 'bottom',
        $prefix . 'header.textColor' => '#111111',
        $prefix . 'header.textAlign' => 'right',
        $prefix . 'mainContentSpacingTop' => 'small',
        $prefix . 'mainContentSpacingBottom' => 'large'
    ];
    $HeaderSite->mode = 'useTemplateSetting';
    $Site->spacing = [
        'templateCologne.mainContent.spacingTop' => 'disabled',
        'templateCologne.mainContent.spacingBottom' => 'inherit'
    ];
    $menuBreakPoint = 767;
    foreach ([180, '180', '', null, 0, -1, '12px', '1.5'] as $mobile) {
        $hasMobileHeight = in_array($mobile, [180, '180'], true);
        $Project->settings[$prefix . 'headerHeightMobile'] = $mobile;
        $css = include $settingsFile;
        if (
            !str_contains($css, '--qui-cologne-page-header-min-height: 320px;')
            || !str_contains($css, 'max-width: 767px')
            || !str_contains($css, 'var(--qui-cologne-page-header-min-height-mobile, var(--qui-cologne-page-header-min-height))')
            || str_contains($css, '--qui-cologne-page-header-min-height-mobile:') !== $hasMobileHeight
            || ($hasMobileHeight && !str_contains($css, '--qui-cologne-page-header-min-height-mobile: 180px;'))
            || !str_contains($css, '--_q-controlConf-main-spacing-top: 0;')
            || !str_contains($css, '--_q-controlConf-main-spacing-bottom: calc(var(--qui-cologne-row-spacer) * 3);')
            || str_contains($css, '.control-template')
        ) {
            throw new RuntimeException("Unexpected mobile height or main spacing for mobile value: $mobile");
        }
    }

    if ($renderLayout) {
        $Project->settings[$prefix . 'headerHeightMobile'] = 180;
        $css = include $settingsFile;
        $fixture = [
            'css' => $css,
            'header' => Utils::getHeaderTextStyle($Project, $HeaderSite)
        ];
        ob_end_clean();
        echo str_replace(
            'const settings = null;',
            'const settings = ' . json_encode($fixture, JSON_THROW_ON_ERROR | JSON_HEX_TAG) . ';',
            file_get_contents(__DIR__ . '/layout.html')
        );
        exit;
    }

    $Site->spacing = ['templateCologne.mainContent.spacingBottom' => 'base'];
    $css = include $settingsFile;
    if (
        !str_contains($css, '--_q-controlConf-main-spacing-top: calc(var(--qui-cologne-row-spacer) * 0.5);')
        || !str_contains($css, '--_q-controlConf-main-spacing-bottom: var(--qui-cologne-row-spacer);')
    ) {
        throw new RuntimeException('Unexpected bottom override or inherited top spacing');
    }
    $Site->spacing = [];
    $menuBreakPoint = 900;
    echo "Mobile header and independent main spacing passed\n";
    $Site->largeSpacing = true;
    $Project->settings = [$prefix . 'mainContentSpacingBottom' => 'disabled'];
    $css = include $settingsFile;
    if (
        !str_contains($css, '--_q-controlConf-main-spacing-top: 5em;')
        || !str_contains($css, '--_q-controlConf-main-spacing-bottom: 0;')
        || !str_contains($css, '--qui-cologne-brick-spacing: 5em;')
        || str_contains($css, '.template-grid-row')
        || str_contains($css, '.control-template')
    ) {
        throw new RuntimeException('Legacy spacing must only fill missing edges and preserve brick spacing');
    }

    foreach (['', -1, 0, '12px', '1.5', '160'] as $width) {
        $Project->settings = [
            $prefix . 'logoWidth' => $width,
            $prefix . 'logoMaxWidth' => 120,
            $prefix . 'headerHeight' => 320,
            $prefix . 'headerImagePosition' => 'bottom'
        ];
        $logoWidth = Utils::getConfiguredLogoWidth($Project);
        $css = include $settingsFile;
        $defaults = explode(':where(:root) {', $css, 2)[1] ?? '';
        $defaults = explode('}', $defaults, 2)[0];
        if (
            !str_contains($defaults, '--qui-cologne-page-header-min-height: 320px;')
            || !str_contains($defaults, '--qui-header-img-position: bottom;')
            || ($width === '160' && !str_contains($defaults, '--qui-cologne-logo-width: 160px;'))
        ) {
            throw new RuntimeException('Child CSS must be able to override header and logo defaults');
        }
        if ($logoWidth !== ($width === '160' ? 160 : false)
            || str_contains($css, '--qui-cologne-logo-width:') !== ($width === '160')
        ) {
            throw new RuntimeException('Unexpected explicit logo width');
        }
        foreach ([
            '--qui-nav-height: 72px;',
            '--qui-cologne-logo-max-width: 120px;',
            '--_q-controlConf-main-spacing-bottom: 5em;',
            '--_q-controlConf-main-spacing-top: 5em;',
            'max-width: 900px'
        ] as $rule) {
            if (!str_contains($css, $rule)) {
                throw new RuntimeException('Missing rule: ' . $rule);
            }
        }
    }
    $logoWidth = false;
    $Site->largeSpacing = false;
    echo "6 configured logo widths and header settings passed\n";
    foreach ([-1, 0, 180] as $width) {
        $Project->settings = [$prefix . 'logoMaxWidth' => $width];
        $css = include $settingsFile;
        if (str_contains($css, '--qui-cologne-logo-max-width:') !== ($width > 0)
            || ($width > 0 && !str_contains($css, '--qui-cologne-logo-max-width: 180px;'))
        ) {
            throw new RuntimeException('Unexpected logo width');
        }
    }

    foreach ([null, '', 'invalid', 'image.php?id=1', 'image.php?id=2', 'image.php?id=3'] as $source) {
        if ((Utils::getNavigationLogo($source) !== null) !== ($source === 'image.php?id=1')) {
            throw new RuntimeException('Unexpected navigation logo');
        }
    }

    echo "6 navigation logo cases passed\n";
    echo "3 editor, 4 project palette, 3 cached child editor, 1 unrelated editor and 3 logo width cases passed\n";
    echo "4 alignment, 4 palette and 1 invalid input cases passed\n";
    echo "15 brick color cases and 2 footer grid cases passed\n";
}
