/**
 * Native PDF AcroForm Field Extractor using pdf-lib.
 * Extracts text inputs, multiline fields, comb fields, checkboxes, radio groups,
 * and dropdowns into editable ClearForm OverlayFields with exact Visual coordinates.
 */
import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
} from 'pdf-lib';
import type { OverlayField, OverlayKind, PageGeometry } from '../types';
import { createPageGeometry, pdfRectToVisualRect } from '../pdf/coordinates';
import { makeId } from '../state/projectStore';
import { classifyFieldByLabel } from './classifier';

function humanizeFieldName(raw: string): string {
  return raw
    .replace(/[_\-.]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());
}

export async function extractAcroFormFields(pdfBytes: Uint8Array): Promise<OverlayField[]> {
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);

  const doc = await PDFDocument.load(copy, { ignoreEncryption: true });
  const pages = doc.getPages();
  const pageGeoms: PageGeometry[] = pages.map((p, idx) =>
    createPageGeometry(idx, p.getMediaBox(), p.getCropBox(), p.getRotation().angle)
  );
  const pageRefToIndex = new Map<string, number>();
  pages.forEach((p, idx) => {
    pageRefToIndex.set(p.ref.toString(), idx);
  });

  let fields;
  try {
    fields = doc.getForm().getFields();
  } catch {
    return [];
  }

  const overlays: OverlayField[] = [];

  for (const field of fields) {
    const rawName = field.getName();
    const label = humanizeFieldName(rawName) || 'Form Field';
    const widgets = field.acroField.getWidgets();

    for (let wIdx = 0; wIdx < widgets.length; wIdx++) {
      const widget = widgets[wIdx];
      const rectObj = widget.getRectangle();
      const pageRef = widget.P();
      let pageIndex = pageRef ? pageRefToIndex.get(pageRef.toString()) : undefined;

      // Fallback: match widget ref inside page /Annots
      if (pageIndex === undefined) {
        pageIndex = 0;
        for (let pIdx = 0; pIdx < pages.length; pIdx++) {
          const annots = pages[pIdx].node.Annots();
          if (!annots) continue;
          const count = annots.size();
          for (let a = 0; a < count; a++) {
            const item = annots.get(a);
            if (item && item.toString() === widget.dict.toString()) {
              pageIndex = pIdx;
              break;
            }
          }
        }
      }

      const geom = pageGeoms[pageIndex];
      if (!geom) continue;

      const visualRect = pdfRectToVisualRect(
        [rectObj.x, rectObj.y, rectObj.x + rectObj.width, rectObj.y + rectObj.height],
        geom
      );
      if (visualRect.width < 6 || visualRect.height < 6) continue;

      let kind: OverlayKind = 'text';
      let value = '';
      let checked = false;
      let combCount: number | undefined;

      if (field instanceof PDFCheckBox) {
        kind = 'checkbox';
        checked = field.isChecked();
      } else if (field instanceof PDFRadioGroup) {
        kind = 'checkbox';
        checked = false;
      } else if (field instanceof PDFTextField) {
        value = field.getText() ?? '';
        if (field.isCombed() && field.getMaxLength()) {
          kind = 'comb';
          combCount = field.getMaxLength();
        } else if (field.isMultiline() || visualRect.height >= 44) {
          kind = 'multiline';
        } else {
          kind = 'text';
        }
      } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
        kind = 'text';
        value = field.getSelected().join(', ');
      }

      const classified = classifyFieldByLabel(label, kind);
      const finalKind =
        classified.suggestedKind === 'signature_marker'
          ? 'signature_marker'
          : kind === 'text' && classified.suggestedKind
            ? classified.suggestedKind
            : kind;

      overlays.push({
        id: makeId('acro'),
        pageIndex,
        kind: finalKind,
        rect: visualRect,
        label: widgets.length > 1 ? `${label} (${wIdx + 1})` : label,
        value: finalKind === 'signature_marker' ? '' : value,
        checked: finalKind === 'checkbox' ? checked : undefined,
        checkboxStyle: 'check',
        combCount,
        dateFormat: classified.dateFormat,
        fontSize: finalKind === 'comb' ? 12 : Math.min(13, Math.max(9, Math.round(visualRect.height * 0.52))),
        autoFit: true,
        fontFamily: finalKind === 'comb' ? 'courier' : 'helvetica',
        textAlign: finalKind === 'comb' ? 'center' : 'left',
        color: '#0f172a',
        source: 'acroform',
        category: classified.category,
        confidence: 0.98,
        acroFieldName: rawName,
        helperHint: classified.helperHint,
      });
    }
  }

  return overlays;
}
