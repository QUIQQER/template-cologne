<?php

namespace {
    final class QUI
    {
        public static function getTemplateManager(): self
        {
            return new self();
        }

        public function getEngine(): self
        {
            return $this;
        }

        public static function getPackageManager(): self
        {
            return new self();
        }

        public function isInstalled(string $package): bool
        {
            return true;
        }

        public function assign(array $values): void
        {
        }

        public function fetch(string $template): string
        {
            static $renders = 0;
            return (string)++$renders;
        }
    }
}
