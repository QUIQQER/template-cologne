<?php

declare(strict_types=1);

namespace QUI\TemplateCologne\Tests\ProductTabContent;

use QUI\TemplateCologne\Controls\ProductTabs;
use RuntimeException;

// Run with php -n tests/standalone/product-tab-content.php without a shop bootstrap.
if (PHP_SAPI !== 'cli' || realpath($_SERVER['SCRIPT_FILENAME']) !== __FILE__) {
    return;
}

require __DIR__ . '/ProductTabContent/Fields.php';
require __DIR__ . '/ProductTabContent/Field.php';
require __DIR__ . '/ProductTabContent/Product.php';
require __DIR__ . '/ProductTabContent/Control.php';
require __DIR__ . '/ProductTabContent/Engine.php';
require __DIR__ . '/ProductTabContent/Shop.php';

class_alias(Shop::class, \QUI::class);
class_alias(Control::class, \QUI\Control::class);
class_alias(Fields::class, \QUI\ERP\Products\Handler\Fields::class);
class_alias(Product::class, \QUI\ERP\Products\Interfaces\ProductInterface::class);

require dirname(__DIR__, 2) . '/src/QUI/TemplateCologne/Controls/ProductTabs.php';

function checkTabs(string $case, string $description, string|int $detail, array $visible): void
{
    $attributes = [
        'Product' => new Product($description),
        'detailFields' => [
            new Field(7, [
                'en' => 'English text',
                'de' => $detail
            ])
        ]
    ];

    foreach ([false, true] as $hideEmpty) {
        Shop::$engine = new Engine();
        $control = new ProductTabs($attributes, $hideEmpty);
        $body = $control->getBody();
        $tabs = Shop::$engine->tabs;
        $expected = $hideEmpty ? $visible : ['Description', 'F7'];
        $context = $case . ' hideEmptyFields=' . (int)$hideEmpty;

        if (array_keys($tabs) !== $expected) {
            throw new RuntimeException($context . ' unexpected tabs: ' . implode(', ', array_keys($tabs)));
        }

        if (!$expected && !str_contains($body, 'hidden')) {
            throw new RuntimeException($context . ' missing hidden container');
        }

        if (
            in_array($detail, ['0', 0], true)
            && !$tabs['F7']['localizedZero']
        ) {
            throw new RuntimeException($context . ' missing localized zero');
        }

        echo "ok $context\n";
    }
}

$both = ['Description', 'F7'];
checkTabs('decimal', '<p>&#160;</p>', '<p>&#160;</p>', []);
checkTabs('hexadecimal', '<p>&#xA0;</p>', '<p>&#xa0;</p>', []);
checkTabs('mixed blanks', "<p>&nbsp; &#0160;<br /></p>\n<p>&#X00A0;</p>", 'Text', ['F7']);
checkTabs('current language', 'Text', "<p>\u{00A0}&nbsp;<br></p>", ['Description']);
checkTabs('zero', '0', '0', $both);
checkTabs('numeric zero', '<p>&#160;0</p>', 0, $both);
checkTabs('visible entities', '<p>&#161;</p>', '<p>&#xA1;</p>', $both);
checkTabs('escaped text', '<p>&lt;br&gt;</p>', '<p>&amp;#160;</p>', $both);
checkTabs('media', '<p>&#160;<img src="image.png"></p>', '<video src="clip.mp4"></video>', $both);
checkTabs('controls', '<div data-qui="test"></div>', '<p data-qui="test">&#xA0;</p>', $both);

$description = 'Inherited description';
$first = [
    'Product' => new Product($description),
    'Files' => new class {
        public function create(): string
        {
            return '<a href="guide.pdf">Guide</a>';
        }
    },
    'detailFields' => [
        new Field(7, ['de' => 'Blue'])
    ]
];
$second = [
    'Product' => new Product($description),
    'Files' => null,
    'detailFields' => [
        new Field(8, ['de' => 0])
    ]
];

Shop::$engine = new Engine();
foreach ([$first, $second, $first] as $step => $variant) {
    $control = new ProductTabs($variant, true);
    $control->getBody();
    $engine = Shop::$engine;
    $expected = $step === 1 ? ['Description', 'F8'] : ['Description', 'Files', 'F7'];
    $fieldKey = $step === 1 ? 'F8' : 'F7';

    if (
        array_keys($engine->tabs) !== $expected
        || $engine->content !== $description
        || $engine->files !== $variant['Files']
        || $engine->tabs[$fieldKey]['Field'] !== $variant['detailFields'][0]
        || ($step === 1 && !$engine->tabs['F8']['localizedZero'])
    ) {
        throw new RuntimeException("Unexpected variant content at step $step");
    }
}

echo "ok variant switch and return\n";
