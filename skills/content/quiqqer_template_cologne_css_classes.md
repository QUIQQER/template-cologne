---
name: quiqqer_template_cologne_css_classes
description: Use when writing page or brick content for QUIQQER Template Cologne or a child template and choosing supported text and link styles.
category: content
---

# Style editorial content in Cologne

Check the active child template and its loaded styles first. Use semantic HTML and the
editor's own controls where possible. These examples apply to the Cologne parent.

| Purpose | Existing classes | Source |
| --- | --- | --- |
| Main navigation link within an offer | `.btn` with `.btn-primary` | `bin/css/buttons.css` |
| Secondary link | `.btn` with `.btn-secondary` | `bin/css/buttons.css` |
| Outline variant | Add `.btn-outline` to a supported button variant | `bin/css/buttons.css` |
| Optional link size | `.btn-small` or `.btn-large` | `bin/css/buttons.css` |
| Supporting text | `.text-small` | `bin/css/style.css` |

## Responsive columns

Use direct children for the individual items. The available width of the container
determines the number of columns. Both grids stack below 42rem. From 42rem
`.qui-columns-2` shows two columns. `.qui-grid-3` shows two columns from 42rem
and three from 64rem. For flexible items use `.flexbox-grid`, which wraps when
the items no longer fit at their preferred width of 10ch plus the gaps.
All three classes are defined in `bin/css/style.css`.

```html
<div class="qui-columns-2">
    <p>Abholung im Geschäft</p>
    <p>Lieferung nach Hause</p>
</div>
<div class="qui-grid-3">
    <p>Montag bis Freitag</p>
    <p>Samstag</p>
    <p>Sonntag</p>
</div>
<div class="flexbox-grid">
    <p>Baumwolle</p>
    <p>Leinen</p>
    <p>Wolle</p>
</div>
```

## Links

For a link to a section on the same page, give the target a unique ID. Use a translated
label that explains where the link leads. For example, on a German page

```html
<a class="btn btn-primary" href="#auswahl">Zur Produktauswahl</a>
<h2 id="auswahl">Produktauswahl</h2>
```

Check that the heading fits the surrounding hierarchy and remains visible below the
header. Preview keyboard focus, touch targets, wrapping and contrast in the child theme.
Keep prices, availability and checkout actions in the shop controls. Styling an anchor
does not add basket behavior. Leave control selectors and data attributes to the template.
