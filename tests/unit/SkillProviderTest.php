<?php

namespace QUI\TemplateCologne\Tests\Unit;

use DOMDocument;
use DOMXPath;
use PHPUnit\Framework\TestCase;
use QUI\AI\MCP\Skill\SkillRepository;
use QUI\TemplateCologne\MCP\SkillProvider;

final class SkillProviderTest extends TestCase
{
    public function testCologneRegistersItsFourSkills(): void
    {
        $root = dirname(__DIR__, 2);
        $package = new DOMDocument();
        self::assertTrue($package->load($root . '/package.xml', LIBXML_NONET));
        $xpath = new DOMXPath($package);
        $provider = '/quiqqer/package/provider/mcpSkill';
        self::assertSame(1.0, $xpath->evaluate("count($provider)"));
        self::assertSame('\\' . SkillProvider::class, $xpath->evaluate("string($provider/@src)"));

        require_once $root . '/tests/stubs/QUI/AI/MCP/Skill/SkillProviderInterface.php';
        require_once $root . '/tests/stubs/QUI/AI/MCP/Skill/SkillRepository.php';

        $repository = new SkillRepository();
        (new SkillProvider())->registerSkills($repository);
        $skills = [
            'developer/quiqqer_template_cologne_frontend_conventions' => '--qui-cologne-card-bg',
            'content/quiqqer_template_cologne_css_classes' => '.btn-primary',
            'content/quiqqer_template_cologne_create_landingpage' => 'quiqqer_template_cologne_landingpage_01',
            'content/quiqqer_template_cologne_landingpage_01' => 'productCategoryPrefix'
        ];

        $files = [];
        foreach ($skills as $path => $example) {
            [$category, $name] = explode('/', $path);
            $file = "$root/skills/$path.md";
            $files[] = $file;
            $markdown = file_get_contents($file);
            self::assertIsString($markdown);
            self::assertStringStartsWith("---\nname: $name\ndescription: ", $markdown);
            self::assertStringContainsString("\ncategory: $category\n---\n", $markdown);
            self::assertStringContainsString($example, $markdown);

            if (method_exists($repository, 'get')) {
                $skill = $repository->get($name);
                self::assertNotNull($skill);
                self::assertSame($category, $skill->getCategory()->value);
                self::assertStringContainsString($example, $skill->getContent());
            }
        }

        if (!method_exists($repository, 'get')) {
            self::assertSame($files, $repository->registeredFiles);
        }
    }
}
