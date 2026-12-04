import { Prisma } from "@prisma/client";

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
type Numeric = number | string | Dec;

export const dec = (v: Numeric | null | undefined) => new D(v ?? 0);
export const round2 = (v: Dec) => v.toDecimalPlaces(2, D.ROUND_HALF_UP);

export type LineInput = { quantity: Numeric; unitPrice: Numeric; discountRate?: Numeric; taxRate?: Numeric };
export type LineTotals = { subtotal: Dec; discount: Dec; tax: Dec; total: Dec };

/** Discount is applied before tax; every intermediate amount is rounded to 2 dp (half-up). */
export function computeLine(line: LineInput): LineTotals {
  const quantity = dec(line.quantity);
  const unitPrice = dec(line.unitPrice);
  const discountRate = dec(line.discountRate);
  const taxRate = dec(line.taxRate);
  if (quantity.lte(0)) throw new RangeError("Quantity must be greater than zero.");
  if (unitPrice.lt(0)) throw new RangeError("Unit price cannot be negative.");
  if (discountRate.lt(0) || discountRate.gt(100) || taxRate.lt(0) || taxRate.gt(100)) throw new RangeError("Rates must be between 0 and 100.");
  const subtotal = round2(quantity.mul(unitPrice));
  const discount = round2(subtotal.mul(discountRate).div(100));
  const tax = round2(subtotal.minus(discount).mul(taxRate).div(100));
  return { subtotal, discount, tax, total: subtotal.minus(discount).plus(tax) };
}

export function computeTotals(lines: LineInput[]) {
  const computed = lines.map(computeLine);
  const sum = (k: keyof LineTotals) => computed.reduce((acc, l) => acc.plus(l[k]), new D(0));
  return { lines: computed, subtotal: sum("subtotal"), discountTotal: sum("discount"), tax: sum("tax"), total: sum("total") };
}

/** Derives an invoice's payment status from its totals. */
export function paymentStatus(total: Dec, paid: Dec): "ISSUED" | "PARTIALLY_PAID" | "PAID" {
  if (paid.gte(total) && total.gt(0)) return "PAID";
  if (paid.gt(0)) return "PARTIALLY_PAID";
  return "ISSUED";
}
