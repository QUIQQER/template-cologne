<?php

namespace QUI\Projects;

final class Project
{
    public function __construct(private string $name, private string $language)
    {
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function getLang(): string
    {
        return $this->language;
    }

    public function get(int $id): object
    {
        return new \stdClass();
    }
}
