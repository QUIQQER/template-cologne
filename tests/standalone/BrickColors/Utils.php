<?php

namespace QUI\Projects\Media;

final class Utils
{
    public static function isMediaUrl(string $source): bool
    {
        return str_starts_with($source, 'image.php?');
    }

    public static function getImageByUrl(string $source): ?Image
    {
        return match ($source) {
            'image.php?id=1' => new Image(true),
            'image.php?id=2' => new Image(false),
            default => null
        };
    }
}
