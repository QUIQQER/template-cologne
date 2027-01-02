<?php

namespace {
    class Attributes
    {
        public array $attributes = [];

        public function setAttributes(array $attributes): void
        {
            $this->attributes = $attributes;
        }

        public function getAttribute(string $key): mixed
        {
            return $this->attributes[$key] ?? null;
        }

        public function setAttribute(string $key, mixed $value): void
        {
            $this->attributes[$key] = $value;
        }
    }
}
