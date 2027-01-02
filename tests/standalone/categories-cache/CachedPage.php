<?php

namespace {
    final class CachedPage extends Page
    {
        public function __construct(int $id, private ?string $path = null)
        {
            parent::__construct($id);
        }

        public function getCachePath(): string
        {
            return $this->path ?? 'page/' . $this->getId();
        }
    }
}
