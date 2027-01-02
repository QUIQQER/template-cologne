# Compare Cologne child overrides locally

Use Python 3.8 or later on Linux with separate, stable, sanitized package copies. Follow the
[upgrade guide](child-template-upgrade.md) to identify the exact parent revisions.
Run from the Cologne package directory, substituting your local paths.

```sh
python3 migration/compare_overrides.py --old /snapshots/parent-2 --new /snapshots/parent-3 --child /snapshots/child
```

If the original revision is unknown, replace `--old /snapshots/parent-2` with
`--unknown-base`. This flags every selected child file for manual review.

The CLI compares bytes and writes one JSON record per selected child path to
standard output, sorted by package-relative path. It reads the selected files
into memory. It writes no files and prints no file contents.

| Action | Review in the test branch |
| --- | --- |
| `try_inheritance` | The child matches the original. Test inheritance from the target. |
| `keep_customization` | Only the child changed. Check dependencies and event arguments. |
| `check_loading` | Only the child has this path. Check how it is loaded. |
| `manual_review` | Review changes on both sides, added or removed parent paths, or an unknown original. |

`reason` identifies the comparison case. `matches_target` indicates byte equality
with the target. Both sides can change to identical bytes and still require review.

## Template and CSS hints

The optional `hints` array is available even with `--unknown-base`.
Hints leave the comparison action and reason unchanged.

- `unguarded_user_get_id` points to the one-based `child_line` of a direct `$User->getId()` call in `template/topBar.html`. Check anonymous access and compare the parent's `QUI\FrontendUsers\Controls\UserIcon`.
- `missing_hook` gives the event `name` and the one-based `parent_line` of a missing `template_event` in an overridden HTML or TPL file. Compare the placement and arguments manually. For example, check `afterTopBar` in `index.html`.
- `legacy_tab_selector` gives the one-based `child_line` of a CSS selector such as `li.product-data-more-tabs-tab.active` without the corresponding button selector in the same rule. Check active, inactive and focused tabs. The scan compares selectors in comma-separated lists literally, ignoring case for the HTML tab element names. Class names and quoted attribute values must match. Review separate rules, complex selectors, SCSS and LESS manually.

The scan counts literal event names per path and ignores Smarty comments and literal blocks. It recognizes simple positive guards such as `{if isset($User)}` and `{if $User && $User->getId()}`. Dynamic names, complex conditions, moved events and included templates require manual review.

For `Product.html` and `ProductVariant.html` under
`quiqqer/products/src/QUI/ERP/Products/Controls/Products/`, the CLI also
reports missing target hooks using the same `missing_hook` format.
Byte-identical views produce no hints. Check the following at each reported
parent line.

- Compare the `QUI\TemplateCologne\Controls\ProductTabs` call and its
  `Product`, `details`, `Files` and `detailFields` bindings. A missing call
  produces one hint. For a retained call, the hint names each missing binding.
- Check the `data-name="product"` container used by the tabs and the
  `product-data-fieldlist` classes used for required field validation.
- Check the field loops and their `getView()->create()` output. The parent
  uses `$productAttributeList` in both views, `$userInputFields` in the
  product view and `$productAttributeGroups` in the variant view.
  Compare `$buttonsHtml` and the variant gallery's `$Gallery->create()` too.

The CLI counts literal occurrences across the file. Check custom bindings,
alternate loop syntax, nesting and the placement of field views manually.
Verify variant switching and tab behavior in the rendered shop.

## Composer parent check

The dry run marks the child's root `composer.json` for `manual_review` even
when the bytes match. The row retains the comparison reason and adds
`parent_check` for `require["quiqqer/template-cologne"]`.

| Result | Meaning |
| --- | --- |
| `excludes_3x` | A simple Cologne 2 caret constraint such as `^2` or `^2.24` excludes 3.x releases. |
| `allows_3x` | `^3`, `^3.0` or `^3.0.0` allows stable 3.x releases below 4.0. |
| `manual_review` | Check other constraints, including narrower ranges, alternatives and development branches. |
| `missing_parent_requirement` | The runtime requirements lack the Cologne parent. |
| `invalid_child_manifest` | Invalid JSON, duplicate keys or an unexpected manifest or requirements structure. |
| `invalid_parent_constraint` | The constraint is empty or has the wrong type. |
| `unverified_parent_package` | A supplied parent manifest is invalid or lacks the expected package name. |

If the child manifest is missing, the CLI prints a manual review warning to
standard error. Parent snapshots may omit their manifests. Confirm the exact
revisions separately. The check covers the declared range only. Verify dependency
resolution and any unreleased revision in the isolated Composer project.

## File selection

The scan includes PHP, HTML, TPL, CSS, JS, XML, SCSS and LESS files and the
package-root `composer.json`. It skips hidden entries and the following names
at any depth, ignoring case.

`vendor`, `node_modules`, `bower_components`, `cache`, `var`, `logs`, `tmp`,
`tests`, `demo`, `build`, `dist`, `generated`, `bundles`, `coverage`, `public`.

The scan also skips `bundle.js`, `bundle.css` and files ending in
`.min.js`, `.min.css`, `.bundle.js` or `.bundle.css`.
Review other assets and project-specific build outputs separately. Selection
uses names and extensions, so a generated file named `init.js` can still appear.

Use absolute paths or paths relative to the working directory without `..`.
The same exclusions apply to root paths, including the working directory for
relative paths. The system directories `/var`, `/tmp` and `/var/tmp` and
directories named `tests` may be ancestors of a snapshot.
For sibling packages, run from their common directory and use the path to the
CLI there. The CLI rejects overlapping roots, symlinks in root components,
and links or special files encountered during scanning. Errors exit with status
2 before any records are printed. Success exits with 0 even when review is needed.

## Verify the child files after rollback

Before migration, record the original child from the Cologne package directory.
Keep the baseline outside the child and use a fresh output file. Continue only
if recording succeeds.

```sh
python3 -B -m migration.verify_rollback record /snapshots/child > /evidence/before.json
```

After the separate restore in step 3 of the upgrade guide, check the restored
copy against that baseline.

```sh
python3 -B -m migration.verify_rollback verify /snapshots/restored < /evidence/before.json > /evidence/after.json
```

Both commands only read the child. The shell saves their output. The baseline
maps sorted package-relative paths to lowercase SHA-256 digests of the exact
file bytes. Identical files produce identical output across directories.

Verification returns 0 for `{"matches": true, "differences": []}` and 1 for
differences. Each difference gives the `path`, `status` (`changed`, `missing`
or `added`) and the `before` and `after` digests. An absent file has a null
digest. Both commands return 2 without a report on input or scan errors.
Recording requires at least one selected file. An empty restored copy reports
all baseline files as missing.

Baseline entries outside the file selection are input errors. Check excluded assets,
permissions, the parent, lockfile, settings and shop data separately. Repeat
the rendered checks in the upgrade guide.

Run the synthetic tests with `python3 -B -m unittest discover -s tests/migration/child_upgrade`.
