<?php

namespace QUI\TemplateCologne\Tests\Unit;

use DOMDocument;
use DOMXPath;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use QUI;
use Smarty;

final class MainLandmarkTest extends TestCase
{
    /** @return iterable<string, array{string, string, bool, bool, 4?: string}> */
    public static function pages(): iterable
    {
        foreach (['startPage', 'noSidebar', 'noSidebarThin', 'leftSidebar', 'rightSidebar'] as $name) {
            yield "$name body" => [$name, '<p id="body">Text</p>', false, false];
            yield "$name zero" => [$name, '0', false, false];
            yield "$name product" => [$name, '<p id="body">Product</p>', false, true];
            yield "$name bricks" => [$name, '', true, false];
            yield "$name whitespace" => [$name, " \n\t", false, false];
            yield "$name empty" => [$name, '', false, false];
            yield "$name hide with text" => [$name, '<p id="body">Text</p>', false, false, 'hide'];
            yield "$name hide with bricks" => [$name, '', true, false, 'hide'];
        }
    }

    #[DataProvider('pages')]
    public function testOneMain(
        string $name,
        string $body,
        bool $bricks,
        bool $product,
        string $header = 'beforeContent'
    ): void {
        $root = dirname(__DIR__, 2);
        $smarty = new Smarty();
        QUI\TemplateCologne\EventHandler::onSmartyInit($smarty);
        $smarty->registerPlugin('modifier', 'trim', 'trim');
        foreach (['fetch', 'template_event', 'image'] as $plugin) {
            $smarty->registerPlugin('function', $plugin, static fn(): string => '');
        }

        $site = $this->createStub(QUI\Projects\Site::class);
        $site->method('getAttribute')->willReturnMap([['title', 'Page title'], ['short', 'Intro']]);
        $template = $this->createMock(QUI\Template::class);
        $template->method('getLayoutType')->willReturn("layout/$name");
        $template->method('getAttribute')->willReturnCallback(static fn(string $key) => match ($key) {
            'pageTitle' => 'header',
            'settings.pageShortDesc' => true,
            default => false
        });
        $template->expects(self::once())->method('getLayout')->willReturnCallback(
            static fn(): string => $smarty->fetch("$root/layout/$name.html")
        );
        $template->expects(self::once())->method('getBody')->willReturn($body);

        $sidebar = in_array($name, ['leftSidebar', 'rightSidebar'], true);
        $brick = $this->createMock(QUI\Bricks\Brick::class);
        $brick->method('getAttribute')->willReturnCallback(static fn(string $key) => $key === 'classes' ? [] : false);
        $brick->expects(self::exactly($bricks ? 2 + (int)$sidebar : 0))
            ->method('create')->willReturn('<b>Brick</b>');
        $manager = $this->createStub(QUI\Bricks\Manager::class);
        $areas = ['contentPrefix', 'contentSuffix', 'leftSidebar', 'rightSidebar'];
        $manager->method('getBricksByArea')->willReturnCallback(
            static fn(string $area): array => $bricks && in_array($area, $areas, true) ? [$brick] : []
        );
        $smarty->assign([
            'Template' => $template,
            'BricksManager' => $manager,
            'Site' => $site,
            'header' => $header,
            'productPage' => $product,
            'showBreadcrumb' => false,
            'paymentsData' => [],
            'shortText' => '',
            'urlList' => [],
            'featuredProducts' => []
        ]);

        $dir = sys_get_temp_dir() . '/cologne-main-' . bin2hex(random_bytes(8));
        mkdir($dir);
        try {
            $smarty->setCompileDir($dir);
            $html = $smarty->fetch("$root/template/page.html");
        } finally {
            foreach (glob($dir . '/*') ?: [] as $file) {
                unlink($file);
            }
            rmdir($dir);
        }

        $doc = new DOMDocument();
        $doc->loadHTML($html, LIBXML_NOERROR | LIBXML_NOWARNING);
        $xpath = new DOMXPath($doc);
        $grid = '//*[@class="cologne-main"]/*[@class="cologne-grid-container"]';
        self::assertCount(1, $xpath->query($grid));
        self::assertCount(1, $xpath->query('//main | //*[@role="main"]'));
        self::assertCount(0, $xpath->query('//main//aside'));
        self::assertCount(1, $xpath->query('//main[not(ancestor-or-self::*[@hidden or @aria-hidden="true"])]'));
        self::assertCount((int)$sidebar, $xpath->query('//main/following-sibling::aside'));
        $hasBody = trim($body) !== '';
        $expectedHeaders = (int)($hasBody && !$product);
        self::assertCount(1, $xpath->query('//*[@id="cologne-main"]'));
        self::assertCount(1, $xpath->query('//main[@id="cologne-main" and @tabindex="-1"]'));
        self::assertCount($expectedHeaders, $xpath->query('//main//header'));
        self::assertCount($expectedHeaders, $xpath->query('//main//h1[text()="Page title"]'));
        $short = '//main//header//div[@class="page-content-emotion-short" and normalize-space()="Intro"]';
        self::assertCount($expectedHeaders, $xpath->query($short));
        self::assertCount(0, $xpath->query('//main//header[not(normalize-space())]'));
        self::assertCount((int)str_contains($body, 'id="body"'), $xpath->query('//main//*[@id="body"]'));
        if ($body === '0') {
            self::assertStringEndsWith('0', trim((string)$xpath->evaluate('string(//main)')));
        }
        if ($name === 'startPage') {
            self::assertCount((int)$hasBody, $xpath->query('//div[@class="main-start-page"]/div'));
        }
        foreach (['contentPrefix', 'contentSuffix'] as $area) {
            $path = "//main//section[contains(@class,'template-brick-$area')]//b";
            self::assertCount((int)$bricks, $xpath->query($path));
        }
        if ($bricks && $sidebar) {
            $path = "//main/following-sibling::aside//section[contains(@class,'template-brick-$name')]//b";
            self::assertCount(1, $xpath->query($path));
        }
    }
}
