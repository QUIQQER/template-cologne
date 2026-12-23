<?php

namespace QUI\TemplateCologne\Tests\Unit;

use PHPUnit\Framework\TestCase;
use QUI\Cache\Manager;
use QUI\Projects\Project;
use QUI\Projects\Site;
use QUI\Template;
use QUI\TemplateCologne\Utils;

final class VisibilityCacheTest extends TestCase
{
    public function testVisibilityChangesOnTheSamePage(): void
    {
        $warm = false;
        $Project = $this->createStub(Project::class);
        $Project->method('getName')->willReturn('phpunit-cologne-visibility');
        $Project->method('getLang')->willReturn('de');
        $Project->method('getConfig')->willReturnCallback(
            static function (string $key) use (&$warm): bool {
                self::assertFalse($warm, 'A warm cache should not reload project settings.');

                return $key === 'templateCologne.settings.showCategoryMenu';
            }
        );

        $Site = $this->createStub(Site::class);
        $Site->method('getId')->willReturn(127);
        $Site->method('getAttribute')->willReturnCallback(
            static fn(string $key): string|bool => $key === 'type' ? 'quiqqer/sitetypes:types/legalnotes' : false
        );
        $Template = new Template();
        $params = compact('Site', 'Project', 'Template');
        $key = 'quiqqer/templateCologne/' . md5($Site->getId() . $Project->getName() . $Project->getLang());
        $states = [
            [true, true],
            [true, false],
            [false, true],
            [false, false]
        ];

        Manager::clear($key);

        try {
            $sequence = array_merge($states, array_reverse($states));

            foreach ($sequence as $index => [$header, $footer]) {
                $warm = $index >= count($states);
                $Template->setAttribute('template-header', $header);
                $Template->setAttribute('template-footer', $footer);
                $config = Utils::getConfig($params);

                self::assertSame($header, $config['showTopBar']);
                self::assertSame($header, $config['showNav']);
                self::assertSame($header, $config['showCategoryMenu']);
                self::assertSame($header, isset($config['CategoriesMenu']));
                self::assertSame($footer, $config['showFooter']);
            }
        } finally {
            Manager::clear($key);
        }
    }
}
