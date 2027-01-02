"""Compare child package files against two parent snapshots."""

import argparse
from collections import Counter
from contextlib import ExitStack, contextmanager
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import stat
import sys


EXCLUDED = {
    "vendor", "node_modules", "bower_components", "cache", "var", "logs", "tmp",
    "demo", "build", "dist", "generated", "bundles", "coverage", "public",
}
SOURCE_TYPES = {".php", ".html", ".tpl", ".css", ".js", ".xml", ".scss", ".less"}
DIRECTORY_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
PARENT = "quiqqer/template-cologne"
MANIFEST = "composer.json"
TOP_BAR = "template/topBar.html"
PRODUCT_DIRECTORY = "quiqqer/products/src/QUI/ERP/Products/Controls/Products"
PRODUCT_VIEWS = {f"{PRODUCT_DIRECTORY}/Product.html", f"{PRODUCT_DIRECTORY}/ProductVariant.html"}
PRODUCT_TABS = r"QUI\TemplateCologne\Controls\ProductTabs"
TAB_ARGUMENTS = ("Product", "details", "Files", "detailFields")
FIELD_LISTS = {"productAttributeGroups", "productAttributeList", "userInputFields"}
FIELD_LOOP = re.compile(r"\{foreach\s+\$(\w+)\s+as\s+\$(\w+)\b")
FIELD_VIEW = re.compile(r"\{\s*\$(\w+)->getView\(\)->create\(\)\s*\}")

SMARTY = re.compile(
    r"""\{\*.*?\*\}|\{literal\}.*?\{/literal\}|"""
    r"""\{(?:[^{}"']|"[^"]*"|'[^']*')*\}""",
    re.DOTALL,
)
EVENT = re.compile(
    r"""^\{template_event(?=\s)(?:[^"']|"[^"]*"|'[^']*')*?"""
    r"""\s+name\s*=\s*(["'])([\w:.-]+)\1"""
)
QUOTED_TEXT = re.compile(r"'[^']*'")
USER_ACCESS = re.compile(r"\$User\s*->\s*getId\s*\(")
USER_GUARD = re.compile(
    r"(?:isset\s*\(\s*\$User\s*\)|\$User|\$User\s*!={1,2}\s*null)"
    r"\s*(?:&&|and\b|$)"
)


def template_tags(data):
    source = data.decode("utf-8-sig", errors="surrogateescape")
    for match in SMARTY.finditer(source):
        tag = match.group()
        if not tag.startswith(("{*", "{literal}")):
            yield source.count("\n", 0, match.start()) + 1, tag


class ProductMarkup(HTMLParser):
    def __init__(self):
        super().__init__()
        self.markers = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        line = self.getpos()[0]
        if attributes.get("data-name") == "product":
            self.markers.append(('data-name="product"', line))
        classes = (attributes.get("class") or "").split()
        if "product-data-fieldlist" in classes:
            self.markers.append(("product-data-fieldlist", line))


def product_hooks(data):
    markup = ProductMarkup()
    source = data.decode("utf-8-sig", errors="surrogateescape")
    markup.feed(SMARTY.sub(lambda match: "\n" * match.group().count("\n"), source))
    yield from markup.markers

    loops = []
    for line, tag in template_tags(data):
        if re.match(r"\{control\s", tag):
            attributes = dict(re.findall(
                r"""\s(\w+)\s*=\s*("[^"]*"|'[^']*'|[^\s}]+)""", tag
            ))
            if attributes.get("control", "").strip("\"'") == PRODUCT_TABS:
                yield PRODUCT_TABS, line
                for key in TAB_ARGUMENTS:
                    if attributes.get(key) == "$" + key:
                        yield f"{PRODUCT_TABS} {key}=${key}", line
        if re.match(r"\{foreach\s", tag):
            loop = FIELD_LOOP.match(tag)
            loops.append(loop)
            if loop and loop[1] in FIELD_LISTS:
                yield "$" + loop[1], line
        elif tag == "{/foreach}" and loops:
            loops.pop()
        view = FIELD_VIEW.fullmatch(tag)
        if view:
            # The innermost loop binding this variable owns the view.
            for loop in reversed(loops):
                if loop and loop[2] == view[1]:
                    if loop[1] in FIELD_LISTS:
                        yield f"${loop[1]} field view", line
                    break
        if re.fullmatch(r"\{\s*\$buttonsHtml\s*\}", tag):
            yield "$buttonsHtml", line
        if re.fullmatch(r"\{\s*\$Gallery->create\(\)\s*\}", tag):
            yield "$Gallery->create()", line


def hooks(path, data):
    if path in PRODUCT_VIEWS:
        yield from product_hooks(data)
    for line, tag in template_tags(data):
        event = EVENT.match(tag)
        if event:
            yield event.group(2), line


def user_access_hints(data):
    guards = []
    for line, tag in template_tags(data):
        tag = QUOTED_TEXT.sub(lambda match: re.sub(r"[^\n]", " ", match.group()), tag)
        branch = re.match(r"\{(if|elseif|else|/if)\b", tag)
        if branch:
            if branch.group(1) != "if" and guards:
                guards.pop()
            if branch.group(1) == "/if":
                continue
            condition = tag[branch.end():-1].strip()
            guarded = USER_GUARD.match(condition) and not re.search(
                r"\|\||\bor\b", condition
            )
            guards.append(bool(guarded))

        if any(guards):
            continue
        for access in USER_ACCESS.finditer(tag):
            yield {
                "issue": "unguarded_user_get_id",
                "child_line": line + tag.count("\n", 0, access.start()),
            }


CSS_TEXT = re.compile(r"""/\*.*?\*/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'""", re.DOTALL)
TAB_ELEMENT = re.compile(
    r"(?<![\w.#-])(?ai:li|button)(?=\.product-data-more-tabs-tab(?![\w-]))"
)


def mask_css_text(match):
    value = match.group()
    if value.startswith("/*"):
        return " " + "\n" * value.count("\n")
    # Keep quoted values distinct without exposing commas or braces to the rule scan.
    return '"' + value.encode("utf-8", "surrogateescape").hex() + '"' + "\n" * value.count("\n")


def tab_selector_hints(data):
    source = data.decode("utf-8-sig", errors="surrogateescape")
    source = CSS_TEXT.sub(mask_css_text, source)
    source = TAB_ELEMENT.sub(lambda match: match.group().lower(), source)
    for rule in re.finditer(r"(?:^|[{};])([^{};]+)(?=\{)", source):
        selectors = {item.strip() for item in rule[1].split(",")}
        for item in re.finditer(r"[^,]+", rule[1]):
            selector = item.group()
            if TAB_ELEMENT.sub("button", selector).strip() in selectors:
                continue
            for match in TAB_ELEMENT.finditer(selector):
                if match.group() != "li":
                    continue
                position = rule.start(1) + item.start() + match.start()
                yield {
                    "issue": "legacy_tab_selector",
                    "child_line": source.count("\n", 0, position) + 1,
                }


def review_hints(path, target, override):
    if Path(path).suffix.lower() == ".css":
        yield from tab_selector_hints(override)
        return
    if path == TOP_BAR:
        yield from user_access_hints(override)
    if target is None:
        return

    if path in PRODUCT_VIEWS and target == override:
        return
    remaining = Counter(name for name, _ in hooks(path, override))
    missing_tabs = False
    for name, line in hooks(path, target):
        if name == PRODUCT_TABS:
            missing_tabs = not remaining[name]
        if missing_tabs and name.startswith(PRODUCT_TABS + " "):
            continue
        if remaining[name]:
            remaining[name] -= 1
        else:
            yield {"issue": "missing_hook", "name": name, "parent_line": line}


@contextmanager
def directory(name, parent=None):
    fd = os.open(name, DIRECTORY_FLAGS, dir_fd=parent)
    try:
        yield fd
    finally:
        os.close(fd)


def read_source(parent, name, expected):
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(name, flags, dir_fd=parent), "rb") as stream:
        opened = os.fstat(stream.fileno())
        if not os.path.samestat(expected, opened) or opened.st_nlink != 1:
            raise ValueError("Source changed during scan")
        return stream.read()


def excluded_entry(name):
    lower = name.lower()
    return name.startswith(".") or lower in EXCLUDED or lower == "tests"


def selected_source(path):
    lower = path.name.lower()
    if lower in {"bundle.js", "bundle.css"} or lower.endswith(
        (".min.js", ".min.css", ".bundle.js", ".bundle.css")
    ):
        return False
    return path.suffix.lower() in SOURCE_TYPES or path == Path(MANIFEST)


def scan(parent, prefix, files, transform):
    with os.scandir(parent) as entries:
        for entry in entries:
            name = entry.name
            if excluded_entry(name):
                continue

            path = prefix / name
            info = entry.stat(follow_symlinks=False)
            if stat.S_ISDIR(info.st_mode):
                with directory(name, parent) as child:
                    scan(child, path, files, transform)
            elif not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                raise ValueError(f"Link or special file: {path}")
            elif selected_source(path):
                files[path.as_posix()] = transform(read_source(parent, name, info))


def read_snapshot(root, transform=bytes):
    files = {}
    with ExitStack() as stack:
        parent = stack.enter_context(directory(root.anchor))
        for part in root.parts[1:]:
            parent = stack.enter_context(directory(part, parent))
        scan(parent, Path(), files, transform)
    return files


def unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return result


def reject_nonfinite_number(_token):
    raise ValueError("Invalid JSON number")


def read_manifest(data):
    try:
        manifest = json.loads(
            data.decode("utf-8-sig"),
            object_pairs_hook=unique_keys,
            parse_constant=reject_nonfinite_number,
        )
    except (ValueError, RecursionError):
        return None
    return manifest if isinstance(manifest, dict) else None


def check_parent(child, old, new):
    manifest = read_manifest(child)
    if manifest is None:
        return "invalid_child_manifest"
    requirements = manifest.get("require", {})
    if not isinstance(requirements, dict):
        return "invalid_child_manifest"
    if PARENT not in requirements:
        return "missing_parent_requirement"

    for snapshot in (old, new):
        if snapshot is None:
            continue
        parent = read_manifest(snapshot)
        if parent is None or parent.get("name") != PARENT:
            return "unverified_parent_package"

    constraint = requirements[PARENT]
    if not isinstance(constraint, str) or not constraint.strip():
        return "invalid_parent_constraint"
    constraint = constraint.strip()
    if re.fullmatch(r"\^2(?:\.[0-9]+){0,2}", constraint):
        return "excludes_3x"
    if constraint in ("^3", "^3.0", "^3.0.0"):
        return "allows_3x"
    return "manual_review"


def compare(original, target, child, unknown_base):
    if unknown_base:
        return "manual_review", "unknown_base"
    if original is None and target is None:
        return "check_loading", "child_only"
    if original is None:
        return "manual_review", "new_parent_path"
    if target is None:
        return "manual_review", "removed_parent_path"
    if original == child:
        return "try_inheritance", "matches_original"
    if original == target:
        return "keep_customization", "only_child_changed"
    return "manual_review", "both_changed"


def snapshot_path(value):
    if not value:
        raise argparse.ArgumentTypeError("Expected a non-empty snapshot path")
    path = Path(value)
    if not path.parts or path == Path(path.anchor):
        raise argparse.ArgumentTypeError("Invalid snapshot path")

    # Linux treats // and / as the same root, unlike pathlib.
    root = Path("/")
    for part in path.absolute().parts[1:]:
        root /= part
        if part.startswith(".") or part.lower() in EXCLUDED:
            if root not in (Path("/tmp"), Path("/var"), Path("/var/tmp")):
                raise argparse.ArgumentTypeError("Invalid snapshot path")
    if root.name.lower() in EXCLUDED or root.name.lower() == "tests":
        raise argparse.ArgumentTypeError("Invalid snapshot path")
    return root


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    base = parser.add_mutually_exclusive_group(required=True)
    base.add_argument("--old", type=snapshot_path)
    base.add_argument("--unknown-base", action="store_true")
    parser.add_argument("--new", required=True, type=snapshot_path)
    parser.add_argument("--child", required=True, type=snapshot_path)
    args = parser.parse_args()

    try:
        roots = [args.new, args.child]
        if args.old:
            roots.append(args.old)
        for root in roots:
            if roots.count(root) > 1 or any(other in root.parents for other in roots):
                raise ValueError("Expected separate snapshot directories")

        old = read_snapshot(args.old) if args.old else {}
        new = read_snapshot(args.new)
        child = read_snapshot(args.child)
        rows = []
        for name in sorted(child):
            original = old.get(name)
            target = new.get(name)
            override = child.get(name)
            action, reason = compare(original, target, override, args.unknown_base)
            row = {
                "path": name,
                "action": action,
                "reason": reason,
                "matches_target": override == target,
            }
            if Path(name).suffix.lower() in {".html", ".tpl", ".css"}:
                hints = list(review_hints(name, target, override))
                if hints:
                    row["hints"] = hints
            if name == MANIFEST:
                row["action"] = "manual_review"
                row["parent_check"] = check_parent(override, original, target)
            rows.append(json.dumps(row))
    except (OSError, ValueError, RecursionError) as error:
        parser.error(str(error))

    if MANIFEST not in child:
        print("Missing child composer.json: review parent requirement manually", file=sys.stderr)
    for row in rows:
        print(row)


if __name__ == "__main__":
    main()
