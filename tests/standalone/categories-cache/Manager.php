<?php

namespace QUI\Cache;

final class Manager
{
    public static array $entries = [];

    public static function get(string $key): string
    {
        return self::$entries[$key] ?? throw new \QUI\Exception();
    }

    public static function set(string $key, string $value): void
    {
        self::$entries[$key] = $value;
    }
}
