<?php

namespace {
    final class QUI
    {
        public static bool $loggedIn;

        public static function getUserBySession(): object
        {
            return (object)['authenticated' => self::$loggedIn];
        }

        public static function getUsers(): object
        {
            return new class {
                public function isAuth(object $user): bool
                {
                    return $user->authenticated;
                }
            };
        }

        public static function getRewrite(): object
        {
            return new class {
                public function getPath(): array
                {
                    return [];
                }
            };
        }
    }
}
