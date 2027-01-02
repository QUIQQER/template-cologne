"""Verify editor and menu declarations without a running QUIQQER installation."""
from pathlib import Path
import re
import unittest
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[2]
SETTINGS = ElementTree.parse(ROOT / 'settings.xml')
SITE = ElementTree.parse(ROOT / 'site.xml')
GROUP = 'quiqqer/template-cologne'
EDITOR = SETTINGS.find('.//wysiwyg')


class EditorSettingsTest(unittest.TestCase):
    def test_menu_controls(self):
        for document, key, control in [
            (SETTINGS, 'settings.menuId', 'InputMultiLang'),
            (SITE, 'independentMenuId', 'Input')
        ]:
            for suffix in ['', 'LoggedIn']:
                name = 'templateCologne.' + key + suffix
                field = document.find(f'.//input[@conf="{name}"]')
                self.assertEqual(field.get('data-qui'), 'package/quiqqer/menu/bin/Controls/Independent/' + control)
        self.assertIn('templateCologne.independentMenuIdLoggedIn', [node.text for node in SITE.findall('.//attribute')])
        self.assertIsNotNone(SETTINGS.find('.//conf[@name="menuIdLoggedIn"]'))
        self.assertEqual(SETTINGS.findtext('.//conf[@name="inheritIndependentMenu"]/defaultvalue'), '0')

    def test_editor_styles(self):
        variants = [
            'primary', 'primary-outline', 'secondary', 'secondary-outline',
            'light', 'dark', 'dark-outline', 'white', 'white-outline'
        ]
        expected = {'editor.element.textLead': ('p', 'text-lead')}
        buttons = (ROOT / 'bin/css/buttons.css').read_text()
        for variant in variants:
            expected['editor.element.btn.' + variant.replace('-', '.')] = ('a', 'btn btn-' + variant)
            self.assertRegex(buttons, r'\.btn-' + variant + r'\b(?!-)')
        for size in ('small', 'large'):
            expected['editor.element.btn.primary.' + size] = ('a', 'btn btn-primary btn-' + size)
            self.assertIn('.btn-' + size + ',', buttons)
        styles = EDITOR.findall('styles/style')
        self.assertEqual(len(styles), len(expected))
        for style in styles:
            label = style.find('locale')
            self.assertEqual(label.get('group'), GROUP)
            self.assertEqual((style.get('element'), style.findtext('attributes/attribute[@name="class"]')),
                             expected.pop(label.get('var')))
        self.assertIn('.text-lead', (ROOT / 'bin/css/style.css').read_text())
        self.assertIn('.btn:focus-visible', buttons)

    def test_translations(self):
        keys = [node.get('var') for node in EDITOR.findall('styles/style/locale')]
        for document in [SETTINGS, SITE]:
            for field in document.findall('.//input'):
                if field.get('conf', '').endswith(('LoggedIn', 'inheritIndependentMenu')):
                    keys.extend(node.get('var') for node in field.findall('.//locale'))
        search = SETTINGS.find('.//select[@conf="templateCologne.settings.search"]')
        self.assertEqual([option.get('value') for option in search.findall('option')],
                         ['input', 'inputAndIcon', 'hide'])
        self.assertEqual(SETTINGS.findtext('.//conf[@name="search"]/defaultvalue'), 'input')
        keys.extend(node.get('var') for node in search.findall('.//locale'))
        self.assertEqual(len(keys), 22)
        for path in (ROOT / 'locale').glob('*.xml'):
            locale = ElementTree.parse(path)
            for key in keys:
                label = locale.findtext(f'.//groups[@name="{GROUP}"]/locale[@name="{key}"]/{path.stem}')
                self.assertTrue(label and label.strip(), (path, key))

    def test_project_palette_contract(self):
        editor = [node.get('src').split('/')[-1] for node in EDITOR.findall('css')]
        frontend = (ROOT / 'template/head/styles.html').read_text()
        for filename in ['variables.css', 'style.css', 'buttons.css', 'form.css']:
            self.assertIn(filename, editor)
            self.assertIn('bin/css/' + filename, frontend)
        self.assertLess(editor.index('variables.css'), editor.index('buttons.css'))
        self.assertLess(editor.index('variables.css'), editor.index('form.css'))
        self.assertIn('.form-text', (ROOT / 'bin/css/form.css').read_text())
        variables = (ROOT / 'bin/css/variables.css').read_text()
        for role in ['primary', 'secondary', 'light', 'dark']:
            self.assertIn(f'--qui-colors-{role}: var(--theme--qui-colors-{role}, var(--_q-controlConf-cologne-{role}));',
                          variables)
        self.assertIn('var(--qui-colors-primary, #2164ae)', variables)
        buttons = (ROOT / 'bin/css/buttons.css').read_text()
        self.assertIn('var(--qui-colors-primary, #3986dd)', buttons)
        self.assertIn('--_btn-bg: var(--_btn-primary)', buttons)
        self.assertIn('showArrow=false', (ROOT / 'template/topBar.html').read_text())


if __name__ == '__main__':
    unittest.main()
