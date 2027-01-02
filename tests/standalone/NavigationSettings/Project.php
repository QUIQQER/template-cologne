<?php

namespace QUI\Projects;

final class Project
{
    public array $settings = [];
    public string $lang = 'de';
    public array $languages = ['de', 'en'];

    public function getLanguages(): array
    {
        return $this->languages;
    }

    public function getConfig(string $name): mixed
    {
        return $this->settings[$name] ?? false;
    }

    public function getLang(): string
    {
        return $this->lang;
    }
}
