<?php

namespace QUI\Projects;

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
