import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { pdfSafe } from "./document";

export type ReportSection = { title: string; columns: string[]; rows: string[][]; note?: string };

/** Renders a simple, printable tabular report (A4). */
export async function renderReportPdf(input: { title: string; subtitle: string; business: string; sections: ReportSection[] }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(input.title);
  pdf.setProducer("Business OS");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 44;
  const INK = rgb(0.09, 0.12, 0.17), MUTED = rgb(0.42, 0.45, 0.51), LINE = rgb(0.88, 0.89, 0.92), SOFT = rgb(0.968, 0.972, 0.98);
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const text = (t: string, x: number, size = 9, f = font, color = INK, right = false) => {
    let s = pdfSafe(t);
    const maxW = 260;
    while (f.widthOfTextAtSize(s, size) > maxW && s.length > 3) s = s.slice(0, -2);
    page.drawText(s, { x: right ? x - f.widthOfTextAtSize(s, size) : x, y, size, font: f, color });
  };
  const ensure = (h: number) => { if (y - h < M + 20) { page = pdf.addPage([W, H]); y = H - M; } };
  text(input.business, M, 10, bold, MUTED); y -= 22;
  text(input.title, M, 18, bold); y -= 16;
  text(input.subtitle, M, 9, font, MUTED); y -= 26;
  for (const s of input.sections) {
    ensure(60);
    text(s.title, M, 12, bold); y -= 16;
    if (s.note) { text(s.note, M, 8, font, MUTED); y -= 13; }
    const colW = (W - 2 * M) / s.columns.length;
    page.drawRectangle({ x: M, y: y - 5, width: W - 2 * M, height: 18, color: SOFT });
    s.columns.forEach((c, i) => text(c, i === 0 ? M + 6 : M + colW * (i + 1) - 6, 8, bold, MUTED, i > 0));
    y -= 20;
    if (!s.rows.length) { text("No data for this period.", M + 6, 9, font, MUTED); y -= 16; }
    for (const r of s.rows) {
      ensure(16);
      r.forEach((c, i) => text(c, i === 0 ? M + 6 : M + colW * (i + 1) - 6, 9, font, INK, i > 0));
      y -= 6;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
      y -= 10;
    }
    y -= 14;
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(pdfSafe(`Generated ${new Date().toISOString().slice(0, 10)} by Business OS - page ${i + 1} of ${pages.length}`), { x: M, y: M - 18, size: 7.5, font, color: MUTED }));
  return pdf.save();
}
