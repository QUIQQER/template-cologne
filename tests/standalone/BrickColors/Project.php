<?php

namespace QUI\Projects;

final class Project
{
    public array $settings = [];
    public string $template = 'quiqqer/template-cologne';

    public function getConfig(string $name): mixed
    {
        return $this->settings[$name] ?? '';
    }

    public function getTemplate(): string
    {
        return $this->template;
    }
}
