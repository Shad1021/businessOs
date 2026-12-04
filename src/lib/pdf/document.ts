import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { formatDate, formatMoney, formatNumber, toNumber } from "@/lib/format";

const INK = rgb(0x17 / 255, 0x1f / 255, 0x2b / 255);
const MUTED = rgb(0.42, 0.45, 0.51);
const LINE = rgb(0.88, 0.89, 0.92);
const ACCENT = rgb(0x45 / 255, 0x68 / 255, 0xe8 / 255);
const SOFT = rgb(0.968, 0.972, 0.98);

/** Standard PDF fonts only support WinAnsi; normalise text so generation never fails on user input. */
export function pdfSafe(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/\t/g, "  ")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/gu, "?");
}

export type PdfParty = { name: string; lines: string[] };
type Num = number | string | { toString(): string };
export type PdfLine = { description: string; quantity: Num; unitPrice: Num; discountRate: Num; taxRate: Num; total: Num };
export type PdfDocumentInput = {
  kind: "QUOTATION" | "INVOICE" | "RECEIPT";
  number: string;
  status: string;
  currency: string;
  business: PdfParty;
  logo?: { bytes: Buffer; type: "png" | "jpeg" } | null;
  customer: PdfParty | null;
  meta: [string, string][];
  lines: PdfLine[];
  totals: [string, string, boolean?][];
  notes?: string | null;
  terms?: string | null;
  footer?: string | null;
};

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of pdfSafe(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) line = candidate;
      else {
        if (line) out.push(line);
        let w = word;
        while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
          let cut = w.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > width) cut--;
          out.push(w.slice(0, cut));
          w = w.slice(cut);
        }
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}

export async function renderBusinessPdf(input: PdfDocumentInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${input.kind === "QUOTATION" ? "Quotation" : input.kind === "INVOICE" ? "Invoice" : "Receipt"} ${input.number}`);
  pdf.setProducer("Business OS");
  pdf.setCreator("Business OS");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let logo: PDFImage | null = null;
  if (input.logo) {
    try {
      logo = input.logo.type === "png" ? await pdf.embedPng(input.logo.bytes) : await pdf.embedJpg(input.logo.bytes);
    } catch {
      logo = null;
    }
  }

  const W = 595.28, H = 841.89, M = 48;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;

  const text = (t: string, x: number, yy: number, opts: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; align?: "left" | "right" } = {}) => {
    const size = opts.size ?? 9;
    const font = opts.font ?? regular;
    const s = pdfSafe(t);
    const xx = opts.align === "right" ? x - font.widthOfTextAtSize(s, size) : x;
    page.drawText(s, { x: xx, y: yy, size, font, color: opts.color ?? INK });
  };

  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = H - M;
  };

  // Header: business identity (left) and document title (right)
  let leftY = y;
  if (logo) {
    const scale = Math.min(120 / logo.width, 48 / logo.height);
    page.drawImage(logo, { x: M, y: y - logo.height * scale, width: logo.width * scale, height: logo.height * scale });
    leftY = y - logo.height * scale - 10;
  }
  text(input.business.name, M, leftY - 10, { size: 13, font: bold });
  leftY -= 24;
  for (const l of input.business.lines.filter(Boolean)) {
    for (const w of wrap(l, regular, 8.5, 250)) {
      text(w, M, leftY, { size: 8.5, color: MUTED });
      leftY -= 12;
    }
  }
  const title = input.kind === "QUOTATION" ? "QUOTATION" : input.kind === "INVOICE" ? "INVOICE" : "RECEIPT";
  text(title, W - M, y - 14, { size: 20, font: bold, align: "right" });
  text(input.number, W - M, y - 32, { size: 10, color: MUTED, align: "right" });
  const statusLabel = input.status.replace(/_/g, " ");
  const sw = bold.widthOfTextAtSize(statusLabel, 7.5) + 14;
  page.drawRectangle({ x: W - M - sw, y: y - 54, width: sw, height: 15, color: SOFT, borderColor: LINE, borderWidth: 0.6 });
  text(statusLabel, W - M - 7, y - 49, { size: 7.5, font: bold, color: ACCENT, align: "right" });

  y = Math.min(leftY, y - 64) - 18;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: LINE });
  y -= 22;

  // Bill to + meta
  const topY = y;
  if (input.customer) {
    text(input.kind === "RECEIPT" ? "RECEIVED FROM" : input.kind === "QUOTATION" ? "PREPARED FOR" : "BILL TO", M, y, { size: 7.5, font: bold, color: MUTED });
    y -= 15;
    text(input.customer.name, M, y, { size: 10.5, font: bold });
    y -= 13;
    for (const l of input.customer.lines.filter(Boolean)) {
      for (const w of wrap(l, regular, 8.5, 240)) {
        text(w, M, y, { size: 8.5, color: MUTED });
        y -= 12;
      }
    }
  }
  let my = topY;
  for (const [label, value] of input.meta) {
    text(label, W - M - 150, my, { size: 8.5, color: MUTED });
    text(value, W - M, my, { size: 8.5, font: bold, align: "right" });
    my -= 15;
  }
  y = Math.min(y, my) - 18;

  // Line items
  if (input.lines.length) {
    const cols = { desc: M + 8, qty: 340, price: 420, tax: 465, total: W - M - 8 };
    const header = () => {
      page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, color: SOFT });
      text("DESCRIPTION", cols.desc, y, { size: 7.5, font: bold, color: MUTED });
      text("QTY", cols.qty, y, { size: 7.5, font: bold, color: MUTED, align: "right" });
      text("UNIT PRICE", cols.price, y, { size: 7.5, font: bold, color: MUTED, align: "right" });
      text("DISC/TAX", cols.tax + 2, y, { size: 7.5, font: bold, color: MUTED, align: "right" });
      text("AMOUNT", cols.total, y, { size: 7.5, font: bold, color: MUTED, align: "right" });
      y -= 22;
    };
    header();
    for (const line of input.lines) {
      const desc = wrap(line.description, regular, 9, 250);
      const h = desc.length * 12 + 8;
      if (y - h < M + 120) {
        newPage();
        header();
      }
      desc.forEach((d, i) => text(d, cols.desc, y - i * 12, { size: 9 }));
      text(formatNumber(line.quantity, 3), cols.qty, y, { size: 9, align: "right" });
      text(formatMoney(line.unitPrice, input.currency).replace(`${input.currency} `, ""), cols.price, y, { size: 9, align: "right" });
      const dt = `${toNumber(line.discountRate) ? `${formatNumber(line.discountRate, 2)}%` : "-"} / ${toNumber(line.taxRate) ? `${formatNumber(line.taxRate, 2)}%` : "-"}`;
      text(dt, cols.tax + 2, y, { size: 8, color: MUTED, align: "right" });
      text(formatMoney(line.total, input.currency).replace(`${input.currency} `, ""), cols.total, y, { size: 9, align: "right" });
      y -= h;
      page.drawLine({ start: { x: M, y: y + 8 }, end: { x: W - M, y: y + 8 }, thickness: 0.4, color: LINE });
    }
    y -= 6;
  }

  // Totals
  if (y < M + 140) newPage();
  for (const [label, value, strong] of input.totals) {
    if (strong) {
      page.drawRectangle({ x: W - M - 230, y: y - 7, width: 230, height: 22, color: SOFT });
    }
    text(label, W - M - 220, y, { size: strong ? 10 : 9, font: strong ? bold : regular, color: strong ? INK : MUTED });
    text(value, W - M - 8, y, { size: strong ? 10 : 9, font: strong ? bold : regular, align: "right" });
    y -= strong ? 26 : 16;
  }
  y -= 10;

  for (const [label, body] of [["NOTES", input.notes], ["TERMS & CONDITIONS", input.terms]] as const) {
    if (!body) continue;
    const lines = wrap(body, regular, 8.5, W - 2 * M);
    if (y - lines.length * 12 - 20 < M + 30) newPage();
    text(label, M, y, { size: 7.5, font: bold, color: MUTED });
    y -= 14;
    for (const l of lines) {
      text(l, M, y, { size: 8.5, color: MUTED });
      y -= 12;
    }
    y -= 10;
  }

  // Footer on every page
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const footer = pdfSafe(input.footer || `${input.business.name} - generated with Business OS`);
    p.drawLine({ start: { x: M, y: M - 6 }, end: { x: W - M, y: M - 6 }, thickness: 0.4, color: LINE });
    p.drawText(footer.slice(0, 120), { x: M, y: M - 20, size: 7.5, font: regular, color: MUTED });
    const pn = `Page ${i + 1} of ${pages.length}`;
    p.drawText(pn, { x: W - M - regular.widthOfTextAtSize(pn, 7.5), y: M - 20, size: 7.5, font: regular, color: MUTED });
  });

  return pdf.save();
}

export function pdfResponse(bytes: Uint8Array, filename: string, inline = false) {
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename.replace(/[^\w.\-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export { formatDate };
