<?php

namespace QUI\TemplateCologne;

use QUI\Interfaces\Projects\Site;

final class BreadcrumbSettings
{
    /**
     * @param array<int, Site> $path Current rewrite path including the requested page.
     * @param array<string, mixed> $config Layout and checkout defaults from the site cache.
     * @return array<string, mixed>
     */
    public static function apply(Site $Site, array $path, array $config): array
    {
        $position = $Site->getProject()->getConfig('templateCologne.settings.breadcrumb.position');
        $config['breadcrumbPosition'] = $position === 'afterMenu' ? 'afterMenu' : 'afterHeader';
        $checkout = in_array($Site->getAttribute('type'), Utils::ORDER_SITE_TYPES, true);

        $Current = array_pop($path);
        if (
            $Current === null
            || $Current->getId() !== $Site->getId()
            || $Current->getProject() !== $Site->getProject()
        ) {
            try {
                $path = $Site->getParents();
            } catch (\QUI\Exception) {
                $path = [];
            }
        }

        $path[] = $Site;
        $last = array_key_last($path);
        foreach ($path as $index => $Page) {
            $override = $Page->getAttribute('templateCologne.breadcrumb.position');
            if (in_array($override, ['afterMenu', 'afterHeader'], true)) {
                $config['breadcrumbPosition'] = $override;
            }

            if ($checkout) {
                continue;
            }

            $visible = match ($Page->getAttribute('templateCologne.breadcrumb.visibility')) {
                'hideBranch' => false,
                'showBranch' => true,
                'showDescendants' => $index !== $last,
                'show' => $index === $last ? true : null,
                default => null
            };

            if ($visible !== null) {
                $config['showBreadcrumb'] = $visible;
            }
        }

        // A breadcrumb between the menu and the image breaks the transparent overlay.
        if (
            $config['showBreadcrumb']
            && $config['breadcrumbPosition'] === 'afterMenu'
            && !empty($config['navInitialTransparent'])
        ) {
            $config['navInitialTransparent'] = false;
        }

        return $config;
    }
}
