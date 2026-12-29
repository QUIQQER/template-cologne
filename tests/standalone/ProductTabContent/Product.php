<?php

declare(strict_types=1);

namespace QUI\TemplateCologne\Tests\ProductTabContent;

final class Product
{
    public function __construct(private string $content)
    {
    }

    public function getField(int $id): ?Field
    {
        return $id === Fields::FIELD_CONTENT ? new Field($id, ['de' => $this->content]) : null;
    }

    public function getContent(): string
    {
        return $this->content;
    }

    public function getTitle(): string
    {
        return 'Test product';
    }

    public function getId(): int
    {
        return 42;
    }
}
