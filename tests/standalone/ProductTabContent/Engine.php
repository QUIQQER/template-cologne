<?php

declare(strict_types=1);

namespace QUI\TemplateCologne\Tests\ProductTabContent;

final class Engine
{
    public array $tabs = [];
    public string $content = '';
    public ?object $files = null;

    public function assign(array $variables): void
    {
        $this->tabs = $variables['tabs'];
        $this->content = $variables['content'];
        $this->files = $variables['Files'];
    }

    public function fetch(string $template): string
    {
        return 'rendered';
    }
}
