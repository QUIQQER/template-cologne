<?php

namespace {
    final class Project
    {
        public array $settings = [];
        public ?object $logo = null;
        public string $language;
        public array $searchSites = [];
        public int $searchQueries = 0;

        public function getSites(array $query): array
        {
            if ($query !== ['where' => ['type' => 'product-search'], 'limit' => 1]) {
                throw new RuntimeException('Unexpected search site query');
            }

            ++$this->searchQueries;
            return $this->searchSites;
        }

        public function getConfig(string $key): mixed
        {
            return $this->settings[$key] ?? null;
        }

        public function getLang(): string
        {
            return $this->language;
        }

        public function getAttribute(string $key): string
        {
            return $key === 'default_lang' ? 'de' : '';
        }

        public function getLanguages(): array
        {
            return ['de', 'en'];
        }

        public function getMedia(): object
        {
            return new class ($this->logo) {
                public function __construct(private ?object $logo)
                {
                }

                public function getLogoImage(): object|false
                {
                    return $this->logo ?? false;
                }
            };
        }
    }
}
