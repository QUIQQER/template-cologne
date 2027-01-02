<?php

use QUI\Cache\Manager;
use QUI\Interfaces\Projects\Site;
use QUI\Projects\Project;
use QUI\TemplateCologne\Controls\Menu\Categories;

if (PHP_SAPI !== 'cli' || realpath($_SERVER['SCRIPT_FILENAME']) !== __FILE__) {
    return;
}

require __DIR__ . '/categories-cache/Site.php';
require __DIR__ . '/categories-cache/Project.php';
require __DIR__ . '/categories-cache/Utils.php';
require __DIR__ . '/categories-cache/EventHandler.php';
require __DIR__ . '/categories-cache/Manager.php';
require __DIR__ . '/categories-cache/Exception.php';
require __DIR__ . '/categories-cache/Control.php';
require __DIR__ . '/categories-cache/QUI.php';
require __DIR__ . '/categories-cache/Page.php';
require __DIR__ . '/categories-cache/CachedPage.php';

require dirname(__DIR__, 2) . '/src/QUI/TemplateCologne/Controls/Menu/Categories.php';

$render = static function (
    Site $page,
    string $project = 'shop',
    string $language = 'de',
    array $options = []
): string {
    $Control = new Categories($options + [
        'Project' => new Project($project, $language),
        'Site' => $page
    ]);

    return $Control->getBody();
};

$cases = [
    'default' => $render(new CachedPage(1)),
    'page' => $render(new CachedPage(2)),
    'shared path across pages' => $render(new CachedPage(2, 'page/1')),
    'alternate path on same page' => $render(new CachedPage(1, 'alternate')),
    'project' => $render(new CachedPage(1), 'other'),
    'language' => $render(new CachedPage(1), 'shop', 'en'),
    'start page' => $render(new CachedPage(1), options: ['startId' => 2]),
    'description' => $render(new CachedPage(1), options: ['showDescFor' => 'none']),
    'basket' => $render(new CachedPage(1), options: ['showBasketButton' => true]),
    'page without path' => $render(new Page(1)),
    'second page without path' => $render(new Page(2))
];

$errors = [];
foreach ($cases as $name => $body) {
    if (array_search($body, $cases, true) !== $name) {
        $errors[] = "Cache collision: $name";
    }
}

if ($render(new CachedPage(1)) !== $cases['default'] || $render(new Page(1)) !== $cases['page without path']) {
    $errors[] = 'Equivalent page instances missed the cache';
}

$options = [
    'showDescFor' => 'none',
    'showBasketButton' => true
];
$first = $render(new CachedPage(1), options: $options);
if ($render(new CachedPage(1), options: array_reverse($options)) !== $first) {
    $errors[] = 'Option order changed the key';
}

if ($errors) {
    throw new RuntimeException(implode(PHP_EOL, $errors));
}

echo count($cases) . " distinct cases and 3 cache hits passed\n";
