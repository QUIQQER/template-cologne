<?php

namespace {
    final class Page extends Attributes implements QUI\Interfaces\Projects\Site
    {
        public function __construct(public int $id, private Project $project, public array $parent = [])
        {
        }

        public function getId(): int
        {
            return $this->id;
        }

        public function getParent(): Page|false
        {
            if (!$this->parent) {
                return false;
            }

            $parent = new Page(1, $this->project);
            $parent->attributes = $this->parent;
            return $parent;
        }

        public function getProject(): Project
        {
            return $this->project;
        }
    }
}
