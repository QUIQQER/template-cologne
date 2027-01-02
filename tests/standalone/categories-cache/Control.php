<?php

namespace QUI;

class Control
{
    private array $attributes = [];

    public function __construct(array $attributes)
    {
        $this->setAttributes($attributes);
    }

    public function setAttributes(array $attributes): void
    {
        $this->attributes = $attributes + $this->attributes;
    }

    public function getAttributes(): array
    {
        return $this->attributes;
    }

    public function getAttribute(string $name): mixed
    {
        return $this->attributes[$name];
    }

    public function getProject(): Projects\Project
    {
        return $this->getAttribute('Project');
    }

    public function addCSSFile(string $file): void
    {
    }
}
