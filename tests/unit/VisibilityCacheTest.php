<?php

namespace QUI\TemplateCologne\Tests\Unit;

use PHPUnit\Framework\TestCase;
use QUI\Cache\Manager;
use QUI\Projects\Project;
use QUI\Projects\Site;
use QUI\Template;
use QUI\TemplateCologne\EventHandler;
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
        Manager::clear(Utils::sharedCachePath($Project));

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
            Manager::clear(Utils::sharedCachePath($Project));
        }
    }

    public function testSiteSaveRefreshesFourVariantsAndLinkedFooterOnlyInItsLanguage(): void
    {
        $states = [
            [true, true],
            [true, false],
            [false, true],
            [false, false]
        ];
        $Template = new Template();
        $params = [];
        $reads = [];
        $titles = ['de' => 'Original', 'en' => 'English'];
        $layout = 'layout/noSidebar';
        $image = false;
        $paths = [];

        foreach (['de', 'en'] as $lang) {
            $Project = $this->createStub(Project::class);
            $Project->method('getName')->willReturn('phpunit-cologne-save');
            $Project->method('getLang')->willReturn($lang);
            $Project->method('getConfig')->willReturnCallback(
                static function (string $key) use (&$reads, $lang): mixed {
                    if ($key === 'templateCologne.settings.logoHeight') {
                        $reads[] = $lang;
                    }

                    return match ($key) {
                        'templateCologne.settings.headerNoSidebar' => 'afterNav',
                        'templateCologne.settings.navInitialTransparent',
                        'templateCologne.settings.predefinedFooter.urlList',
                        'templateCologne.settings.predefinedFooter.urlList.showStandardSites' => true,
                        'templateCologne.settings.predefinedFooter.urlList.title' => '{}',
                        default => false
                    };
                }
            );
            $paths[] = Utils::sharedCachePath($Project);

            foreach ([127, 128] as $id) {
                $Site = $this->createStub(Site::class);
                $Site->method('getProject')->willReturn($Project);
                $Site->method('getId')->willReturn($id);
                $Site->method('getAttribute')->willReturnCallback(
                    static function (string $key) use ($lang, &$titles, &$layout, &$image): string|bool {
                        return match ($key) {
                            'layout' => $layout,
                            'image_emotion' => $image,
                            'title' => $titles[$lang],
                            'type' => 'quiqqer/sitetypes:types/legalnotes',
                            default => false
                        };
                    }
                );
                $Site->method('getUrlRewritten')->willReturnCallback(
                    static function () use ($lang, &$titles): string {
                        return '/' . $titles[$lang];
                    }
                );
                $params[$lang][$id] = compact('Site', 'Project', 'Template');
                $paths[] = Utils::siteCachePath($Site, $Project);
            }

            $Project->method('getSites')->willReturnCallback(
                static fn(array $query): array => $query['where']['type']['value'] === 'quiqqer/sitetypes:types/legalnotes'
                    ? [$params[$lang][127]['Site']]
                    : []
            );
        }

        foreach ($paths as $path) {
            Manager::clear($path);
        }

        try {
            foreach ([false, true] as $saved) {
                if ($saved) {
                    $titles['de'] = 'Renamed';
                    $image = 'inherited-image';
                    EventHandler::onSiteSave($params['de'][127]['Site']);
                }

                foreach ($params as $lang => $pages) {
                    foreach ($pages as $id => $page) {
                        foreach ($states as [$header, $footer]) {
                            $reads = [];
                            $Template->setAttribute('template-header', $header);
                            $Template->setAttribute('template-footer', $footer);
                            $config = Utils::getConfig($page);
                            $reload = !$saved || ($lang === 'de' && $id === 127);
                            self::assertSame($reload ? [$lang] : [], $reads);
                            self::assertSame($header && $saved, $config['navInitialTransparent']);
                            self::assertSame($titles[$lang], $config['urlList']['legalNotes']['title']);
                            self::assertSame('/' . $titles[$lang], $config['urlList']['legalNotes']['url']);
                        }
                    }
                }
            }

            $child = $params['de'][128];
            self::assertSame('layout-no-sidebar', Utils::getConfig($child)['siteType']);
            $layout = 'layout/leftSidebar';
            EventHandler::onSiteSave($params['de'][127]['Site']);
            self::assertSame('layout-left-sidebar', Utils::getConfig($child)['siteType']);
        } finally {
            foreach ($paths as $path) {
                Manager::clear($path);
            }
        }
    }
}
