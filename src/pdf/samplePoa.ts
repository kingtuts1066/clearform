/**
 * Generates an in-memory 2-page fictional Power of Attorney practice form
 * so users can test ClearForm safely without using personal documents.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export async function createSamplePracticePoaPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const p1 = doc.addPage([595, 842]);
  p1.drawText('PRACTICE FORM — LASTING POWER OF ATTORNEY (FICTIONAL SAMPLE)', {
    x: 48,
    y: 795,
    size: 13,
    font: bold,
    color: rgb(0.1, 0.2, 0.45),
  });
  p1.drawText('Section 1: The Donor (the person appointing attorneys)', {
    x: 48,
    y: 765,
    size: 11,
    font: bold,
  });

  p1.drawText('1.1 Full legal name of donor:', { x: 48, y: 730, size: 10, font });
  p1.drawLine({ start: { x: 205, y: 728 }, end: { x: 540, y: 728 }, thickness: 1, color: rgb(0.2, 0.2, 0.2) });

  p1.drawText('1.2 Date of birth (DDMMYYYY):', { x: 48, y: 690, size: 10, font });
  for (let i = 0; i < 8; i++) {
    p1.drawRectangle({
      x: 210 + i * 24,
      y: 682,
      width: 24,
      height: 24,
      borderWidth: 1,
      borderColor: rgb(0.2, 0.2, 0.2),
    });
  }

  p1.drawText('1.3 Current residential address:', { x: 48, y: 645, size: 10, font });
  p1.drawRectangle({ x: 48, y: 565, width: 492, height: 70, borderWidth: 1, borderColor: rgb(0.2, 0.2, 0.2) });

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

  p1.drawText('Section 2: When can your attorneys make decisions?', { x: 48, y: 480, size: 11, font: bold });
  p1.drawRectangle({ x: 54, y: 446, width: 14, height: 14, borderWidth: 1, borderColor: rgb(0.15, 0.15, 0.15) });
  p1.drawText('As soon as the LPA is registered (with my consent)', { x: 78, y: 449, size: 10, font });

  p1.drawRectangle({ x: 54, y: 420, width: 14, height: 14, borderWidth: 1, borderColor: rgb(0.15, 0.15, 0.15) });
  p1.drawText('Only when I do not have mental capacity', { x: 78, y: 423, size: 10, font });

  const p2 = doc.addPage([595, 842]);
  p2.drawText('Section 3: Preferences and instructions (optional)', { x: 48, y: 780, size: 11, font: bold });
  p2.drawRectangle({ x: 48, y: 630, width: 492, height: 135, borderWidth: 1, borderColor: rgb(0.2, 0.2, 0.2) });

  p2.drawText('Section 4: Donor signature and witness declaration', { x: 48, y: 580, size: 11, font: bold });
  p2.drawText('Donor signature (must be signed physically in ink):', { x: 48, y: 550, size: 10, font });
  p2.drawRectangle({ x: 48, y: 495, width: 240, height: 45, borderWidth: 1, borderColor: rgb(0.3, 0.3, 0.3) });
  p2.drawText('Date signed:', { x: 320, y: 550, size: 10, font });
  p2.drawLine({ start: { x: 320, y: 510 }, end: { x: 520, y: 510 }, thickness: 1, color: rgb(0.2, 0.2, 0.2) });

  p2.drawText('Witness signature (independent adult witness):', { x: 48, y: 455, size: 10, font });
  p2.drawRectangle({ x: 48, y: 400, width: 240, height: 45, borderWidth: 1, borderColor: rgb(0.3, 0.3, 0.3) });

  return doc.save();
}
