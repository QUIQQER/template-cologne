<?php

declare(strict_types=1);

namespace QUI\TemplateCologne\Tests\ProductTabContent;

class Control
{
    public function __construct(private array $attributes, private bool $hideEmpty)
    {
    }

    protected function getAttribute(string $name): mixed
    {
        return $this->attributes[$name] ?? null;
    }

    protected function getProject(): object
    {
        return new class ($this->hideEmpty) {
            public function __construct(private bool $hideEmpty)
            {
            }

            public function getConfig(string $name): bool
            {
                return $name === 'templateCologne.settings.hideEmptyFields' && $this->hideEmpty;
            }
        };
    }
}
