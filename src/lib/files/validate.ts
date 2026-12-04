/** Allow-listed upload types, verified by magic bytes — the client-declared MIME type is never trusted. */
export type FileKind = "pdf" | "png" | "jpeg" | "webp" | "docx" | "xlsx" | "csv" | "txt";

export const KIND_MIME: Record<FileKind, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  txt: "text/plain",
};

export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_MB || 15) * 1_048_576;

function startsWith(buf: Buffer, bytes: number[], offset = 0) {
  return bytes.every((b, i) => buf[offset + i] === b);
}

function looksLikeText(buf: Buffer) {
  const sample = buf.subarray(0, 4096);
  for (const byte of sample) if (byte === 0) return false;
  return true;
}

export function detectFileKind(buf: Buffer, fileName: string): FileKind | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf";
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04])) {
    // OOXML zip. Macro-enabled formats (.docm/.xlsm) are rejected by extension and by content type check later.
    const head = buf.subarray(0, Math.min(buf.length, 65536)).toString("latin1");
    if (head.includes("vbaProject.bin")) return null;
    if (ext === "docx" && head.includes("word/")) return "docx";
    if (ext === "xlsx" && head.includes("xl/")) return "xlsx";
    if (head.includes("word/document.xml")) return "docx";
    if (head.includes("xl/workbook.xml")) return "xlsx";
    return null;
  }
  if (looksLikeText(buf)) {
    if (ext === "csv") return "csv";
    if (ext === "txt" || ext === "md") return "txt";
  }
  return null;
}

export function safeFileName(name: string) {
  const cleaned = name.replace(/[\\/\0\r\n"]/g, "_").replace(/[^\w.\- ()]/g, "_").trim();
  return (cleaned || "file").slice(0, 150);
}
