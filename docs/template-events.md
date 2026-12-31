# Cologne template events

Use these hooks to add markup without copying the parent layout. Each hook passes
the current template as `Template`. The table follows the rendering order of
[index.html](../index.html) and its [page partial](../template/page.html).
A child that replaces either file must retain the hooks it relies on.

| Event | Position |
| --- | --- |
| `quiqqer::template::header::begin` | Shared hook at the start of the head |
| `quiqqer::template-cologne::header::begin` | Before Cologne head content |
| `quiqqer::template-cologne::header::afterCSSStyles` | After the stylesheet partial, before settings CSS |
| `quiqqer::template-cologne::header::afterSettingsCSS` | After settings CSS |
| `quiqqer::template-cologne::header::end` | End of the Cologne head |
| `quiqqer::template::header::end` | Shared hook before the head closes |
| `quiqqer::template::body::begin` | Shared hook after the body opens |
| `quiqqer::template-cologne::body::begin` | Before the optional slide-out wrapper |
| `quiqqer::template-cologne::body::afterTopBar` | After the optional top bar |
| `quiqqer::template-cologne::body::afterMainMenu` | After the optional navigation, before the category menu |
| `quiqqer::template-cologne::body::beforePage` | After the optional category menu, before the page partial |
| `quiqqer::template-cologne::body::afterHeader` | After the optional header image |
| `quiqqer::template-cologne::body::afterBreadcrumb` | Before the headerSuffix bricks |
| `quiqqer::template-cologne::body::beforeMain` | After headerSuffix, before the layout wrapper |
| `quiqqer::template-cologne::body::afterMain` | After the layout wrapper, before footerPrefix |
| `quiqqer::template-cologne::body::beforeFooter` | After footerPrefix, before the footer partial |
| `quiqqer::template-cologne::body::afterFooter` | After the footer partial |
| `quiqqer::template-cologne::body::afterPage` | After the page partial |
| `quiqqer::template-cologne::body::end` | After the optional slide-out wrapper closes |
| `quiqqer::template::body::end` | Shared hook before the body closes |

Hooks after optional sections still fire when the section is hidden.
Both sidebar layouts put their main landmark inside the layout. The other
layouts use the outer main wrapper. In both cases beforeMain and afterMain
are outside the landmark. Do not add a second main element.

## Register a listener

In the extending package's events.xml, register the listener once. The XML
event name uses the on prefix and an uppercase Q, as in Cologne's
[product listener](../events.xml).

```xml
<events>
    <event on="onQuiqqer::template-cologne::body::beforeMain"
           fire="\Example\Shop\EventHandler::beforeMain"/>
</events>
```

Add this method to the registered class. Keep output self-contained and
escape dynamic values before appending them.

```php
public static function beforeMain(\QUI\Smarty\Collector $Collector): void
{
    $Collector->append('<!-- shop:before-main -->');
}
```

After updating the package and clearing the page cache, check the page
source for one marker before the layout wrapper. Test both a sidebar page
and a page without a sidebar. Remove the diagnostic marker after testing.
