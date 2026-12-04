import path from "node:path";
import { decodeXml, readZipEntries } from "./zip";

export type ExtractedPage = { page?: number; section?: string; text: string };
export type Extraction = { pages: ExtractedPage[]; pageCount?: number; needsOcr: boolean };

async function extractPdf(buf: Buffer): Promise<Extraction> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const standardFontDataUrl = path.join(process.cwd(), "node_modules", "pdfjs-dist", "standard_fonts") + path.sep;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, standardFontDataUrl, verbosity: 0 }).promise;
  const pages: ExtractedPage[] = [];
  const max = Math.min(doc.numPages, 300);
  for (let i = 1; i <= max; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let text = "";
    for (const item of content.items) {
      if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
    }
    pages.push({ page: i, text: text.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim() });
  }
  await doc.destroy();
  const chars = pages.reduce((a, p) => a + p.text.length, 0);
  return { pages, pageCount: doc.numPages, needsOcr: chars < 15 * Math.max(1, pages.length) };
}

function extractDocx(buf: Buffer): Extraction {
  const files = readZipEntries(buf, (n) => n === "word/document.xml");
  const xml = files.get("word/document.xml")?.toString("utf8");
  if (!xml) throw new Error("This DOCX file has no document body.");
  const sections: ExtractedPage[] = [];
  let current: string[] = [];
  let heading = "Introduction";
  for (const para of xml.split(/<\/w:p>/)) {
    const text = decodeXml([...para.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("") + (para.includes("<w:tab/>") ? "" : "")).trim();
    if (!text) continue;
    const isHeading = /<w:pStyle w:val="(Heading\d|Title)"/.test(para);
    if (isHeading && current.length) {
      sections.push({ section: heading, text: current.join("\n") });
      current = [];
    }
    if (isHeading) heading = text.slice(0, 120);
    current.push(text);
  }
  if (current.length) sections.push({ section: heading, text: current.join("\n") });
  return { pages: sections, needsOcr: false };
}

function colIndex(ref: string) {
  const letters = ref.replace(/\d+/g, "");
  return [...letters].reduce((a, c) => a * 26 + (c.charCodeAt(0) - 64), 0) - 1;
}

function extractXlsx(buf: Buffer): Extraction {
  const files = readZipEntries(buf, (n) => n === "xl/sharedStrings.xml" || n === "xl/workbook.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = [...(files.get("xl/sharedStrings.xml")?.toString("utf8") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => decodeXml([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("")));
  const names = [...(files.get("xl/workbook.xml")?.toString("utf8") ?? "").matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => decodeXml(m[1]));
  const sheets = [...files.keys()].filter((k) => k.startsWith("xl/worksheets/")).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  const pages: ExtractedPage[] = [];
  sheets.forEach((key, idx) => {
    const xml = files.get(key)!.toString("utf8");
    const lines: string[] = [];
    for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const c of row[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
        const type = attrs.match(/t="(\w+)"/)?.[1];
        const inner = c[2] ?? "";
        let value = inner.match(/<v>([^<]*)<\/v>/)?.[1] ?? "";
        if (type === "s") value = shared[Number(value)] ?? "";
        else if (type === "inlineStr") value = [...inner.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("");
        value = decodeXml(value);
        if (ref) cells[colIndex(ref)] = value;
      }
      if (cells.some((v) => v)) lines.push(Array.from(cells, (v) => v ?? "").join("\t"));
      if (lines.length > 5000) break;
    }
    if (lines.length) pages.push({ section: `Sheet: ${names[idx] ?? `Sheet ${idx + 1}`}`, text: lines.join("\n") });
  });
  return { pages, needsOcr: false };
}

/** Extracts text without executing any embedded content (macros/scripts are never evaluated). */
export async function extractText(buf: Buffer, mimeType: string): Promise<Extraction> {
  switch (mimeType) {
    case "application/pdf":
      return extractPdf(buf);
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return extractDocx(buf);
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      return extractXlsx(buf);
    case "text/csv":
    case "text/plain":
      return { pages: [{ section: mimeType === "text/csv" ? "Table" : undefined, text: buf.toString("utf8").replace(/^﻿/, "").slice(0, 5_000_000) }], needsOcr: false };
    default:
      if (mimeType.startsWith("image/")) return { pages: [], needsOcr: true };
      throw new Error("Unsupported file type.");
  }
}

/** Splits extracted pages into ~1,500 character chunks, preserving page/section for citations. */
export function chunkPages(pages: ExtractedPage[], size = 1500, overlap = 150) {
  const chunks: { page?: number; section?: string; content: string }[] = [];
  for (const p of pages) {
    const text = p.text.trim();
    if (!text) continue;
    if (text.length <= size) { chunks.push({ page: p.page, section: p.section, content: text }); continue; }
    let start = 0;
    while (start < text.length) {
      let end = Math.min(text.length, start + size);
      if (end < text.length) {
        const br = Math.max(text.lastIndexOf("\n", end), text.lastIndexOf(". ", end));
        if (br > start + size * 0.5) end = br + 1;
      }
      chunks.push({ page: p.page, section: p.section, content: text.slice(start, end).trim() });
      if (end >= text.length) break;
      start = end - overlap;
    }
  }
  return chunks;
}
