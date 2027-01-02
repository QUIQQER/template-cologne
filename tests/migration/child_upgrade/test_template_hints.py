import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


CLI = Path(__file__).resolve().parents[3] / "migration/compare_overrides.py"
TOP_BAR = "template/topBar.html"


class TemplateHintsTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.addCleanup(temporary.cleanup)
        self.parent = Path(temporary.name, "parent")
        self.child = Path(temporary.name, "child")
        for root in (self.parent, self.child):
            (root / "template").mkdir(parents=True)

    def compare(self, original=None):
        base = ["--old", original] if original else ["--unknown-base"]
        result = subprocess.run(
            [sys.executable, CLI, *base, "--new", self.parent, "--child", self.child],
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn(str(self.child), result.stdout)
        return {row["path"]: row for row in map(json.loads, result.stdout.splitlines())}

    def test_direct_access_in_else_branch_and_multiline_output(self):
        (self.parent / TOP_BAR).write_text(r'{control control="QUI\FrontendUsers\Controls\UserIcon"}')
        override = "{if isset($User)}\n{$User->getId()}\n{else}\n{if $User->getId()}\n{/if}\n{/if}\n{\n $User->getId()}"
        (self.child / TOP_BAR).write_text(override)
        self.assertEqual(self.compare()[TOP_BAR]["hints"], [
            {"issue": "unguarded_user_get_id", "child_line": 4},
            {"issue": "unguarded_user_get_id", "child_line": 8},
        ])
        self.assertEqual((self.child / TOP_BAR).read_text(), override)

    def test_guarded_access_and_inactive_smarty_are_ignored(self):
        (self.child / TOP_BAR).write_text("""
            {* {$User->getId()} *}
            {literal}{$User->getId()}{/literal}
            {assign var="example" value='$User->getId()'}
            {if isset($User) && $User->getId()}
                {if $show}{$User->getId()}{/if}
            {/if}
            {if $User}{$User->getId()}{/if}
        """)
        self.assertNotIn("hints", self.compare()[TOP_BAR])

    def test_missing_hooks_are_counted_per_override_and_located_in_parent(self):
        hook = '{template_event name="quiqqer::template-cologne::body::afterTopBar"}'
        (self.parent / "index.html").write_text(hook + "\n" + hook)
        (self.parent / "template/page.html").write_text(hook)
        (self.child / "index.html").write_text(
            "{template_event Template=$Template\n name = 'quiqqer::template-cologne::body::afterTopBar'}\n"
            "{* " + hook + " *}"
        )
        rows = self.compare()
        self.assertEqual(list(rows), ["index.html"])
        self.assertEqual(rows["index.html"]["hints"], [{
            "issue": "missing_hook",
            "name": "quiqqer::template-cologne::body::afterTopBar",
            "parent_line": 2,
        }])

    def test_similarly_named_plugin_does_not_replace_target_hook(self):
        original = self.parent.parent / "original"
        original.mkdir()
        override = '{template_event_extra name="afterTopBar"}'
        for root in (original, self.child):
            (root / "page.tpl").write_text(override)
        (self.parent / "page.tpl").write_text('{template_event name="afterTopBar"}')

        row = self.compare(original)["page.tpl"]
        self.assertEqual(row["action"], "try_inheritance")
        self.assertEqual(row["hints"], [
            {"issue": "missing_hook", "name": "afterTopBar", "parent_line": 1},
        ])

    def test_only_top_bar_is_checked_for_user_access(self):
        (self.child / "index.html").write_text("{$User->getId()}")
        self.assertNotIn("hints", self.compare()["index.html"])

    def test_tab_selector_without_matching_button_is_located(self):
        path = "theme.css"
        (self.child / path).write_text("""
            /* li.product-data-more-tabs-tab {} */
            .tabs li.product-data-more-tabs-tab.active,
            .tabs button.product-data-more-tabs-tab.active {}
            li.product-data-more-tabs-tab:focus-visible {}
            .other { content: "li.product-data-more-tabs-tab"; }
            li.product-data-more-tabs-tab-extra {}
        """)
        self.assertEqual(self.compare()[path]["hints"], [
            {"issue": "legacy_tab_selector", "child_line": 5},
        ])

    def test_tab_pair_must_match_quoted_attribute_values(self):
        (self.child / "theme.css").write_text("""
            li.product-data-more-tabs-tab[data-state="active"],
            button.product-data-more-tabs-tab[data-state="hidden"] {}
            li.product-data-more-tabs-tab[title="one,two"],
            button.product-data-more-tabs-tab[title="one,two"] {}
        """)
        self.assertEqual(self.compare()["theme.css"]["hints"], [
            {"issue": "legacy_tab_selector", "child_line": 2},
        ])

    def test_tab_element_names_ignore_case_but_classes_do_not(self):
        (self.child / "theme.css").write_text("""
            LI.product-data-more-tabs-tab {}
            li.product-data-more-tabs-tab, BUTTON.product-data-more-tabs-tab {}
            LI.PRODUCT-DATA-MORE-TABS-TAB {}
        """)
        self.assertEqual(self.compare()["theme.css"]["hints"], [
            {"issue": "legacy_tab_selector", "child_line": 2},
        ])
