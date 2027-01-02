<?php

namespace QUI\TemplateCologne\Tests\Unit;

use DOMDocument;
use DOMNodeList;
use DOMXPath;
use PHPUnit\Framework\TestCase;

final class BrickCompatibilityTest extends TestCase
{
    public function testExistingAssignmentsKeepTheirInheritedAreas(): void
    {
        $document = new DOMDocument();
        self::assertTrue($document->load(dirname(__DIR__, 2) . '/bricks.xml', LIBXML_NONET));
        $xpath = new DOMXPath($document);
        $root = '/quiqqer/bricks/templateAreas';
        $expected = [];

        foreach (['topBanner', 'navAction', 'headerSuffix', 'footerPrefix', 'footer'] as $name) {
            $expected[] = "$root/areas/area[@name='$name']";
        }

        $productAreas = ['productSidebarPrefix', 'productSidebarSuffix', 'productCategoryPrefix', 'productCategorySuffix'];

        foreach ($productAreas as $name) {
            $expected[] = "$root/areas/area[@name='$name'][@site-type='products/category']";
        }

        foreach (['startPage', 'noSidebar', 'fullWidth', 'noSidebarThin', 'leftSidebar', 'rightSidebar'] as $layout) {
            $path = "$root/layouts/layout[@layout='layout/$layout']";
            $expected[] = "$path/area[@name='contentPrefix']";
            $expected[] = "$path/area[@name='contentSuffix']";

            if ($layout === 'leftSidebar' || $layout === 'rightSidebar') {
                $expected[] = "$path/area[@name='$layout']";
            }
        }

        foreach ($expected as $path) {
            $areas = $xpath->query($path);
            self::assertInstanceOf(DOMNodeList::class, $areas);
            self::assertCount(1, $areas, $path);
            self::assertSame('1', $xpath->evaluate("string($path/@inheritance)"), $path);
        }
    }
}
