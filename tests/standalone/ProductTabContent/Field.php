<?php

declare(strict_types=1);

namespace QUI\TemplateCologne\Tests\ProductTabContent;

final class Field
{
    public function __construct(private int $id, private array $translations)
    {
    }

    public function getId(): int
    {
        return $this->id;
    }

    public function getType(): string
    {
        return Fields::TYPE_TEXTAREA_MULTI_LANG;
    }

    public function getValue(): array
    {
        return $this->translations;
    }

    public function getTitle(): string
    {
        return 'Field ' . $this->id;
    }
}
