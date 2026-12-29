<?php

namespace QUI\TemplateCologne\Controls;

use QUI;
use QUI\ERP\Products\Handler\Fields;
use QUI\ERP\Products\Interfaces\ProductInterface;

class ProductTabs extends QUI\Control
{
    public function getBody(): string
    {
        $Product = $this->getAttribute('Product');

        if (!$Product instanceof ProductInterface) {
            return '';
        }

        $Project = $this->getProject();
        $hideEmpty = $Project->getConfig('templateCologne.settings.hideEmptyFields');
        $details = $this->getAttribute('details');
        $Files = $this->getAttribute('Files');
        $Locale = QUI::getLocale();
        $tabs = [];

        $ContentField = $Product->getField(Fields::FIELD_CONTENT);
        // Use the resolved content, including the variant's fallback to its parent.
        $content = $ContentField ? $Product->getContent() : '';

        if ($ContentField && (!$hideEmpty || !$this->isEmptyTabValue($content, true))) {
            $tabs['Description'] = [
                'title' => $ContentField->getTitle(),
                'editorial' => true
            ];
        }

        if ($details) {
            $tabs['Details'] = [
                'title' => $Locale->get('quiqqer/products', 'control.product.fields.details'),
                'editorial' => false
            ];
        }

        if ($Files) {
            $tabs['Files'] = [
                'title' => $Locale->get('quiqqer/products', 'control.product.fields.files'),
                'editorial' => false
            ];
        }

        foreach ($this->getAttribute('detailFields') as $Field) {
            $id = $Field->getId();

            if (
                $id === Fields::FIELD_EQUIPMENT
                && $Project->getConfig('templateCologne.settings.showEquipment') !== 'asTab'
            ) {
                continue;
            }

            if (
                $id === Fields::FIELD_SIMILAR_PRODUCTS
                && $Project->getConfig('templateCologne.settings.showSimilarProducts') !== 'asTab'
            ) {
                continue;
            }

            $type = $Field->getType();
            $editorial = $type === Fields::TYPE_TEXTAREA || $type === Fields::TYPE_TEXTAREA_MULTI_LANG;
            $value = $Field->getValue();

            // ProductFieldDetails renders only the current language.
            if ($type === Fields::TYPE_TEXTAREA_MULTI_LANG) {
                $value = $value[$Locale->getCurrent()] ?? '';
            }

            if ($hideEmpty && $this->isEmptyTabValue($value, $editorial)) {
                continue;
            }

            $tabs['F' . $id] = [
                'title' => $Field->getTitle(),
                'editorial' => $editorial,
                // Products 2.18 drops a translated zero through empty() in ProductFieldDetails.
                'localizedZero' => $type === Fields::TYPE_TEXTAREA_MULTI_LANG && in_array($value, ['0', 0], true),
                'Field' => $Field
            ];
        }

        if (!$tabs) {
            // Products.resize() may still hold the previous variant's overflow buttons.
            return '<div class="product-data-more-tabsContainer" hidden></div>';
        }

        $label = trim($Product->getTitle());

        if ($label === '') {
            $label = $Locale->get('quiqqer/products', 'control.product.fields.details');
        }

        $Engine = QUI::getTemplateManager()->getEngine();
        $Engine->assign([
            'Product' => $Product,
            'tabListLabel' => $label,
            'content' => $content,
            'details' => $details,
            'Files' => $Files,
            'tabs' => $tabs,
            'prefix' => 'product-' . $Product->getId() . '-' . bin2hex(random_bytes(8))
        ]);

        return $Engine->fetch(__DIR__ . '/ProductTabs.html');
    }

    private function isEmptyTabValue(mixed $value, bool $editorial): bool
    {
        if (!is_string($value)) {
            return empty($value) && !is_numeric($value);
        }

        if (!$editorial) {
            return trim($value) === '';
        }

        // Ignore blank editor paragraphs, but retain media and embedded controls without text.
        return preg_match('~\A(?:\s|&(?:nbsp|#0*160|#x0*a0);|</?p>|<br\s*/?>)*+\z~iu', $value) === 1;
    }
}
