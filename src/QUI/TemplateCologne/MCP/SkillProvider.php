<?php

namespace QUI\TemplateCologne\MCP;

use QUI\AI\MCP\Skill\SkillProviderInterface;
use QUI\AI\MCP\Skill\SkillRepository;

final class SkillProvider implements SkillProviderInterface
{
    public function registerSkills(SkillRepository $repository): void
    {
        $skills = dirname(__DIR__, 4) . '/skills/';

        $repository->addFromMarkdownFile($skills . 'developer/quiqqer_template_cologne_frontend_conventions.md');
        $repository->addFromMarkdownFile($skills . 'content/quiqqer_template_cologne_css_classes.md');
        $repository->addFromMarkdownFile($skills . 'content/quiqqer_template_cologne_create_landingpage.md');
        $repository->addFromMarkdownFile($skills . 'content/quiqqer_template_cologne_landingpage_01.md');
    }
}
