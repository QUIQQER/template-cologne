<?php

namespace QUI\Projects\Media;

final class Image
{
    public function __construct(private bool $active)
    {
    }

    public function isActive(): bool
    {
        return $this->active;
    }
}
