import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { chunkPages, extractText } from "../../src/lib/files/extract";

function zip(files: Record<string, string>) {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(content));
    const n = Buffer.from(name);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(Buffer.byteLength(content), 22); local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(Buffer.byteLength(content), 24); central.writeUInt16LE(n.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, n, data); centrals.push(central, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

test("PDF text extraction keeps page numbers", async () => {
  const pdf = await PDFDocument.create();
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage().drawText("Payment deadline is 30 June 2026 for Acme Ltd.", { x: 40, y: 700, size: 12, font: f });
  pdf.addPage().drawText("Total amount due UGX 1,250,000", { x: 40, y: 700, size: 12, font: f });
  const r = await extractText(Buffer.from(await pdf.save()), "application/pdf");
  assert.equal(r.pageCount, 2);
  assert.match(r.pages[1].text, /1,250,000/);
  assert.equal(r.pages[1].page, 2);
  assert.equal(r.needsOcr, false);
});

test("DOCX text and headings are extracted without executing content", async () => {
  const xml = '<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Payment terms</w:t></w:r></w:p><w:p><w:r><w:t>Pay within 14 days &amp; on time.</w:t></w:r></w:p></w:body></w:document>';
  const r = await extractText(zip({ "word/document.xml": xml }), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.equal(r.pages[0].section, "Payment terms");
  assert.match(r.pages[0].text, /Pay within 14 days & on time\./);
});

test("XLSX cells resolve shared strings", async () => {
  const r = await extractText(zip({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Sales" sheetId="1"/></sheets></workbook>',
    "xl/sharedStrings.xml": "<sst><si><t>Item</t></si><si><t>Router</t></si></sst>",
    "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>3</v></c></row></sheetData></worksheet>',
  }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.equal(r.pages[0].section, "Sheet: Sales");
  assert.equal(r.pages[0].text, "Item\t42\nRouter\t3");
});

test("chunking splits long text with overlap and preserves page", () => {
  const chunks = chunkPages([{ page: 3, text: "Sentence number one. ".repeat(200) }], 500, 50);
  assert.ok(chunks.length > 5);
  assert.ok(chunks.every((c) => c.page === 3 && c.content.length <= 500));
});
