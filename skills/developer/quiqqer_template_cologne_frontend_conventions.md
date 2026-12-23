---
name: quiqqer_template_cologne_frontend_conventions
description: Use when developing QUIQQER Template Cologne or a child template, including storefront layouts, inherited assets, product cards, basket navigation and checkout.
category: developer
---

# Develop a Cologne storefront

Read `quiqqer_developer_workflow` first. For markup use `quiqqer_frontend_accessibility`.
For styling use `quiqqer_frontend_css_variables` and `quiqqer_template_cologne_css_classes`.
Use the JavaScript and secure coding skills when those concerns apply.

## Check the active template chain

1. Confirm the project, language, site type, layout and active child template.
   Trace the effective files before changing the parent. Compare each child override with
   its original parent and the proposed parent. Preserve customer edits.
2. Follow `template/head/styles.html` and the URLs resolved by `$Template->getTemplateUrl()`.
   Check the CSS actually loaded by the browser. A child may replace a complete file.
3. For product gallery cards inspect `bin/css/variables.css` and `bin/css/products.css`.
   Override the public hooks `--qui-cologne-card-bg`, `--qui-cologne-card-text`,
   `--qui-cologne-card-border`, `--qui-cologne-card-action` and
   `--qui-cologne-card-action-text` where available. Keep the resolved
   `--_qui-cologne-*` values internal. Check focus and contrast in each active palette.

## Check the rendered result

- Review `template/page.html` together with the active layout. Keep one visible main
  landmark. A child with an older page wrapper can introduce a second one.
- Check inherited brick assignments before changing any area. Preserve area identifiers
  and event order. Compare storefront overrides with the installed Products and Order
  controls before modifying markup consumed by their scripts.
- Review `template/menu/menuSuffix.html` and `bin/javascript/init.js` together. An old
  container and an old initializer can recreate the basket button during checkout.
  Exercise the category menu with a warm cache too.
- Verify a category, a simple product and a variant with keyboard and touch. Check
  quantity, displayed price, currency and basket total across breakpoints. Test the
  configured cart and order routes, including Simple Checkout when installed. Stop before
  submitting an order. Record untested routes and package versions.
