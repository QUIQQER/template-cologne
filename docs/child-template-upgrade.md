# Upgrading a Cologne 2 child template to Cologne 3

Use a private copy of the shop and a separate branch of the child package. This guide covers the changes visible in the Cologne 3 development branch. Verify the exact parent revision before applying them.

## 1. Identify the overrides

Record the child commit, installed parent version and lockfile, enabled packages, language configuration and active layout. Save screenshots of the home page, a category, a product with variants, the basket and both checkout modes. Keep a restorable copy of the database, project settings, media, brick placements and template overrides.

Compare each override with both its original parent file and the target parent file. A version constraint such as `^2` identifies a range, not the revision from which a file was copied.

| Comparison | Action in the test branch |
| --- | --- |
| The override matches the original parent exactly | Try inheriting the new parent file and test the rendered result. |
| Only the child changed | Keep the customization and check its dependencies and event arguments. |
| Both changed, or the original is unknown | Review the differences manually. Port the child-specific behavior onto the new control or template. |
| Only the child contains the file | Check how it is loaded, including any event listeners and package-relative URLs. |

Keep `quiqqer/template-cologne` as the template parent. A child requiring `^2` cannot resolve a 3.x release. Test a compatible constraint in the isolated Composer project. For an unreleased parent, use the exact development revision in that project. Do not tag or publish a child based only on the version change.

## 2. Review common breakpoints

Run the [synthetic inheritance tests](../tests/migration/test_child_inheritance.py) from the root of the parent source checkout. Release archives may omit the `tests/` directory.

```sh
python3 -B tests/migration/test_child_inheritance.py
php -n tests/standalone/product-tab-content.php
node tests/javascript/product-tabs.test.cjs
```

The Python tests model file selection with small in-memory overrides and inspect the parent source. The PHP test supplies resolved product values to ProductTabs. The JavaScript tests simulate tab interactions. Check the actual URLs, rendered markup and event handlers in the isolated shop.

### Stylesheets and menu

Follow [styles.html](../template/head/styles.html) from the page entry point. Check the order of the stylesheet links and the URL returned by `$Template->getTemplateUrl()` for each file. With a child `buttons.css`, only that file should come from the child. Remove the override in the test branch, rebuild the bundles and verify the parent URL returns.

Follow [mainMenu.html](../template/mainMenu.html) through the prefix, menu control and suffix. Check each partial independently for a child override. Preserve the category toggle and basket arguments. Test the mobile opener with categories enabled and disabled, then check the basket button in checkout.

### Header and account control

Compare [topBar.html](../template/topBar.html). A copied header that calls `$User->getId()` directly can fail on anonymous requests if the object is absent. Use the same user control as the parent.

```smarty
{control control="QUI\FrontendUsers\Controls\UserIcon" Project=$Project}
```

Preserve intentional choices about language and currency. Respect `hideProductSearch` and the search container's `data-name`. Test signed-out and signed-in sessions, including an empty basket and a populated one.

### Product details and variants

Compare [Product.html](../quiqqer/products/src/QUI/ERP/Products/Controls/Products/Product.html) and [ProductVariant.html](../quiqqer/products/src/QUI/ERP/Products/Controls/Products/ProductVariant.html). Both use the shared [ProductTabs control](../src/QUI/TemplateCologne/Controls/ProductTabs.php). Use the parent's invocation and keep the surrounding product events.

Check each effective template independently. A child can replace the product while inheriting the variant. If the child only adds a notice, move it into the current parent structure and keep these hooks.

- Keep `data-name="product"` on the outer article in both templates. Check that the product control finds the current article after switching variants.
- In Product.html, keep the conditional `$userInputFields` loop in `product-data-fieldlist`, including the multiple-field class condition and `{$Field->getView()->create()}` for each field. Test zero, one and several inputs. Check that each input appears once and retains its value when added to the basket.
- In ProductVariant.html, preserve the separate `$productAttributeGroups` and `$productAttributeList` loops. Test each alone and together. Use the variant's own field lists.
- In both files, keep `buttons::begin` and `buttons::end` around `$buttonsHtml`. Place `{template_event name="quiqqer::products::product::buttons::after" Product=$Product}` outside the button container and before ProductTabs. Keep `middle` after ProductTabs and `middle-2` after the product field sliders. Check each event once per render with the current product, including when there are no tabs or sliders.

Before replacing a copied tab block, list all child field IDs, translated notices, files and conditional content inside it. Verify the placement of each notice with the field enabled, disabled and absent. Check a product with an empty description, a value of zero, several populated fields, and a variant with inherited content. Verify that changing variants does not leave duplicate IDs, stale panels or extra keyboard handlers.

### Theme and focus

For a synthetic test, override only `bin/css/cologne.blue.css` in the child. Match the parent selector `.product-data-more button.product-data-more-tabs-tab.active` and set its color to navy. Verify that the parent `products.css` loads before the child palette and that the active button's computed color is `rgb(0, 0, 128)` with both cold and warm caches. Remove the override, rebuild the bundles and verify the original color returns.

Selectors limited to `li.product-data-more-tabs-tab` miss the new button elements. Extend child rules to `button.product-data-more-tabs-tab` and its `.active` state. Preserve legacy selectors where both versions are supported.

For a dark palette, replace the navy test rule with theme values on the root. Set `--theme--qui-colors-surface` to `#202938`, `--theme--qui-colors-text` to `#fff` and `--theme--qui-border-color` to `#94a3b8`. Check the computed values on both product types. The tabs, active lower edge, arrow buttons and panel container should share the surface. Keep the page background white and narrow the viewport until the arrows appear. Verify that both icons and their focus outlines remain visible. Check the inactive and active labels, keyboard focus, arrows, description, details and files. If a child stylesheet replaces products.css, port the parent rules for these surfaces and borders. Check later palette rules for fixed colors.

Repeat with the light palette and with the child's actual theme switch. Verify text contrast against the actual background, including translucent layers and textures. A missing texture can change the result.

### Scripts and layout

- Compare [footer scripts](../template/footer/scripts.html). Keep the conditional `contentTablesScrollable` loader and load the parent initializer once. Verify the child's own scripts and payment images still resolve.
- Review [the page wrapper](../template/page.html) together with the [left](../layout/leftSidebar.html) and [right](../layout/rightSidebar.html) sidebar layouts. The rendered page should have one main landmark and one focusable `#cologne-main` target.
- Place distinct synthetic bricks in each sidebar. Switch layouts with a warm cache and check that only the selected area's bricks appear, once each. Test a child [brick wrapper](../template/brick.html) and remove it to verify fallback. Toggle titles and spacing, including a Children Listing with its own title.
- Check the child event handlers against [the parent event locations](../index.html). A test that overlays only HTML and CSS cannot verify PHP listeners, custom menus or layout wrappers.

## 3. Verify and roll back

1. Rebuild the generated JavaScript and CSS bundles and clear the template and project caches in the test system. Test the first request in a fresh browser session as well as a reload. Check the console for missing modules.
2. At 390 and 1440 pixels, inspect product and category pages for horizontal overflow, broken images and failed requests. Test keyboard navigation, the filter reset, tabs and a wide content table.
3. Add a product to the basket. Check item, price and quantity on the first guest checkout request and after reload. Repeat with the classic and one-page site settings. Stop before submitting an order. Record any package patches required by the test environment.
4. Install the actual child on the isolated system and repeat the checks with its event handlers, assets, translations and synthetic data. Switch from a variant with a local PDF and a custom field to one without the PDF and with a different field set to zero, then back. Check the inherited description, current panels, navigation arrows and exactly one `middle-2` event per render. Record failures separately from checks that could not be run.
5. Restore the original child and parent revisions, lockfile, settings and any changed data. Rebuild the bundles and repeat the baseline checks. Keep the migration branch and test evidence until the deployment decision.
