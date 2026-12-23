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
    /** @return iterable<string, array{string, string, bool}> */
    public static function pages(): iterable
    {
        foreach (['startPage', 'noSidebar', 'noSidebarThin', 'leftSidebar', 'rightSidebar'] as $name) {
            yield "$name body" => [$name, '<p id="body">Text</p>', false];
            yield "$name bricks" => [$name, '', true];
            yield "$name empty" => [$name, '', false];
        }
    }

    #[DataProvider('pages')]
    public function testOneMain(string $name, string $body, bool $bricks): void
    {
        $root = dirname(__DIR__, 2);
        $smarty = new Smarty();
        QUI\TemplateCologne\EventHandler::onSmartyInit($smarty);
        foreach (['fetch', 'template_event', 'image'] as $plugin) {
            $smarty->registerPlugin('function', $plugin, static fn(): string => '');
        }

        $template = $this->createMock(QUI\Template::class);
        $template->method('getLayoutType')->willReturn("layout/$name");
        $template->method('getAttribute')->willReturn(false);
        $template->expects(self::once())->method('getLayout')->willReturnCallback(
            static fn(): string => $smarty->fetch("$root/layout/$name.html")
        );
        $template->expects(self::once())->method('getBody')->willReturn($body);

        $brick = $this->createStub(QUI\Bricks\Brick::class);
        $brick->method('getAttribute')->willReturnCallback(static fn(string $key) => $key === 'classes' ? [] : false);
        $brick->method('create')->willReturn('<b>Brick</b>');
        $manager = $this->createStub(QUI\Bricks\Manager::class);
        $areas = ['contentPrefix', 'contentSuffix', 'leftSidebar', 'rightSidebar'];
        $manager->method('getBricksByArea')->willReturnCallback(
            static fn(string $area): array => $bricks && in_array($area, $areas, true) ? [$brick] : []
        );
        $smarty->assign([
            'Template' => $template,
            'BricksManager' => $manager,
            'Site' => $this->createStub(QUI\Projects\Site::class),
            'header' => 'hide',
            'productPage' => $bricks,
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
        self::assertCount(1, $xpath->query('//main[not(ancestor-or-self::*[@hidden or @aria-hidden="true"])]'));
        self::assertCount((int)($body !== ''), $xpath->query('//main//*[@id="body"]'));
        foreach (['contentPrefix', 'contentSuffix'] as $area) {
            $path = "//main//section[contains(@class,'template-brick-$area')]//b";
            self::assertCount((int)$bricks, $xpath->query($path));
        }
        if ($bricks && in_array($name, ['leftSidebar', 'rightSidebar'], true)) {
            $path = "//main/following-sibling::aside//section[contains(@class,'template-brick-$name')]//b";
            self::assertCount(1, $xpath->query($path));
        }
    }
}
