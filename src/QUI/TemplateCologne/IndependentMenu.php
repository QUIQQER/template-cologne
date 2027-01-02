<?php

namespace QUI\TemplateCologne;

use QUI\Interfaces\Projects\Site;
use QUI\Projects\Project;

final class IndependentMenu
{
    public static function getProjectMenuId(Project $Project, bool $loggedIn): ?int
    {
        $prefix = 'templateCologne.settings.';
        if (!filter_var($Project->getConfig($prefix . 'enableIndependentMenu'), FILTER_VALIDATE_BOOL)) {
            return null;
        }

        if ($loggedIn) {
            $id = self::resolveLanguage($Project, $Project->getConfig($prefix . 'menuIdLoggedIn'));
            if ($id !== null) {
                return $id;
            }
        }

        return self::resolveLanguage($Project, $Project->getConfig($prefix . 'menuId'));
    }

    private static function resolveLanguage(Project $Project, mixed $value): ?int
    {
        if (!is_string($value) || !str_starts_with(ltrim($value), '{')) {
            return self::validId($value);
        }

        $languages = json_decode($value, true);
        if (!is_array($languages)) {
            return null;
        }

        $id = self::validId($languages[$Project->getLang()] ?? null);
        if ($id !== null) {
            return $id;
        }

        $default = $Project->getAttribute('default_lang');
        if (is_string($default) || is_int($default)) {
            return self::validId($languages[$default] ?? null);
        }

        return null;
    }

    public static function getSiteMenuId(Site $Site, bool $loggedIn, bool $inherit): ?int
    {
        // The nearest login menu takes precedence over the nearest general menu.
        $fallback = null;
        $visited = [];
        while ($Site) {
            if ($loggedIn) {
                $id = self::validId($Site->getAttribute('templateCologne.independentMenuIdLoggedIn'));
                if ($id !== null) {
                    return $id;
                }
            }

            $fallback ??= self::validId($Site->getAttribute('templateCologne.independentMenuId'));
            if (!$inherit || (!$loggedIn && $fallback !== null)) {
                break;
            }

            $pageId = $Site->getId();
            if (isset($visited[$pageId])) {
                break;
            }

            $visited[$pageId] = true;
            try {
                $Site = $Site->getParent();
            } catch (\QUI\Exception) {
                break;
            }
        }

        return $fallback;
    }

    private static function validId(mixed $value): ?int
    {
        if (is_string($value) && preg_match('/\A[0-9]+\z/', $value)) {
            $value = filter_var(ltrim($value, '0'), FILTER_VALIDATE_INT);
        }

        return is_int($value) && $value > 0 ? $value : null;
    }
}
