<?php

namespace QUI\AI\MCP\Skill;

if (!class_exists(SkillRepository::class)) {
    class SkillRepository
    {
        /** @var list<string> */
        public array $registeredFiles = [];

        public function addFromMarkdownFile(string $file): void
        {
            $this->registeredFiles[] = $file;
        }
    }
}
