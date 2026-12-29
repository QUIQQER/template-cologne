<?php

declare(strict_types=1);

namespace QUI\TemplateCologne\Tests\ProductTabContent;

final class Engine
{
    public array $tabs = [];

    public function assign(array $variables): void
    {
        $this->tabs = $variables['tabs'];
    }

    public function fetch(string $template): string
    {
        return 'rendered';
    }
}
