<?php

namespace QUI\Events\Editor;

final class EditorGetSettingsEvent
{
    public function __construct(public \QUI\Projects\Project $Project, private array $settings)
    {
    }

    public function getSettings(): array
    {
        return $this->settings;
    }

    public function setSettings(array $settings): void
    {
        $this->settings = $settings;
    }
}
