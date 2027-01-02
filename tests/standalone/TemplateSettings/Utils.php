<?php

namespace QUI\TemplateCologne;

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
