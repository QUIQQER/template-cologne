import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


CLI = Path(__file__).resolve().parents[3] / "migration/compare_overrides.py"
VIEWS = Path("quiqqer/products/src/QUI/ERP/Products/Controls/Products")
TABS = r"QUI\TemplateCologne\Controls\ProductTabs"
CONTROL = r'''{control control="QUI\TemplateCologne\Controls\ProductTabs"
    Product=$Product details=$details Files=$Files detailFields=$detailFields}'''


class ProductHooksTest(unittest.TestCase):
    def compare(self, name, parent, child):
        path = VIEWS / name
        with tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent) as folder:
            target = Path(folder, "target")
            override = Path(folder, "child")
            for root, source in ((target, parent), (override, child)):
                (root / VIEWS).mkdir(parents=True)
                (root / path).write_text(source)
            result = subprocess.run(
                [sys.executable, CLI, "--unknown-base", "--new", target, "--child", override],
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertEqual((override / path).read_text(), child)
            return json.loads(result.stdout)

    def test_inactive_controls_do_not_replace_product_tabs(self):
        child = "{* " + CONTROL + " *}{literal}" + CONTROL + "{/literal}"
        row = self.compare("Product.html", "\n" + CONTROL, child)
        self.assertEqual(row["hints"], [
            {"issue": "missing_hook", "name": TABS, "parent_line": 2},
        ])

    def test_variant_tabs_require_the_parent_field_binding(self):
        child = CONTROL.replace("Files=$Files", "Files=$other")
        row = self.compare("ProductVariant.html", CONTROL, child)
        self.assertEqual(row["hints"], [
            {"issue": "missing_hook", "name": TABS + " Files=$Files", "parent_line": 1},
        ])

    def test_variant_field_views_and_required_field_container(self):
        parent = """<article data-name="product">
        <div class="product-data-fieldlist">
        {foreach $productAttributeGroups as $Field}
        {$Field->getView()->create()}
        {/foreach}
        </div>
        {$buttonsHtml}
        </article>"""
        child = parent.replace("product-data-fieldlist", "custom").replace(
            "{$Field->getView()->create()}", "{$Field->getTitle()}"
        )
        row = self.compare("ProductVariant.html", parent, child)
        self.assertEqual(row["hints"], [
            {"issue": "missing_hook", "name": "product-data-fieldlist", "parent_line": 2},
            {"issue": "missing_hook", "name": "$productAttributeGroups field view", "parent_line": 4},
        ])

    def test_nested_loop_preserves_outer_field_view(self):
        parent = """{foreach $productAttributeGroups as $Field}
{$Field->getView()->create()}
{/foreach}"""
        child = parent.replace(
            "{$Field", "{foreach $options as $option}{$option}{/foreach}\n{$Field"
        )
        self.assertNotIn("hints", self.compare("ProductVariant.html", parent, child))

    def test_nested_field_does_not_replace_outer_field_view(self):
        parent = """{foreach $productAttributeGroups as $Field}
{$Field->getView()->create()}
{/foreach}"""
        child = """{foreach $productAttributeGroups as $Field}
{foreach $options as $Field}
{$Field->getView()->create()}
{/foreach}
{/foreach}"""
        row = self.compare("ProductVariant.html", parent, child)
        self.assertEqual(row["hints"], [
            {"issue": "missing_hook", "name": "$productAttributeGroups field view", "parent_line": 2},
        ])

    def test_unchanged_and_reordered_controls_have_no_hints(self):
        child = "{control Files=$Files control='" + TABS + "'\n"
        child += "detailFields=$detailFields details=$details Product=$Product}"
        for name in ("Product.html", "ProductVariant.html"):
            self.assertNotIn("hints", self.compare(name, CONTROL, CONTROL))
            self.assertNotIn("hints", self.compare(name, CONTROL, child))

    def test_other_templates_are_outside_product_checks(self):
        self.assertNotIn("hints", self.compare("Other.html", CONTROL, ""))
