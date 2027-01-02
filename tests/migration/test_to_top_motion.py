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

    def test_footer_bar_and_pointer_states(self):
        styles = css("style") + css("footer")
        self.assertRegex(styles, r"\.toTop \{[^}]*pointer-events: none;")
        self.assertRegex(styles, r"\.toTop__show \{[^}]*pointer-events: auto;")
        footer = (ROOT / "template/footer/footer.html").read_text()
        self.assertIn("getAttribute('showToTopBar')", footer)
        self.assertIn('data-name="toTopBar"', footer)
        for variant in ["badge", "dashed", "stacked"]:
            self.assertIn(".toTopBar--" + variant, styles)
        for variant in ["primary-outline", "light-outline"]:
            self.assertIn("btn-" + variant, footer)

    def test_jump_and_preference_change(self):
        template = (ROOT / "template/footer/toTop.html").read_text()
        self.assertIn('href="#top" class="toTop" data-name="toTop"', template)
        scripts = ROOT / "bin/javascript"
        init = (scripts / "init.js").read_text()
        start = init.index("const Header =")
        handler = init[start:init.index("initScrollToAnchor(", start)]
        handler += init[init.index("function focusTarget("):init.index("function initScrollToAnchor(")]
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
            innerHeight: 600,
            innerWidth: 800,
            matchMedia: query => {
                assert.equal(query, '(prefers-reduced-motion: no-preference)');
                return media;
            },
            scroll: options => calls.push(options),
            addEventListener(name, callback) {
                if (name === 'pageshow') this.restore = callback;
            },
            removeEventListener() {}
        };
        const document = {documentElement: {style: {scrollBehavior: ''}}};
        document.body = {focus() { document.activeElement = this; }};
        const getComputedStyle = node => node.style;
        const define = (_, deps, factory) => Motion = factory();
        """
        checks = """
        function bind(selector, withBar = false) {
            let update, click;
            const attributes = {};
            const link = {
                classList: {toggle: (name, value) => attributes[name] = value},
                getAttribute: name => attributes[name] ?? null,
                hasAttribute: name => name in attributes,
                setAttribute: (name, value) => attributes[name] = value,
                removeAttribute: name => delete attributes[name],
                addEventListener: (name, fn) => {
                    if (name === 'click') click = event => fn({...event, currentTarget: link});
                },
                blur: () => document.activeElement = null
            };
            let top = 600;
            let barClick;
            let intersect;
            window.IntersectionObserver = class {
                constructor(callback) { intersect = callback; }
                observe(node) { assert.equal(node, bar); }
            };
            const bar = {
                style: {visibility: 'visible', pointerEvents: 'auto'},
                closest: () => null,
                getBoundingClientRect: () => ({top, bottom: top + 50, left: 0, right: 800, height: 50}),
                focus: () => document.activeElement = bar,
                addEventListener: (name, handler) => { barClick = handler; },
                getAttribute: () => null,
                hasAttribute: () => false
            };
            link.focus = () => document.activeElement = link;
            document.querySelector = query => {
                if (query === selector) return link;
                return withBar && query.includes('toTopBar') ? bar : null;
            };
            let y = 0;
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
            y = 300;
            update();
            assert.equal(attributes.toTop__show, false);
            y = 301;
            window.restore();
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
            if (withBar) {
                document.activeElement = link;
                top = 599;
                bar.style.visibility = 'hidden';
                update();
                assert.equal(attributes.toTop__show, true);
                bar.style.visibility = 'visible';
                bar.style.pointerEvents = 'none';
                update();
                assert.equal(attributes.toTop__show, true);
                bar.style.pointerEvents = 'auto';
                intersect();
                assert.equal(attributes.toTop__show, false);
                assert.equal(attributes.tabindex, '-1');
                assert.equal(document.activeElement, bar);
                barClick({button: 0, currentTarget: bar, preventDefault() {}});
                assert.equal(document.activeElement, document.body);
                bar.focus();
                top = 600;
                update();
                assert.equal(document.activeElement, link);
            }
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
            assert.equal(document.activeElement, document.body);
            assert.equal(attributes.toTop__show, false);
            assert.equal(attributes['aria-hidden'], 'true');
            assert.equal(attributes.tabindex, '-1');
        }
        bind('a[data-name="toTop"][href="#top"]');
        media.matches = true;
        bind('a.toTop[href="#top"]');
        bind('a[data-name="toTop"][href="#top"]', true);
        assert.deepEqual(calls, [
            {top: 0, behavior: 'instant'},
            {top: 0, behavior: 'smooth'},
            {top: 0, behavior: 'instant'},
            {top: 0, behavior: 'instant'},
            {top: 0, behavior: 'instant'}
        ]);
        """
        subprocess.run(["node", "-"], input=harness + motion + checks.replace("HANDLER", handler),
                       text=True, check=True)


if __name__ == "__main__":
    unittest.main()
