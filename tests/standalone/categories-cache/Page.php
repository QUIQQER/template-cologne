<?php

namespace {
    use QUI\Interfaces\Projects\Site;

    class Page implements Site
    {
        public function __construct(private int $id)
        {
        }

        public function getId(): int
        {
            return $this->id;
        }
    }
}
