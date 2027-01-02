<?php

namespace QUI\TemplateCologne\Tests\Unit;

use PHPUnit\Framework\TestCase;
use Smarty;

final class TemplateHeadEventsTest extends TestCase
{
    public function testChildStylesAndBreadcrumbEvents(): void
    {
        $root = dirname(__DIR__, 2);
        $smarty = new Smarty();
        $smarty->registerPlugin('modifier', 'trim', 'trim');
        foreach (['fontawesome', 'unsemantic'] as $name) {
            $smarty->registerPlugin('function', $name, static fn(): string => '');
        }

        $template = new class {
            public bool $demo = false;

            public function getAttribute(string $name): bool
            {
                return $name === 'includeDemoCss' && $this->demo;
            }

            public function getTemplateUrl(string $path): string
            {
                return '/child/' . $path;
            }
        };
        $smarty->assign([
            'Template' => $template,
            'Site' => new \stdClass(),
            'pageTitle' => 'breadcrumb'
        ]);
        $smarty->registerPlugin('function', 'template_event', static function (array $args) use ($template): string {
            self::assertSame($template, $args['Template']);
            return '[' . $args['name'] . ']';
        });
        $markup = " \n";
        $smarty->registerPlugin('function', 'fetch', static function (array $args) use (&$markup): string {
            self::assertSame('template/page/breadcrumb.html', $args['template']);
            self::assertSame('breadcrumb', $args['pageTitle']);
            return $markup;
        });

        $dir = sys_get_temp_dir() . '/cologne-events-' . bin2hex(random_bytes(8));
        mkdir($dir);
        try {
            $smarty->setCompileDir($dir);
            foreach ([false, true] as $enabled) {
                $template->demo = $enabled;
                $head = $smarty->fetch("$root/template/head/styles.html");
                self::assertSame((int)$enabled, substr_count($head, '/child/bin/css/demo.css'));
                $hook = '[quiqqer::template::header::afterCSSVariables]';
                self::assertSame(1, substr_count($head, $hook));
                [$before, $after] = explode($hook, $head);
                self::assertStringContainsString('variables.css', $before);
                self::assertStringContainsString('style.css', $after);
            }

            $slot = "$root/template/page/breadcrumbSlot.html";
            self::assertSame('', trim($smarty->fetch($slot)));
            $markup = '<nav>Child</nav>';
            self::assertSame(
                '[quiqqer::template::body::beforeBreadcrumb]<nav>Child</nav>[quiqqer::template::body::afterBreadcrumb]',
                preg_replace('/\s+/', '', $smarty->fetch($slot))
            );
        } finally {
            foreach (glob($dir . '/*') ?: [] as $file) {
                unlink($file);
            }
            rmdir($dir);
        }
    }
}
