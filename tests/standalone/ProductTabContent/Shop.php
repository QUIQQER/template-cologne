<?php

declare(strict_types=1);

namespace QUI\TemplateCologne\Tests\ProductTabContent;

final class Shop
{
    public static Engine $engine;

    public static function getLocale(): self
    {
        return new self();
    }

    public function getCurrent(): string
    {
        return 'de';
    }

    public function get(string $group, string $key): string
    {
        return $key;
    }

    public static function getTemplateManager(): self
    {
        return new self();
    }

    public function getEngine(): Engine
    {
        return self::$engine;
    }
}
