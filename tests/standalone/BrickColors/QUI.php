<?php

namespace {
    final class QUI
    {
        public static function getPackage(string $name): object
        {
            return new class ($name) {
                public function __construct(private string $name)
                {
                }

                public function getTemplateParent(): ?self
                {
                    return $this->name === 'test/child' ? new self('quiqqer/template-cologne') : null;
                }

                public function getName(): string
                {
                    return $this->name;
                }
            };
        }
    }
}
