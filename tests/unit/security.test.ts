import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { can, canManageRole } from "../../src/lib/auth/permissions";
import { toCsv } from "../../src/lib/csv";
import { detectFileKind, safeFileName } from "../../src/lib/files/validate";
import { verifySignature } from "../../src/lib/whatsapp/service";
import { decryptSecret, encryptSecret } from "../../src/lib/crypto";
import { hashToken, generateToken } from "../../src/lib/auth/tokens";
import { pdfSafe } from "../../src/lib/pdf/document";

test("role permissions", () => {
  assert.equal(can("STAFF", "payments.record"), false);
  assert.equal(can("STAFF", "customers.write"), true);
  assert.equal(can("MANAGER", "payments.record"), true);
  assert.equal(can("MANAGER", "members.manage"), false);
  assert.equal(can("ADMIN", "billing.manage"), false);
  assert.equal(can("OWNER", "billing.manage"), true);
});

test("admins cannot grant or remove owner/admin roles", () => {
  assert.equal(canManageRole("ADMIN", "OWNER"), false);
  assert.equal(canManageRole("ADMIN", "ADMIN"), false);
  assert.equal(canManageRole("ADMIN", "MANAGER"), true);
  assert.equal(canManageRole("MANAGER", "STAFF"), false);
  assert.equal(canManageRole("OWNER", "OWNER"), true);
});

test("CSV export neutralises spreadsheet formulas and quotes correctly", () => {
  const csv = toCsv(["a", "b"], [["=HYPERLINK(\"x\")", "-5"], ["+cmd", "x,y"], ["@SUM(A1)", 'say "hi"']]);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /,-5\r\n/);
  assert.match(csv, /'\+cmd/);
  assert.match(csv, /"x,y"/);
  assert.match(csv, /'@SUM/);
  assert.match(csv, /"say ""hi"""/);
});

test("uploads are identified by content, not extension; macros rejected", () => {
  assert.equal(detectFileKind(Buffer.from("%PDF-1.7\n..."), "x.pdf"), "pdf");
  assert.equal(detectFileKind(Buffer.from("%PDF-1.7\n..."), "looks.txt"), "pdf");
  assert.equal(detectFileKind(Buffer.from("MZ\x90\x00binary"), "invoice.pdf"), null);
  assert.equal(detectFileKind(Buffer.from([0x50, 0x4b, 0x03, 0x04, ...Buffer.from("word/document.xml vbaProject.bin")]), "a.docx"), null);
  assert.equal(detectFileKind(Buffer.from("name,amount\nA,1"), "data.csv"), "csv");
  assert.equal(detectFileKind(Buffer.from("<script>alert(1)</script>"), "page.html"), null);
  assert.equal(safeFileName('../../etc/passwd"\r\n.pdf'), ".._.._etc_passwd___.pdf");
});

test("WhatsApp webhook signatures are verified with the app secret", () => {
  const body = JSON.stringify({ entry: [] });
  const sig = `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`;
  assert.equal(verifySignature(body, sig, "app-secret"), true);
  assert.equal(verifySignature(body + " ", sig, "app-secret"), false);
  assert.equal(verifySignature(body, sig, "other-secret"), false);
  assert.equal(verifySignature(body, null, "app-secret"), false);
  assert.equal(verifySignature(body, sig, undefined), false);
});

test("integration secrets round-trip through AES-GCM and detect tampering", () => {
  const enc = encryptSecret("EAAG-token-value");
  assert.notEqual(enc, "EAAG-token-value");
  assert.equal(decryptSecret(enc), "EAAG-token-value");
  const parts = enc.split(".");
  parts[3] = Buffer.from("tampered").toString("base64");
  assert.throws(() => decryptSecret(parts.join(".")));
});

test("tokens are random and stored only as hashes", () => {
  const a = generateToken(), b = generateToken();
  assert.notEqual(a, b);
  assert.ok(a.length >= 40);
  assert.equal(hashToken(a), hashToken(a));
  assert.notEqual(hashToken(a), a);
});

test("PDF text is normalised to the WinAnsi range", () => {
  assert.equal(pdfSafe("“Quote” – ok…"), '"Quote" - ok...');
  assert.equal(pdfSafe("emoji 😀 and 中文"), "emoji ? and ??");
});
