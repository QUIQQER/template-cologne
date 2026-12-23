<?php

namespace QUI\TemplateCologne\Tests\Unit;

use DOMDocument;
use PHPUnit\Framework\TestCase;
use QUI\Interfaces\Projects\Site;
use QUI\Projects\Project;
use QUI\TemplateCologne\Utils;
use ReflectionMethod;
use Smarty;

final class FooterProductSearchTest extends TestCase
{
    public function testFooterPrefersCurrentSearchAndFallsBackToLegacy(): void
    {
        $Current = $this->createStub(Site::class);
        $Current->method('getAttribute')->willReturn('Search');
        $Current->method('getUrlRewritten')->willReturn('/search');

        $Legacy = $this->createStub(Site::class);
        $Legacy->method('getAttribute')->willReturn('Legacy');
        $Legacy->method('getUrlRewritten')->willReturn('/old');

        $currentLink = [
            'title' => 'Search',
            'url' => '/search'
        ];
        $legacyLink = [
            'title' => 'Legacy',
            'url' => '/old'
        ];

        self::assertSame($currentLink, $this->searchLink([$Current], []));
        self::assertSame($legacyLink, $this->searchLink([], [$Legacy]));
        self::assertSame($currentLink, $this->searchLink([$Current], [$Legacy]));
        self::assertSame($legacyLink, $this->searchLink([false], [$Legacy]));
    }

    public function testFooterOmitsMissingOrInvalidSearch(): void
    {
        $Site = $this->createStub(Site::class);
        $Site->method('getUrlRewritten')->willReturn('');

        self::assertFalse($this->searchLink([], []));
        self::assertFalse($this->searchLink(1, [false]));
        self::assertFalse($this->searchLink([$Site], []));
        self::assertFalse($this->searchLink([], [$Site]));
    }

    public function testFooterEscapesLinkAttributesAndVisibleTitles(): void
    {
        $title = 'Find "tools" & <em>parts</em>';
        $url = '/search?q=tools&sort="new"';
        $link = ['title' => $title, 'url' => $url];
        $smarty = new Smarty();
        $smarty->registerPlugin('function', 'locale', static fn(): string => '');
        $smarty->assign([
            'shortText' => [],
            'featuredProducts' => [],
            'paymentsData' => [],
            'urlList' => [
                'title' => $title,
                'sites' => [$link],
                'productSearch' => $link,
                'legalNotes' => $link,
                'privacyPolicy' => $link,
                'generalTermsAndConditions' => $link
            ]
        ]);

        $dir = sys_get_temp_dir() . '/cologne-footer-' . bin2hex(random_bytes(8));
        mkdir($dir);
        try {
            $smarty->setCompileDir($dir);
            $html = $smarty->fetch(dirname(__DIR__, 2) . '/template/footer/predefinedFooter.html');
        } finally {
            foreach (glob($dir . '/*') ?: [] as $file) {
                unlink($file);
            }
            rmdir($dir);
        }

        $doc = new DOMDocument();
        $doc->loadHTML($html, LIBXML_NOERROR | LIBXML_NOWARNING);
        self::assertCount(0, $doc->getElementsByTagName('em'));
        $links = $doc->getElementsByTagName('a');
        self::assertCount(5, $links);
        foreach ($links as $anchor) {
            self::assertSame($title, trim($anchor->textContent));
            self::assertSame($title, $anchor->getAttribute('title'));
            self::assertSame($url, $anchor->getAttribute('href'));
        }
    }

    private function searchLink(array|int $current, array|int $legacy): array|false
    {
        $Project = $this->createStub(Project::class);
        $Project->method('getLang')->willReturn('en');
        $Project->method('getConfig')->willReturnCallback(
            static fn(string $key): mixed => match ($key) {
                'templateCologne.settings.predefinedFooter.urlList',
                'templateCologne.settings.predefinedFooter.urlList.showStandardSites' => true,
                'templateCologne.settings.predefinedFooter.urlList.title' => '{}',
                default => false
            }
        );
        $Project->method('getSites')->willReturnCallback(
            static fn(array $params): array|int => match ($params['where']['type']['value']) {
                'quiqqer/productsearch:types/search' => $current,
                'quiqqer/products:types/search' => $legacy,
                default => []
            }
        );

        $Method = new ReflectionMethod(Utils::class, 'getPredefinedFooter');
        $footer = $Method->invoke(null, $Project);

        return $footer['urlList']['productSearch'];
    }
}
