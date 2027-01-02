<?php

namespace QUI\TemplateCologne\Tests\Unit;

use PHPUnit\Framework\TestCase;
use QUI\TemplateCologne\Utils;

class UtilsTest extends TestCase
{
    public function testBrickAcceptsPlainHexColorsWithoutProjectLookup(): void
    {
        $Brick = $this->createMock(\QUI\Bricks\Brick::class);
        $Brick->method('getSetting')->willReturnMap([
            ['enableBrickBgColor', 'enable.useBrickSetting'],
            ['brickBgColor', '#123456'],
            ['enableBrickTextColor', 'disable']
        ]);
        $Brick->expects(self::never())->method('getAttribute');

        self::assertSame('background-color: #123456;', Utils::getBrickColors($Brick));
    }

    public function testLegacyBrickDoesNotApplyStoredColorsWithoutAnEnabledMode(): void
    {
        $Brick = $this->createMock(\QUI\Bricks\Brick::class);
        $Brick->method('getSetting')->willReturnMap([
            ['enableBrickBgColor', false],
            ['enableBrickTextColor', false],
            ['brickBgColor', '#ffffff'],
            ['brickTextColor', '#111111']
        ]);
        $Brick->expects(self::never())->method('getAttribute');

        self::assertSame('', Utils::getBrickColors($Brick));
    }

    public function testConvertBrickCSSClassReturnsEmptyStringForEmptyInput(): void
    {
        self::assertSame('', Utils::convertBrickCSSClass([]));
    }

    public function testConvertBrickCSSClassPrefixesEveryClass(): void
    {
        self::assertSame(
            ' brick-container__fullWidth brick-container__noSpacing',
            Utils::convertBrickCSSClass(['fullWidth', 'noSpacing'])
        );
    }
}
