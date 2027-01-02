<?php

namespace QUI\Interfaces\Projects {
    interface Site
    {
    }
}

namespace {
    use QUI\Interfaces\Projects\Site;
    use QUI\TemplateCologne\BreadcrumbSettings;
    use QUI\TemplateCologne\Utils;

    if (PHP_SAPI !== 'cli' || realpath($_SERVER['SCRIPT_FILENAME']) !== __FILE__) {
        return;
    }

    require dirname(__DIR__, 2) . '/src/QUI/TemplateCologne/Utils.php';
    require dirname(__DIR__, 2) . '/src/QUI/TemplateCologne/BreadcrumbSettings.php';

    final class Page implements Site
    {
        public function __construct(
            private int $id,
            private object $project,
            public string $visibility = 'inherit',
            public string $position = 'inherit',
            public string $type = '',
            public array $parents = []
        ) {
        }

        public function getId(): int
        {
            return $this->id;
        }

        public function getProject(): object
        {
            return $this->project;
        }

        public function getParents(): array
        {
            return $this->parents;
        }

        public function getAttribute(string $key): string
        {
            return match ($key) {
                'templateCologne.breadcrumb.visibility' => $this->visibility,
                'templateCologne.breadcrumb.position' => $this->position,
                'type' => $this->type
            };
        }
    }

    $project = new class {
        public string $position = '';

        public function getConfig(string $key): string
        {
            return $this->position;
        }
    };
    $root = new Page(1, $project, 'hideBranch', 'afterMenu');
    $child = new Page(2, $project, 'showDescendants');
    $leaf = new Page(3, $project, parents: [$root, $child]);
    $other = new Page(4, $project, 'hideBranch');
    $cached = ['showBreadcrumb' => false, 'pageTitle' => 'both'];
    $check = static function (array $path, bool $visible, string $position) use ($cached): void {
        $site = $path[array_key_last($path)];
        $actual = BreadcrumbSettings::apply($site, $path, $cached);
        if ($actual !== ['showBreadcrumb' => $visible, 'pageTitle' => 'both', 'breadcrumbPosition' => $position]) {
            throw new RuntimeException('Unexpected breadcrumb settings');
        }
    };

    $check([$root, $child], false, 'afterMenu');
    $check([$root, $child, $leaf], true, 'afterMenu');
    $check([$other, $leaf], false, 'afterHeader');
    $check([$root, $child, $leaf], true, 'afterMenu');
    $leaf->position = 'afterHeader';
    $leaf->visibility = 'show';
    $check([$other, $leaf], true, 'afterHeader');
    $leaf->visibility = 'inherit';
    $child->visibility = 'show';
    $check([$root, $child, $leaf], false, 'afterHeader');
    $child->visibility = 'showBranch';
    $check([$root, $child, $leaf], true, 'afterHeader');
    $leaf->position = 'inherit';
    $fallback = BreadcrumbSettings::apply($leaf, [], $cached);
    if (!$fallback['showBreadcrumb'] || $fallback['breadcrumbPosition'] !== 'afterMenu') {
        throw new RuntimeException('Parent fallback failed');
    }

    $overlay = $cached + ['navInitialTransparent' => true];
    $visible = BreadcrumbSettings::apply($leaf, [$root, $child, $leaf], $overlay);
    $hidden = BreadcrumbSettings::apply($leaf, [$other, $leaf], $overlay);
    if ($visible['navInitialTransparent'] || !$hidden['navInitialTransparent']) {
        throw new RuntimeException('Navigation overlay must follow the visible slot');
    }

    $project->position = 'afterMenu';
    $check([$other, $leaf], false, 'afterMenu');
    foreach (Utils::ORDER_SITE_TYPES as $type) {
        $leaf->type = $type;
        foreach (['minimal' => false, 'compact' => false, 'full' => true] as $mode => $visible) {
            $leaf->visibility = $visible ? 'hideBranch' : 'showBranch';
            $config = ['showBreadcrumb' => $visible, 'pageTitle' => 'breadcrumb'];
            $result = BreadcrumbSettings::apply($leaf, [$other, $leaf], $config);
            if ($result['showBreadcrumb'] !== $visible || $result['pageTitle'] !== 'breadcrumb') {
                throw new RuntimeException("Checkout override failed for $mode");
            }
        }
    }

    echo "9 route, 2 overlay and 9 checkout cases passed\n";
}
