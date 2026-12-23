---
name: quiqqer_template_cologne_landingpage_01
description: Use for a Cologne product collection campaign that guides a visitor from a concise introduction to a verified category or product selection.
category: content
---

# Cologne landing page 01 · Product collection

Start with `quiqqer_template_cologne_create_landingpage`. Use this recipe for an editorial
campaign page. Choose a real, reachable destination in the current language and check
the effective child layout.

## Section order

1. **Introduction.** In `layout/noSidebar`, check the title already rendered by Cologne.
   Start the body with a short reason to explore this range and one primary link.
   Use an approved image with appropriate alternative text. Inspect `contentPrefix`
   before inserting anything there, as its bricks can appear before the page title.
2. **Selection.** Use a configured product listing brick if available. Otherwise link
   to the existing category. Keep variant choice, current price, availability and
   basket actions in the responsible shop controls.
3. **Buying guidance.** Explain one meaningful difference between the options using
   approved facts. Use a descriptive heading. Include an existing service or contact
   link only when it helps the decision.
4. **Next step.** End with a clear link to the selection. Check `contentSuffix` for
   existing follow-up content before adding another brick.

On an existing product category, inspect `productCategoryPrefix` and
`productCategorySuffix` in the active Products listing override. Preserve its filters
and pagination. Do not duplicate the listing. Verify that shared or inherited bricks
remain unchanged on sibling pages.

Preview first with a long title and a narrow screen. Then check keyboard order, image
cropping, active links and the destination's variant selector. If the selection is
empty, remove stale promises and identify a valid alternative before publication.
