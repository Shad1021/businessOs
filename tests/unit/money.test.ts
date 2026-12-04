import { test } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { computeLine, computeTotals, paymentStatus } from "../../src/lib/money";
import { formatMoney } from "../../src/lib/format";

test("line totals apply discount before tax with half-up rounding", () => {
  const l = computeLine({ quantity: 2, unitPrice: 250000, discountRate: 10, taxRate: 18 });
  assert.equal(l.subtotal.toString(), "500000");
  assert.equal(l.discount.toString(), "50000");
  assert.equal(l.tax.toString(), "81000");
  assert.equal(l.total.toString(), "531000");
  const r = computeLine({ quantity: 3, unitPrice: "0.335", taxRate: 0 });
  assert.equal(r.total.toString(), "1.01");
});

test("document totals sum the lines exactly (no float drift)", () => {
  const t = computeTotals([{ quantity: 0.1, unitPrice: 0.2 }, { quantity: 3, unitPrice: 33.33, taxRate: 18 }]);
  assert.equal(t.subtotal.toString(), "100.01");
  assert.equal(t.tax.toString(), "18");
  assert.equal(t.total.toString(), "118.01");
});

test("invalid lines are rejected", () => {
  assert.throws(() => computeLine({ quantity: 0, unitPrice: 10 }));
  assert.throws(() => computeLine({ quantity: 1, unitPrice: -1 }));
  assert.throws(() => computeLine({ quantity: 1, unitPrice: 1, taxRate: 101 }));
});

test("payment status transitions", () => {
  const D = Prisma.Decimal;
  assert.equal(paymentStatus(new D(100), new D(0)), "ISSUED");
  assert.equal(paymentStatus(new D(100), new D(40)), "PARTIALLY_PAID");
  assert.equal(paymentStatus(new D(100), new D(100)), "PAID");
});

test("UGX is formatted without decimals, USD with two", () => {
  assert.equal(formatMoney(1250000, "UGX"), "UGX 1,250,000");
  assert.equal(formatMoney(12.5, "USD"), "USD 12.50");
});
