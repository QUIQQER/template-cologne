<?php
/**
 * cologne template file
 *
 * @var QUI\Projects\Project $Project
 * @var QUI\Projects\Site $Site
 * @var QUI\Interfaces\Template\EngineInterface $Engine
 * @var QUI\Template $Template
 **/

$menuBreakPoint = $menuBreakPoint ?? 767;
$largeSpacing = $Site->getAttribute('templateCologne.largeSpacing');
$headerImagePosition = $Project->getConfig('templateCologne.settings.headerImagePosition');
if (
    !is_string($headerImagePosition)
    || !preg_match('/^(?:left|center|right|top|bottom)(?: (?:left|center|right|top|bottom))?$/D', $headerImagePosition)
) {
    $headerImagePosition = 'center';
}
$headerHeight = filter_var(
    $Project->getConfig('templateCologne.settings.headerHeight'),
    FILTER_VALIDATE_INT,
    ['options' => ['min_range' => 0, 'default' => 250]]
);
$headerHeightMobile = filter_var(
    $Project->getConfig('templateCologne.settings.headerHeightMobile'),
    FILTER_VALIDATE_INT,
    ['options' => ['min_range' => 1]]
);
$logoHeight ??= 60;
$logoWidth ??= false;

$logoMaxWidth = (int)$Project->getConfig('templateCologne.settings.logoMaxWidth');
$navMaxWidth = (int)$Project->getConfig('templateCologne.settings.navMaxWidth');

$navAlignment = match ($Project->getConfig('templateCologne.settings.navAlignment')) {
    'left' => 'flex-start',
    'right' => 'flex-end',
    default => 'center'
};
ob_start();

?>
:root {
    --_q-controlConf-nav-alignment: <?php echo $navAlignment; ?>;
    --qui-nav-height: <?php echo $logoHeight; ?>px;
<?php
if ($navMaxWidth > 0) {
    echo "    --_q-controlConf-nav-max-width: {$navMaxWidth}px;\n";
}

if ($logoMaxWidth > 0) {
    echo "    --qui-cologne-logo-max-width: {$logoMaxWidth}px;\n";
}

echo QUI\TemplateCologne\Utils::getProjectColorCss($Project);

$configuredSize = $Project->getConfig('templateCologne.settings.typography.text.fontSize');
if (is_int($configuredSize) || is_string($configuredSize)) {
    $textSize = filter_var(
        $configuredSize,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1, 'max_range' => 100]]
    );
    if ($textSize !== false) {
        echo "    --_q-controlConf-cologne-text-size: {$textSize}px;\n";
    }
}

foreach (['text', 'heading'] as $role) {
    $weight = $Project->getConfig("templateCologne.settings.typography.$role.fontWeight");
    if (in_array($weight, ['400', '500', '700', 400, 500, 700], true)) {
        echo "    --_q-controlConf-cologne-$role-weight: $weight;\n";
    }
}
?>
}

:where(:root) {
    --qui-cologne-page-header-min-height: <?php echo $headerHeight; ?>px;
<?php if ($headerHeightMobile > 0) { ?>
    --qui-cologne-page-header-min-height-mobile: <?php echo $headerHeightMobile; ?>px;
<?php } ?>
    --qui-header-img-position: <?php echo $headerImagePosition; ?>;
<?php
if ($logoWidth) {
    echo "    --qui-cologne-logo-width: {$logoWidth}px;\n";
}
?>
}

.shop-category-menu-button-wrapper.hide-on-desktop {
    display: none;
}

@media screen and (max-width: <?php echo $menuBreakPoint; ?>px) {
    .shop-category-menu-button-wrapper.hide-on-desktop {
        display: block;
    }

    .cologne-header-control [data-name="nav-actions"] {
        display: none;
    }

    .hide-desktop-menu-breakpoint {
        display: none;
    }
}

<?php if ($largeSpacing) { ?>
:root {
    --qui-cologne-brick-spacing: 5em;
}
<?php } ?>

.cologne-main {
<?php
foreach (['Top', 'Bottom'] as $side) {
    $spacing = QUI\TemplateCologne\Utils::getVerticalSpacing(
        $Site->getAttribute("templateCologne.mainContent.spacing$side")
    );
    if ($spacing === '') {
        $spacing = QUI\TemplateCologne\Utils::getVerticalSpacing(
            $Project->getConfig("templateCologne.settings.mainContentSpacing$side")
        );
    }

    if ($spacing === '' && $largeSpacing) {
        $spacing = '5em';
    }

    if ($spacing !== '') {
        $edge = strtolower($side);
        echo "    --_q-controlConf-main-spacing-$edge: $spacing;\n";
    }
}
?>
}

.page-header-container,
.page-content-header-emotion-container {
    min-height: var(--qui-cologne-page-header-min-height);
}

@media screen and (max-width: 767px) {
    .page-header-container,
    .page-content-header-emotion-container {
        min-height: var(--qui-cologne-page-header-min-height-mobile, var(--qui-cologne-page-header-min-height));
    }
}

.cologne-emotion-image {
    object-position: var(--qui-header-img-position);
}

<?php

$settingsCSS = ob_get_contents();
ob_end_clean();

return $settingsCSS;

?>
