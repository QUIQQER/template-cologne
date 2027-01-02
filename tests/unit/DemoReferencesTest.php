<?php

namespace QUI\TemplateCologne\Tests\Unit;

use DOMDocument;
use DOMXPath;
use PHPUnit\Framework\TestCase;
use QUI\Bricks\Utils;

final class DemoReferencesTest extends TestCase
{
    public function testCologneDemoReferences(): void
    {
        $demo = new DOMDocument();
        self::assertTrue($demo->load(dirname(__DIR__, 2) . '/demodata.xml', LIBXML_NONET));
        $xpath = new DOMXPath($demo);
        self::assertTrue($xpath->evaluate('boolean(/data/project)'));
        self::assertSame([], $this->problems($xpath));

        $home = '/data/project/sites/site[@identifier="home"]';
        $category = $home . '/children/site[@identifier="products"]/attributes';
        $image = $xpath->evaluate(
            'string(' . $category . '/attribute[@name="image_emotion"])'
        );
        self::assertSame('${media:categoryMain}', $image);

        $targets = [
            'brick.startpageHeader' => 'products',
            'brick.footer.logoAndSocial' => 'home'
        ];
        foreach ($targets as $identifier => $target) {
            $brick = 'brick[@identifier="' . $identifier . '"]';
            self::assertCount(1, $xpath->query($home . '/bricks/area/' . $brick));
            $content = $xpath->evaluate('string(/data/bricks/' . $brick . '/attributes/attribute[@name="content"])');
            self::assertStringContainsString('href="${siteurl:' . $target . '}"', $content);
        }

        // The demo importer replaces boolean settings with an empty string.
        $footer = $xpath->query('//site[@identifier="home"]/bricks/area[@type="footer"]/brick');
        self::assertCount(4, $footer);
        foreach ($footer as $brick) {
            $json = $xpath->evaluate('string(attributes/attribute[@name="settings"])', $brick);
            $settings = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
            self::assertSame(1, $settings['inheritance'] ?? null, $brick->getAttribute('identifier'));
        }
    }

    public function testReferenceScope(): void
    {
        $demo = new DOMDocument();
        $xml = <<<'XML'
            <data><project>
              <media><file identifier="logo" path="acme-logo.svg"/></media>
              <settings><setting name="logo" value="${media:logo}"/></settings>
              <!-- ${media:ignored} ${siteurl:ignored} -->
              <sites><site><attributes><attribute name="layout">layout/startPage</attribute></attributes>
                <children><site identifier="contact"><bricks>
                  <area type="footer"><brick/></area>
                  <area type="contentPrefix"><brick/></area>
                  <area type="extension"><brick/></area>
                  <area type="empty"/>
                  <area type="leftSidebar"><brick/></area>
                </bricks></site></children>
              </site></sites>
            </project><bricks><brick><attributes>
              <attribute name="areas">,footer, extension, typo,</attribute>
              <attribute name="settings"><![CDATA[${media:logo} ${media:missing}]]></attribute>
              <attribute name="content"><![CDATA[${siteurl:contact} ${siteurl:missing}]]></attribute>
            </attributes></brick></bricks></data>
            XML;
        self::assertTrue($demo->loadXML($xml, LIBXML_NONET));

        $expected = [
            'media:missing',
            'siteurl:missing',
            'placement:leftSidebar',
            'areas:typo'
        ];
        self::assertSame($expected, $this->problems(new DOMXPath($demo), ['extension']));
    }

    /**
     * @param list<string> $externalAreas
     * @return list<string>
     */
    private function problems(DOMXPath $demo, array $externalAreas = []): array
    {
        $root = dirname(__DIR__, 2);
        $errors = [];
        $media = [];

        foreach ($demo->query('/data/project/media/file') as $file) {
            $media[$file->getAttribute('identifier')] = true;
            $path = $file->getAttribute('path');
            if (
                $path === ''
                || in_array('..', explode('/', $path), true)
                || !file_exists($root . '/bin/media/' . $path)
            ) {
                $errors[] = 'file:' . $path;
            }
        }

        $sites = [];
        foreach ($demo->query('/data/project/sites//site/@identifier') as $identifier) {
            $sites[$identifier->nodeValue] = true;
        }

        foreach ($demo->query('//@* | //text()') as $node) {
            preg_match_all('/\$\{(media|siteurl|site):([^}]+)\}/', $node->nodeValue, $matches, PREG_SET_ORDER);
            foreach ($matches as [, $kind, $id]) {
                $known = $kind === 'media' ? isset($media[$id]) : isset($sites[$id]);
                if (!$known) {
                    $errors[] = $kind . ':' . $id;
                }
            }
        }

        $site = new DOMDocument();
        self::assertTrue($site->load($root . '/site.xml', LIBXML_NONET));
        $layouts = [];
        foreach ((new DOMXPath($site))->query('/quiqqer/site/layouts/layout/@type') as $type) {
            if (is_file($root . '/' . $type->nodeValue . '.html')) {
                $layouts[] = $type->nodeValue;
            }
        }

        $refs = '/data/project/settings/setting[@name="layout"]/@value | //site/attributes/attribute[@name="layout"]';
        foreach ($demo->query($refs) as $ref) {
            $layout = trim($ref->textContent);
            if (
                $layout !== ''
                && !in_array($layout, $layouts, true)
            ) {
                $errors[] = 'layout:' . $layout;
            }
        }

        $xml = $root . '/bricks.xml';
        foreach ($demo->query('//site/bricks/area[brick]') as $area) {
            $layout = $demo->evaluate(
                'normalize-space((ancestor::site/attributes/attribute[@name="layout" and normalize-space()])[last()])',
                $area
            );
            $type = $demo->evaluate('normalize-space(ancestor::site[1]/attributes/attribute[@name="type"])', $area);
            $local = Utils::getTemplateAreasFromXML($xml, $layout ?: false, $type ?: false);
            $name = $area->getAttribute('type');
            $available = array_merge(array_column($local, 'name'), $externalAreas);
            if (!in_array($name, $available, true)) {
                $errors[] = 'placement:' . $name;
            }
        }

        $all = array_column(Utils::getTemplateAreasFromXML($xml), 'name');
        $allowed = array_merge($all, $externalAreas, ['']);
        foreach ($demo->query('/data/bricks/brick/attributes/attribute[@name="areas"]') as $list) {
            $names = array_map('trim', explode(',', $list->textContent));
            foreach (array_diff($names, $allowed) as $name) {
                $errors[] = 'areas:' . $name;
            }
        }

        return array_values(array_unique($errors));
    }
}
