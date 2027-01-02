<?php

namespace {
    final class Page implements QUI\Interfaces\Projects\Site
    {
        public function __construct(
            private int $id,
            private object $project,
            public string $visibility = 'inherit',
            public string $position = 'inherit',
            public string $type = '',
            public array $parents = []
        ) {
        }

        public function getId(): int
        {
            return $this->id;
        }

        public function getProject(): object
        {
            return $this->project;
        }

        public function getParents(): array
        {
            return $this->parents;
        }

        public function getAttribute(string $key): string
        {
            return match ($key) {
                'templateCologne.breadcrumb.visibility' => $this->visibility,
                'templateCologne.breadcrumb.position' => $this->position,
                'type' => $this->type
            };
        }
    }
}
