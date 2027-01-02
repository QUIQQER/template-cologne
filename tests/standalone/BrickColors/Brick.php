<?php

namespace QUI\Bricks;

final class Brick
{
    public function __construct(private array $settings)
    {
    }

    public function getSetting(string $key): mixed
    {
        return $this->settings[$key] ?? null;
    }

    public function hasCSSClass(string $key): bool
    {
        return in_array('grid-50', $this->settings['classes'] ?? [], true);
    }

    public function getAttribute(string $key): object|array
    {
        if ($key === 'classes') {
            return $this->settings['classes'] ?? [];
        }

        return new class implements \QUI\Interfaces\Projects\Site {
            public function getProject(): object
            {
                return $this;
            }

            public function getConfig(string $key): string
            {
                return match ($key) {
                    'templateCologne.settings.bricks.bgColor' => '#eeeeee',
                    'templateCologne.settings.bricks.textColor' => '#222222'
                };
            }
        };
    }
}
