"""Check Cologne's back-to-top and motion contracts without loading the shop."""
from pathlib import Path
import re
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[2]
REDUCED = "@media not all and (prefers-reduced-motion: no-preference)"


def css(name):
    source = (ROOT / "bin/css" / (name + ".css")).read_text()
    return " ".join(re.sub(r"/\*.*?\*/", "", source, flags=re.S).split())


class ToTopMotion(unittest.TestCase):
    def test_reduced_motion_styles(self):
        reduced = re.search(re.escape(REDUCED) + r"\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}", css("style"))
        self.assertIsNotNone(reduced)
        rules = re.findall(r"([^{}]+)\{([^{}]*)\}", reduced[1])
        for selector, declaration in [
            (".toTop", "transition: none"),
            ("a.toTop:before", "transition: none"),
            (".toTop:hover:before", "transform: none"),
        ]:
            with self.subTest(selector=selector):
                self.assertTrue(any(
                    selector in map(str.strip, selectors.split(","))
                    and declaration in map(str.strip, declarations.split(";"))
                    for selectors, declarations in rules
                ))

    def test_jump_and_preference_change(self):
        template = (ROOT / "template/footer/toTop.html").read_text()
        self.assertIn('href="#top" class="toTop" data-name="toTop"', template)
        scripts = ROOT / "bin/javascript"
        init = (scripts / "init.js").read_text()
        start = init.index("const toTop =")
        closing = "\n        }\n"
        handler = init[start:init.index(closing, start) + len(closing)]
        motion = (scripts / "Motion.js").read_text()
        harness = """
        const assert = require('node:assert/strict');
        let Motion, change;
        const media = {
            matches: false,
            addEventListener(name, fn) {
                assert.equal(name, 'change');
                change = fn;
            }
        };
        const calls = [];
        const window = {
            matchMedia: query => {
                assert.equal(query, '(prefers-reduced-motion: no-preference)');
                return media;
            },
            scroll: options => calls.push(options),
            addEventListener() {},
            removeEventListener() {}
        };
        const document = {documentElement: {style: {scrollBehavior: ''}}};
        const define = (_, deps, factory) => Motion = factory();
        """
        checks = """
        function bind(selector) {
            let update, click;
            const attributes = {};
            const link = {
                classList: {toggle: (name, value) => attributes[name] = value},
                getAttribute: name => attributes[name] ?? null,
                hasAttribute: name => name in attributes,
                setAttribute: (name, value) => attributes[name] = value,
                removeAttribute: name => delete attributes[name],
                addEventListener: (name, fn) => {
                    if (name === 'click') click = fn;
                },
                blur: () => document.activeElement = null
            };
            document.querySelector = query => query === selector ? link : null;
            let y = 300;
            const QUI = {
                getScroll: () => ({y}),
                addEvent(name, fn) {
                    assert.equal(name, 'scroll');
                    update = fn;
                }
            };
            HANDLER
            assert.equal(attributes.tabindex, '-1');
            assert.equal(attributes['aria-hidden'], 'true');
            y = 301;
            update();
            assert.equal(attributes.toTop__show, true);
            assert.equal(attributes['aria-hidden'], 'false');
            assert.equal(attributes.tabindex, undefined);
            const native = {button: 0, preventDefault: () => assert.fail('native click intercepted')};
            for (const [name, value] of [
                ['target', '_blank'],
                ['download', ''],
                ['data-qui-disableTemplateScroll', '1']
            ]) {
                link.setAttribute(name, value);
                click(native);
                link.removeAttribute(name);
            }
            for (const key of ['defaultPrevented', 'ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
                click({...native, [key]: true});
            }
            click({...native, button: 1});
            let prevented = false;
            document.activeElement = link;
            click({button: 0, preventDefault: () => prevented = true});
            assert.ok(prevented);
            if (media.matches) {
                media.matches = false;
                change();
            }
            y = 0;
            update();
            assert.equal(document.activeElement, null);
            assert.equal(attributes.toTop__show, false);
            assert.equal(attributes['aria-hidden'], 'true');
            assert.equal(attributes.tabindex, '-1');
        }
        bind('a[data-name="toTop"][href="#top"]');
        media.matches = true;
        bind('a.toTop[href="#top"]');
        assert.deepEqual(calls, [
            {top: 0, behavior: 'instant'},
            {top: 0, behavior: 'smooth'},
            {top: 0, behavior: 'instant'}
        ]);
        """
        subprocess.run(["node", "-"], input=harness + motion + checks.replace("HANDLER", handler),
                       text=True, check=True)


if __name__ == "__main__":
    unittest.main()
