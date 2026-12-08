/**
 * Generates synthetic PDF fixtures (100% fictional personal data) for testing:
 * 1. poa-non-interactive.pdf — Multi-page Power of Attorney-style flat form with
 *    blank lines, rectangular boxes, comb character boxes, checkboxes, multiline
 *    instructions box, and physical signature/witness sections.
 * 2. interactive-acroform.pdf — Standard AcroForm PDF with text fields, checkboxes,
 *    and multiline fields.
 * 3. rotated-mixed-sizes.pdf — 4 pages with rotations 0°, 90°, 180°, 270° and
 *    mixed dimensions (A4, US Letter, Landscape, custom cropped CropBox).
 * 4. guidance-booklet.pdf — Companion official-style guidance booklet with
 *    numbered sections and clear rules for testing RAG citations.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

const OUT_DIR = path.join(process.cwd(), 'tests', 'fixtures', 'generated');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function buildPowerOfAttorneyFlatPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: Donor Details (A4: 595 x 842)
  const p1 = doc.addPage([595, 842]);
  p1.drawText('SYNTHETIC SAMPLE — LASTING POWER OF ATTORNEY (FORM LP-SAMPLE)', {
    x: 48,
    y: 795,
    size: 13,
    font: bold,
    color: rgb(0.1, 0.2, 0.4),
  });
  p1.drawText('Section 1: The Donor (the person giving power of attorney)', {
    x: 48,
    y: 765,
    size: 11,
    font: bold,
  });

  // Blank line for Full Name
  p1.drawText('1.1 Full legal name of donor:', { x: 48, y: 730, size: 10, font });
  p1.drawLine({
    start: { x: 205, y: 728 },
    end: { x: 540, y: 728 },
    thickness: 1,
    color: rgb(0.2, 0.2, 0.2),
  });

  // Comb boxes for Date of Birth (DDMMYYYY — 8 boxes)
  p1.drawText('1.2 Date of birth (DDMMYYYY):', { x: 48, y: 690, size: 10, font });
  const dobStartX = 210;
  const dobY = 682;
  const cellW = 24;
  const cellH = 24;
  for (let i = 0; i < 8; i++) {
    p1.drawRectangle({
      x: dobStartX + i * cellW,
      y: dobY,
      width: cellW,
      height: cellH,
      borderWidth: 1,
      borderColor: rgb(0.2, 0.2, 0.2),
    });
  }

  // Rectangular box for Address
  p1.drawText('1.3 Current residential address:', { x: 48, y: 645, size: 10, font });
  p1.drawRectangle({
    x: 48,
    y: 565,
    width: 492,
    height: 70,
    borderWidth: 1,
    borderColor: rgb(0.2, 0.2, 0.2),
  });

  // Postcode comb boxes (7 boxes)
  p1.drawText('1.4 Postcode:', { x: 48, y: 530, size: 10, font });
  for (let i = 0; i < 7; i++) {
    p1.drawRectangle({
      x: 130 + i * 24,
      y: 522,
      width: 24,
      height: 24,
      borderWidth: 1,
      borderColor: rgb(0.2, 0.2, 0.2),
    });
  }

  // Checkboxes for when attorneys can make decisions
  p1.drawText('Section 2: When can your attorneys make decisions?', {
    x: 48,
    y: 480,
    size: 11,
    font: bold,
  });
  p1.drawRectangle({
    x: 54,
    y: 446,
    width: 14,
    height: 14,
    borderWidth: 1,
    borderColor: rgb(0.15, 0.15, 0.15),
  });
  p1.drawText('As soon as the LPA is registered (with my consent)', { x: 78, y: 449, size: 10, font });

  p1.drawRectangle({
    x: 54,
    y: 420,
    width: 14,
    height: 14,
    borderWidth: 1,
    borderColor: rgb(0.15, 0.15, 0.15),
  });
  p1.drawText('Only when I do not have mental capacity', { x: 78, y: 423, size: 10, font });

  // Page 2: Preferences & Physical Signature / Witness section
  const p2 = doc.addPage([595, 842]);
  p2.drawText('Section 3: Preferences and instructions (optional)', {
    x: 48,
    y: 780,
    size: 11,
    font: bold,
  });
  p2.drawRectangle({
    x: 48,
    y: 630,
    width: 492,
    height: 135,
    borderWidth: 1,
    borderColor: rgb(0.2, 0.2, 0.2),
  });

  p2.drawText('Section 4: Donor signature and witness declaration', {
    x: 48,
    y: 580,
    size: 11,
    font: bold,
  });
  p2.drawText('Donor signature (must be signed physically in ink):', { x: 48, y: 550, size: 10, font });
  p2.drawRectangle({
    x: 48,
    y: 495,
    width: 240,
    height: 45,
    borderWidth: 1,
    borderColor: rgb(0.3, 0.3, 0.3),
  });
  p2.drawText('Date signed:', { x: 320, y: 550, size: 10, font });
  p2.drawLine({
    start: { x: 320, y: 510 },
    end: { x: 520, y: 510 },
    thickness: 1,
    color: rgb(0.2, 0.2, 0.2),
  });

  p2.drawText('Witness signature (independent adult witness):', { x: 48, y: 455, size: 10, font });
  p2.drawRectangle({
    x: 48,
    y: 400,
    width: 240,
    height: 45,
    borderWidth: 1,
    borderColor: rgb(0.3, 0.3, 0.3),
  });

  return doc.save();
}

async function buildInteractiveAcroFormPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]); // US Letter
  const form = doc.getForm();

  page.drawText('SYNTHETIC INTERACTIVE ACROFORM APPLICATION', { x: 50, y: 740, size: 14, font });

  page.drawText('Applicant Full Name:', { x: 50, y: 690, size: 11, font });
  const nameField = form.createTextField('applicant_full_name');
  nameField.addToPage(page, { x: 180, y: 682, width: 350, height: 24 });

  page.drawText('Date of Birth (DD/MM/YYYY):', { x: 50, y: 640, size: 11, font });
  const dobField = form.createTextField('applicant_dob');
  dobField.addToPage(page, { x: 220, y: 632, width: 140, height: 24 });

  page.drawText('Additional Notes:', { x: 50, y: 590, size: 11, font });
  const notesField = form.createTextField('additional_notes');
  notesField.enableMultiline();
  notesField.addToPage(page, { x: 50, y: 490, width: 480, height: 90 });

  page.drawText('I confirm I have read the guidance notes:', { x: 80, y: 445, size: 11, font });
  const agreeBox = form.createCheckBox('confirm_guidance_read');
  agreeBox.addToPage(page, { x: 52, y: 442, width: 16, height: 16 });

  return doc.save();
}

async function buildRotatedMixedSizesPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: A4 Portrait, 0° rotation
  const p0 = doc.addPage([595, 842]);
  p0.drawText('PAGE 1 — A4 PORTRAIT (ROTATION 0)', { x: 60, y: 780, size: 14, font });
  p0.drawRectangle({ x: 60, y: 700, width: 220, height: 30, borderWidth: 1, borderColor: rgb(0, 0, 0) });

  // Page 2: A4 rotated 90° clockwise
  const p90 = doc.addPage([595, 842]);
  p90.setRotation(degrees(90));
  p90.drawText('PAGE 2 — ROTATION 90', { x: 100, y: 400, size: 14, font });

  // Page 3: US Letter rotated 180°
  const p180 = doc.addPage([612, 792]);
  p180.setRotation(degrees(180));
  p180.drawText('PAGE 3 — US LETTER ROTATION 180', { x: 100, y: 400, size: 14, font });

  // Page 4: Cropped page rotated 270°
  const p270 = doc.addPage([600, 800]);
  p270.setCropBox(50, 50, 500, 700);
  p270.setRotation(degrees(270));
  p270.drawText('PAGE 4 — CROPPED ROTATION 270', { x: 120, y: 400, size: 14, font });

  return doc.save();
}

async function buildGuidanceBookletPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const p1 = doc.addPage([595, 842]);
  p1.drawText('OFFICIAL-STYLE GUIDANCE NOTES (SYNTHETIC SAMPLE)', { x: 48, y: 790, size: 13, font: bold });
  p1.drawText('Section 1: Completing Donor Details', { x: 48, y: 755, size: 11, font: bold });
  p1.drawText(
    'Enter the donor full legal name exactly as shown on official identification such as a passport.',
    { x: 48, y: 730, size: 10, font, maxWidth: 495 }
  );
  p1.drawText(
    'For Date of Birth, write two digits for the day, two digits for the month, and four digits for the year (DDMMYYYY).',
    { x: 48, y: 695, size: 10, font, maxWidth: 495 }
  );
  p1.drawText('Section 2: When Attorneys Can Act', { x: 48, y: 640, size: 11, font: bold });
  p1.drawText(
    'You must tick only ONE option in Section 2. Choosing "As soon as registered" lets attorneys help with banking even while you still have capacity, only with your permission.',
    { x: 48, y: 615, size: 10, font, maxWidth: 495 }
  );

  const p2 = doc.addPage([595, 842]);
  p2.drawText('Section 4: Signing and Witnessing Rules', { x: 48, y: 790, size: 11, font: bold });
  p2.drawText(
    'All signatures must be handwritten in black ink on the printed paper form. Typed or pasted electronic signatures are not accepted.',
    { x: 48, y: 760, size: 10, font, maxWidth: 495 }
  );
  p2.drawText(
    'The witness must be aged 18 or over, physically present when the donor signs, and must not be an attorney named in the document.',
    { x: 48, y: 720, size: 10, font, maxWidth: 495 }
  );

  return doc.save();
}

async function main() {
  fs.writeFileSync(path.join(OUT_DIR, 'poa-non-interactive.pdf'), await buildPowerOfAttorneyFlatPdf());
  fs.writeFileSync(path.join(OUT_DIR, 'interactive-acroform.pdf'), await buildInteractiveAcroFormPdf());
  fs.writeFileSync(path.join(OUT_DIR, 'rotated-mixed-sizes.pdf'), await buildRotatedMixedSizesPdf());
  fs.writeFileSync(path.join(OUT_DIR, 'guidance-booklet.pdf'), await buildGuidanceBookletPdf());
  console.log(`Generated 4 synthetic PDF fixtures in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
