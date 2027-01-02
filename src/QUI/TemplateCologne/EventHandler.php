<?php

/**
 * This file contains \QUI\TemplateCologne\EventHandler
 */

namespace QUI\TemplateCologne;

use QUI;
use Smarty;
use QUI\ERP\Products\Product\ViewFrontend;
use QUI\Events\Editor\EditorGetSettingsEvent;
use QUI\Smarty\Collector;

/**
 * Event Class
 *
 * @author www.pcsg.de (Michael Danielczok)
 */
class EventHandler
{
    private static function usesCologne(QUI\Projects\Project $Project): bool
    {
        $template = $Project->getTemplate();
        if (!$template) {
            return false;
        }

        if ($template === 'quiqqer/template-cologne') {
            return true;
        }

        try {
            $parent = QUI::getPackage($template)->getTemplateParent();
        } catch (QUI\Exception) {
            return false;
        }

        return $parent?->getName() === 'quiqqer/template-cologne';
    }

    public static function onQuiqqerMenuMobileMenuCreate(
        QUI\Control $Menu,
        QUI\Interfaces\Projects\Site $Site
    ): void {
        if (
            ($Menu instanceof QUI\Menu\SlideOut || $Menu instanceof QUI\Menu\SlideOutAdvanced)
            && self::usesCologne($Site->getProject())
        ) {
            // Move the existing controls here on open to keep their IDs and event handlers.
            $Menu->appendHTML('<div data-name="mobile-nav-actions"></div>');
        }
    }

    public static function onEditorGetSettings(EditorGetSettingsEvent $Event): void
    {
        $Project = $Event->Project;
        $settings = $Event->getSettings();
        if (!self::usesCologne($Project) || !is_array($settings['cssFiles'] ?? null)) {
            return;
        }

        $classes = preg_split('/\s+/', (string)($settings['bodyClass'] ?? ''), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $classes[] = 'default-content';
        $settings['bodyClass'] = implode(' ', array_unique($classes));

        // A reused editor configuration can still contain the previous project colors.
        $prefix = 'data:text/css;base64,';
        $marker = '/* template-cologne project colors */';
        foreach ($settings['cssFiles'] as $index => $file) {
            if (!is_string($file) || !str_starts_with($file, $prefix)) {
                continue;
            }

            $stylesheet = base64_decode(substr($file, strlen($prefix)), true);
            if ($stylesheet !== false && str_starts_with($stylesheet, $marker)) {
                unset($settings['cssFiles'][$index]);
            }
        }

        $settings['cssFiles'] = array_values($settings['cssFiles']);
        $css = Utils::getProjectColorCss($Project);
        if ($css !== '') {
            // Let the editor and child template override these defaults.
            $defaults = $marker . ':where(:root) {' . $css . '}';
            array_unshift($settings['cssFiles'], $prefix . base64_encode($defaults));
        }

        $Event->setSettings($settings);
    }

    /**
     * Clear system cache on project save
     *
     * @return void
     */
    public static function onProjectConfigSave(): void
    {
        QUI\Cache\Manager::clear('quiqqer/templateCologne');
    }

    /**
     * Clear system cache on site save
     *
     * @return void
     */
    public static function onSiteSave(QUI\Interfaces\Projects\Site $Site): void
    {
        $Project = $Site->getProject();
        QUI\Cache\Manager::clear(Utils::siteCachePath($Site, $Project));
        QUI\Cache\Manager::clear(Utils::sharedCachePath($Project));
        QUI\Cache\Manager::clear(Controls\Menu\Categories::cachePath($Project));
    }

    /**
     * @param Collector $Collector
     * @param ViewFrontend $Product
     *
     * @throws QUI\Exception
     */
    public static function onQuiqqerProductsProductButtonsEnd(
        QUI\Smarty\Collector $Collector,
        ViewFrontend $Product
    ): void {
        // setting
        $Project = QUI::getRewrite()->getProject();

        if (!$Project instanceof QUI\Projects\Project) {
            return;
        }

        if (!(int)$Project->getConfig('templateCologne.settings.showBuyNowButton')) {
            return;
        }

        $text = QUI::getLocale()->get('quiqqer/template-cologne', 'control.product.buy.know.button');
        $disabled = 0;

        if (!$Product->getMaximumQuantity()) {
            $disabled = 1;
        }

        $Collector->append(
            '<div class="product-data-actionButtons-buyNow" data-qui-options-disabled="' . $disabled . '">
                <div class="product-data-actionButtons-buyNow-placeholder"></div>
                <button disabled data-qui="package/quiqqer/template-cologne/bin/javascript/controls/BuyNowButton"
                        data-qui-options-disabled="' . $disabled . '">
                    <span class="add-to-basket-text">' . $text . '</span>
                </button>
            </div>'
        );
    }

    /**
     * Event: on smarty init
     *
     * @param Smarty $Smarty
     * @return void
     */
    public static function onSmartyInit(Smarty $Smarty): void
    {
        foreach (['QUI\TemplateCologne\Utils', 'QUI\Bricks\Manager'] as $name) {
            if (!isset($Smarty->registered_classes[$name])) {
                $Smarty->registerClass($name, '\\' . $name);
            }
        }

        foreach (['sizeof', 'is_numeric'] as $name) {
            if (!isset($Smarty->registered_plugins['modifier'][$name])) {
                $Smarty->registerPlugin('modifier', $name, $name);
            }
        }
    }
}
