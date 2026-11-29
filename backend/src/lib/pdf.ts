import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { deepMask } from './mask';
import { buildClaimFormDefinition, type ClaimPackInput } from '../templates/claim-pack';

const PAGE_WIDTH = 595.28; // A4 width in pt
const PAGE_HEIGHT = 841.89; // A4 height in pt
const MARGIN_X = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const COLOR_PRIMARY = rgb(0.118, 0.227, 0.373); // #1e3a5f
const COLOR_TEXT = rgb(0.176, 0.176, 0.176); // #2d2d2d
const COLOR_MUTED = rgb(0.42, 0.42, 0.42);
const COLOR_BORDER = rgb(0.85, 0.83, 0.79);

const DISCLAIMER =
  'Ek Baar prepares your paperwork using official RBI, EPFO and insurer rules. It is not legal advice. For wills, disputes or property, contact your District Legal Services Authority for free legal aid.';

/**
 * Normalize text to WinAnsi-safe ASCII characters so Helvetica in pdf-lib never throws.
 */
function toAsciiSafe(text: string): string {
  return text
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '*')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = toAsciiSafe(text);
  if (!safe) return [''];
  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        // Hard-break overly long URLs/tokens
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawFooter(page: PDFPage, font: PDFFont, pageNumber: number): void {
  page.drawLine({
    start: { x: MARGIN_X, y: 66 },
    end: { x: PAGE_WIDTH - MARGIN_X, y: 66 },
    thickness: 0.75,
    color: COLOR_BORDER,
  });

  const disclaimerLines = wrapText(DISCLAIMER, font, 7.5, CONTENT_WIDTH - 60);
  let y = 55;
  for (const line of disclaimerLines) {
    page.drawText(line, {
      x: MARGIN_X,
      y,
      size: 7.5,
      font,
      color: COLOR_MUTED,
    });
    y -= 10;
  }

  page.drawText(`Page ${pageNumber} of 3`, {
    x: PAGE_WIDTH - MARGIN_X - 48,
    y: 55,
    size: 8,
    font,
    color: COLOR_MUTED,
  });
}

function drawParagraph(
  page: PDFPage,
  text: string,
  x: number,
  startY: number,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  color = COLOR_TEXT,
  lineHeight = fontSize + 4.5,
): number {
  const lines = wrapText(text, font, fontSize, maxWidth);
  let y = startY;
  for (const line of lines) {
    page.drawText(line, { x, y, size: fontSize, font, color });
    y -= lineHeight;
  }
  return y;
}

/**
 * Generate a 3-page English-only Claim Pack PDF using pdf-lib.
 * - Page 1: Cover letter to the institution
 * - Page 2: Pre-filled claim form fields from the rule's form definition
 * - Page 3: Document checklist with tick boxes and official rule source URL + clause
 */
export async function buildClaimPackPdf(rawInput: ClaimPackInput): Promise<Uint8Array> {
  const input = deepMask(rawInput);
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  pdfDoc.setTitle(`Ek Baar Claim Pack - ${toAsciiSafe(input.asset.institution)}`);
  pdfDoc.setCreator('Ek Baar');

  const last4 = input.asset.idLast4 ? `XXXX${input.asset.idLast4}` : 'Not provided';
  const payoutLast4 = input.claimant.payoutBankLast4
    ? `XXXX${input.claimant.payoutBankLast4}`
    : 'Not provided';

  // ─── PAGE 1: Cover Letter ──────────────────────────────────────────
  const page1 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - 54;

  page1.drawText('EK BAAR - CLAIM COVER LETTER (FOR SIGNATURE)', {
    x: MARGIN_X,
    y,
    size: 13,
    font: fontBold,
    color: COLOR_PRIMARY,
  });
  y -= 18;
  page1.drawText(`Date: ${toAsciiSafe(input.generatedDate)}`, {
    x: MARGIN_X,
    y,
    size: 9.5,
    font: fontRegular,
    color: COLOR_MUTED,
  });
  y -= 14;
  page1.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 1,
    color: COLOR_PRIMARY,
  });
  y -= 24;

  y = drawParagraph(page1, 'To,', MARGIN_X, y, fontRegular, 10.5, CONTENT_WIDTH);
  y = drawParagraph(
    page1,
    'The Branch Manager / Claims Officer,',
    MARGIN_X,
    y,
    fontBold,
    10.5,
    CONTENT_WIDTH,
  );
  y = drawParagraph(
    page1,
    `${input.asset.institution}${input.asset.branch ? `, ${input.asset.branch}` : ''}`,
    MARGIN_X,
    y,
    fontRegular,
    10.5,
    CONTENT_WIDTH,
  );
  y -= 10;

  y = drawParagraph(
    page1,
    `Subject: Settlement of Deceased Claim - ${input.asset.kind.replace(/_/g, ' ')} (Identifier ending in ${last4})`,
    MARGIN_X,
    y,
    fontBold,
    10.5,
    CONTENT_WIDTH,
    COLOR_PRIMARY,
  );
  y -= 10;

  y = drawParagraph(page1, 'Dear Sir / Madam,', MARGIN_X, y, fontRegular, 10.5, CONTENT_WIDTH);
  y -= 6;

  y = drawParagraph(
    page1,
    `I, ${input.claimant.name || '________________'} (${input.claimant.relation || 'Claimant'}), submit this claim in respect of Late ${input.deceased.name || '________________'}, who passed away on ${input.deceased.dateOfDeath || '________________'} (Death Certificate Reg. No.: ${input.deceased.deathCertNo || '________________'}).`,
    MARGIN_X,
    y,
    fontRegular,
    10.5,
    CONTENT_WIDTH,
  );
  y -= 6;

  y = drawParagraph(
    page1,
    `The deceased held a ${input.asset.kind.replace(/_/g, ' ')} with your institution (identifier ending in ${last4}). Kindly process the claim under the ${input.asset.route.replace(/_/g, ' ')} procedure and credit proceeds, if applicable, to my payout bank account ending in ${payoutLast4} (IFSC: ${input.claimant.payoutIfsc || '________________'}).`,
    MARGIN_X,
    y,
    fontRegular,
    10.5,
    CONTENT_WIDTH,
  );
  y -= 10;

  page1.drawText('Enclosures:', {
    x: MARGIN_X,
    y,
    size: 10.5,
    font: fontBold,
    color: COLOR_PRIMARY,
  });
  y -= 16;

  for (let i = 0; i < input.asset.documents.length && y > 170; i++) {
    y = drawParagraph(
      page1,
      `${i + 1}. ${input.asset.documents[i]}`,
      MARGIN_X + 10,
      y,
      fontRegular,
      9.5,
      CONTENT_WIDTH - 10,
    );
  }

  y -= 12;
  y = drawParagraph(
    page1,
    'Kindly acknowledge receipt of complete documents and communicate settlement status at the earliest.',
    MARGIN_X,
    y,
    fontRegular,
    10,
    CONTENT_WIDTH,
  );
  y -= 24;

  y = drawParagraph(page1, 'Yours faithfully,', MARGIN_X, y, fontRegular, 10, CONTENT_WIDTH);
  y -= 22;
  page1.drawText(`Signature: ________________________`, {
    x: MARGIN_X,
    y,
    size: 10,
    font: fontRegular,
    color: COLOR_TEXT,
  });
  y -= 15;
  y = drawParagraph(
    page1,
    `Name: ${input.claimant.name || '________________'} | Address: ${input.claimant.address || '________________'}`,
    MARGIN_X,
    y,
    fontRegular,
    9.5,
    CONTENT_WIDTH,
  );

  drawFooter(page1, fontRegular, 1);

  // ─── PAGE 2: Pre-Filled Claim Form Fields ──────────────────────────
  const page2 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const formDef = buildClaimFormDefinition(input);
  y = PAGE_HEIGHT - 54;

  y = drawParagraph(
    page2,
    formDef.title,
    MARGIN_X,
    y,
    fontBold,
    12.5,
    CONTENT_WIDTH,
    COLOR_PRIMARY,
  );
  y = drawParagraph(
    page2,
    formDef.subtitle,
    MARGIN_X,
    y,
    fontRegular,
    9,
    CONTENT_WIDTH,
    COLOR_MUTED,
  );
  y -= 8;
  page2.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 1,
    color: COLOR_PRIMARY,
  });
  y -= 18;

  const labelColWidth = 175;
  const valueColWidth = CONTENT_WIDTH - labelColWidth - 16;

  for (const field of formDef.fields) {
    if (y < 145) break;
    const valueLines = wrapText(field.value, fontRegular, 9.5, valueColWidth);
    const rowHeight = Math.max(22, valueLines.length * 13 + 8);

    page2.drawRectangle({
      x: MARGIN_X,
      y: y - rowHeight + 12,
      width: CONTENT_WIDTH,
      height: rowHeight,
      borderColor: COLOR_BORDER,
      borderWidth: 0.75,
    });

    page2.drawText(toAsciiSafe(field.label), {
      x: MARGIN_X + 8,
      y: y - 2,
      size: 9,
      font: fontBold,
      color: COLOR_PRIMARY,
    });

    let vy = y - 2;
    for (const vLine of valueLines) {
      page2.drawText(vLine, {
        x: MARGIN_X + labelColWidth + 8,
        y: vy,
        size: 9.5,
        font: fontRegular,
        color: COLOR_TEXT,
      });
      vy -= 13;
    }

    y -= rowHeight;
  }

  y -= 16;
  page2.drawText('Declaration:', {
    x: MARGIN_X,
    y,
    size: 10,
    font: fontBold,
    color: COLOR_PRIMARY,
  });
  y -= 14;
  y = drawParagraph(page2, formDef.declaration, MARGIN_X, y, fontRegular, 9, CONTENT_WIDTH);
  y -= 22;
  page2.drawText('Claimant Signature: ______________________    Date: ____________', {
    x: MARGIN_X,
    y,
    size: 9.5,
    font: fontRegular,
    color: COLOR_TEXT,
  });

  drawFooter(page2, fontRegular, 2);

  // ─── PAGE 3: Document Checklist & Official Citations ───────────────
  const page3 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  y = PAGE_HEIGHT - 54;

  page3.drawText('DOCUMENT CHECKLIST & OFFICIAL RULE CITATIONS', {
    x: MARGIN_X,
    y,
    size: 12.5,
    font: fontBold,
    color: COLOR_PRIMARY,
  });
  y -= 16;
  page3.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 1,
    color: COLOR_PRIMARY,
  });
  y -= 22;

  page3.drawText('Tick off each document before visiting the branch or office:', {
    x: MARGIN_X,
    y,
    size: 10,
    font: fontBold,
    color: COLOR_TEXT,
  });
  y -= 18;

  for (const docItem of input.asset.documents) {
    if (y < 240) break;
    // Draw square tick box
    page3.drawRectangle({
      x: MARGIN_X,
      y: y - 2,
      width: 11,
      height: 11,
      borderColor: COLOR_PRIMARY,
      borderWidth: 1,
    });
    y = drawParagraph(page3, docItem, MARGIN_X + 20, y, fontRegular, 10, CONTENT_WIDTH - 20);
    y -= 6;
  }

  y -= 14;
  page3.drawText('Official Sources & Clauses:', {
    x: MARGIN_X,
    y,
    size: 11,
    font: fontBold,
    color: COLOR_PRIMARY,
  });
  y -= 16;

  for (const rule of input.rules) {
    if (y < 110) break;
    y = drawParagraph(
      page3,
      `Rule ID: ${rule.id} | Clause: ${rule.clause}`,
      MARGIN_X,
      y,
      fontBold,
      9,
      CONTENT_WIDTH,
    );
    y = drawParagraph(
      page3,
      `Source URL: ${rule.source_url}`,
      MARGIN_X,
      y,
      fontRegular,
      8.5,
      CONTENT_WIDTH,
      COLOR_PRIMARY,
    );
    y = drawParagraph(
      page3,
      `Quote: ${rule.quote}`,
      MARGIN_X,
      y,
      fontRegular,
      8.5,
      CONTENT_WIDTH,
      COLOR_MUTED,
    );
    y -= 8;
  }

  drawFooter(page3, fontRegular, 3);

  return pdfDoc.save();
}
