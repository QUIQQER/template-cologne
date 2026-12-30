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

### Header and account control

Compare [topBar.html](../template/topBar.html). A copied header that calls `$User->getId()` directly can fail on anonymous requests if the object is absent. Use the same user control as the parent.

```smarty
{control control="QUI\FrontendUsers\Controls\UserIcon" Project=$Project}
```

Preserve intentional choices about language and currency. Respect `hideProductSearch` and the search container's `data-name`. Test signed-out and signed-in sessions, including an empty basket and a populated one.

### Product details and variants

Compare [Product.html](../quiqqer/products/src/QUI/ERP/Products/Controls/Products/Product.html) and [ProductVariant.html](../quiqqer/products/src/QUI/ERP/Products/Controls/Products/ProductVariant.html). Both use the shared [ProductTabs control](../src/QUI/TemplateCologne/Controls/ProductTabs.php). Use the parent's invocation and keep the surrounding product events.

Before replacing a copied tab block, list all child field IDs, translated notices, files and conditional content inside it. Verify the placement of each notice with the field enabled, disabled and absent. Check a product with an empty description, a value of zero, several populated fields, and a variant with inherited content. Verify that changing variants does not leave duplicate IDs, stale panels or extra keyboard handlers.

### Theme and focus

Selectors limited to `li.product-data-more-tabs-tab` miss the new button elements. Extend child rules to the button selector and check the active, inactive and focused states. Preserve legacy selectors where both versions are supported. Verify text contrast against the actual background, including translucent layers and textures. A missing texture can change the result.

### Scripts and layout

- Compare [footer scripts](../template/footer/scripts.html). Keep the conditional `contentTablesScrollable` loader and load the parent initializer once. Verify the child's own scripts and payment images still resolve.
- Review [the page wrapper](../template/page.html) together with the [left](../layout/leftSidebar.html) and [right](../layout/rightSidebar.html) sidebar layouts. The rendered page should have one main landmark and one focusable `#cologne-main` target.
- Check the child event handlers against [the parent event locations](../index.html). A test that overlays only HTML and CSS cannot verify PHP listeners, custom menus or layout wrappers.

## 3. Verify and roll back

1. Rebuild the generated JavaScript and CSS bundles and clear the template and project caches in the test system. Test the first request in a fresh browser session as well as a reload. Check the console for missing modules.
2. At 390 and 1440 pixels, inspect product and category pages for horizontal overflow, broken images and failed requests. Test keyboard navigation, the filter reset, tabs and a wide content table.
3. Add a product to the basket. Check item, price and quantity on the first guest checkout request and after reload. Repeat with the classic and one-page site settings. Stop before submitting an order. Record any package patches required by the test environment.
4. Install the actual child on the isolated system and repeat the checks with its event handlers, assets, translations and representative data. Record failures separately from checks that could not be run.
5. Restore the original child and parent revisions, lockfile, settings and any changed data. Rebuild the bundles and repeat the baseline checks. Keep the migration branch and test evidence until the deployment decision.
