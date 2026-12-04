import { test } from "node:test";
import assert from "node:assert/strict";
import { matches, render, MAX_DEPTH, ACTIONS_FOR_TRIGGER } from "../../src/lib/automation/engine";

test("conditions", () => {
  const data = { source: "Referral", value: 1200000, email: "a@b.c", stage: "Won" };
  assert.equal(matches([{ field: "source", op: "eq", value: "referral" }], data), true);
  assert.equal(matches([{ field: "value", op: "gte", value: 1000000 }], data), true);
  assert.equal(matches([{ field: "value", op: "lt", value: 1000 }], data), false);
  assert.equal(matches([{ field: "phone", op: "exists" }], data), false);
  assert.equal(matches([{ field: "email", op: "contains", value: "@b" }, { field: "stage", op: "neq", value: "Lost" }], data), true);
  assert.equal(matches([], data), true);
});

test("template rendering never evaluates code", () => {
  assert.equal(render("Invoice {{number}} for {{ customer.name }}", { number: "INV-1", customer: { name: "Acme" } }), "Invoice INV-1 for Acme");
  assert.equal(render("{{constructor}}{{__proto__}}{{missing}}", {}), "");
  assert.equal(matches([{ field: "constructor", op: "exists" }], {}), false);
});

test("loop guard depth is bounded and actions are restricted per trigger", () => {
  assert.ok(MAX_DEPTH <= 3);
  assert.equal(ACTIONS_FOR_TRIGGER["product.low_stock"].includes("email_customer"), false);
  assert.equal(ACTIONS_FOR_TRIGGER["quotation.accepted"].includes("create_invoice_from_quotation"), true);
});
