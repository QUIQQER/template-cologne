<?php

namespace QUI\TemplateCologne\Tests\Unit;

use PHPUnit\Framework\TestCase;
use QUI\Projects\Project;
use QUI\Projects\Site;
use QUI\TemplateCologne\IndependentMenu;

final class IndependentMenuTest extends TestCase
{
    public function testLanguageFallbackRespectsAuthenticationAndProjectSwitch(): void
    {
        $settings = [
            'templateCologne.settings.enableIndependentMenu' => '1',
            'templateCologne.settings.menuId' => '15',
            'templateCologne.settings.menuIdLoggedIn' => '{"de":"16","en":""}'
        ];
        $Project = $this->createStub(Project::class);
        $Project->method('getLang')->willReturn('en');
        $Project->method('getAttribute')->willReturnMap([['default_lang', 'de']]);
        $Project->method('getConfig')->willReturnCallback(
            static function (string $key) use (&$settings): mixed {
                return $settings[$key];
            }
        );

        self::assertSame(15, IndependentMenu::getProjectMenuId($Project, false));
        self::assertSame(16, IndependentMenu::getProjectMenuId($Project, true));
        $settings['templateCologne.settings.enableIndependentMenu'] = '0';
        self::assertNull(IndependentMenu::getProjectMenuId($Project, true));
    }

    public function testInheritedLoginMenuRequiresOptIn(): void
    {
        $Parent = $this->createStub(Site::class);
        $Parent->method('getAttribute')->willReturnMap([
            ['templateCologne.independentMenuIdLoggedIn', '31']
        ]);
        $Site = $this->createStub(Site::class);
        $Site->method('getAttribute')->willReturnMap([
            ['templateCologne.independentMenuIdLoggedIn', ''],
            ['templateCologne.independentMenuId', '21']
        ]);
        $Site->method('getParent')->willReturn($Parent);

        self::assertSame(21, IndependentMenu::getSiteMenuId($Site, true, false));
        self::assertSame(31, IndependentMenu::getSiteMenuId($Site, true, true));
        self::assertSame(21, IndependentMenu::getSiteMenuId($Site, false, true));
    }
}
