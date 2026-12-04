import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Search } from "lucide-react";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { can } from "@/lib/auth/permissions";
import { METHOD_LABEL, PAYMENT_METHODS } from "@/lib/services/payments";
import { formatDate, formatMoney } from "@/lib/format";
import { EmptyState, PageHeader, Pagination } from "@/components/ui/page-header";
import { FilterForm } from "@/components/ui/filter-form";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/ui/action-button";
import { RecordPaymentButton } from "@/components/documents/payment-form";

export const metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageWorkspace();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const method = PAYMENT_METHODS.find((m) => m === sp.method);
  const where: Prisma.PaymentWhereInput = {
    workspaceId: ctx.workspaceId,
    ...(method ? { method } : {}),
    ...(sp.status === "VOIDED" ? { status: "VOIDED" } : sp.status === "all" ? {} : { status: "RECORDED" }),
    ...(sp.search ? { OR: [{ receiptNumber: { contains: sp.search, mode: "insensitive" } }, { reference: { contains: sp.search, mode: "insensitive" } }, { customer: { name: { contains: sp.search, mode: "insensitive" } } }] } : {}),
  };
  const canRecord = can(ctx.role, "payments.record");
  const [payments, total, openInvoices, customers] = await Promise.all([
    db.payment.findMany({ where, orderBy: { paidAt: "desc" }, skip: (page - 1) * 25, take: 25, include: { customer: { select: { id: true, name: true, email: true } }, invoice: { select: { id: true, number: true } } } }),
    db.payment.count({ where }),
    canRecord ? db.businessDocument.findMany({ where: { workspaceId: ctx.workspaceId, type: "INVOICE", status: { in: ["ISSUED", "SENT", "PARTIALLY_PAID", "OVERDUE"] } }, orderBy: { issueDate: "desc" }, take: 300, select: { id: true, number: true, customerName: true, total: true, amountPaid: true, currency: true } }) : [],
    canRecord ? db.customer.findMany({ where: { workspaceId: ctx.workspaceId, archivedAt: null }, orderBy: { name: "asc" }, take: 2000, select: { id: true, name: true } }) : [],
  ]);
  const recordButton = canRecord ? <RecordPaymentButton currency={ctx.workspace.currency} customers={customers} invoices={openInvoices.map((i) => ({ id: i.id, number: i.number, customerName: i.customerName, balance: Number(i.total.minus(i.amountPaid)), currency: i.currency }))} /> : null;

  return (
    <>
      <PageHeader title="Payments & receipts" description="Money received from customers. Each payment generates a numbered receipt." actions={recordButton} />
      <section className="card">
        <FilterForm>
          <label className="search-field"><Search size={14} /><input type="search" name="search" defaultValue={sp.search ?? ""} placeholder="Receipt, reference or customer" aria-label="Search payments" /></label>
          <select name="method" className="select" defaultValue={method ?? ""} aria-label="Method"><option value="">All methods</option>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select>
          <select name="status" className="select" defaultValue={sp.status ?? ""} aria-label="Status"><option value="">Recorded</option><option value="VOIDED">Voided</option><option value="all">All</option></select>
        </FilterForm>
        {payments.length === 0 ? (
          <EmptyState title="No payments recorded" action={recordButton}>When a customer pays — cash, mobile money or bank — record it here or from the invoice.</EmptyState>
        ) : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Receipt</th><th>Customer</th><th>Date</th><th>Method</th><th>Invoice</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{payments.map((p) => (
              <tr key={p.id}>
                <td><strong className="cell-title">{p.receiptNumber}</strong>{p.reference && <span className="cell-sub">Ref {p.reference}</span>}{p.status === "VOIDED" && <StatusBadge status="VOIDED" />}</td>
                <td>{p.customer ? <Link href={`/dashboard/customers/${p.customer.id}`}>{p.customer.name}</Link> : "—"}</td>
                <td className="muted nowrap">{formatDate(p.paidAt)}</td>
                <td>{METHOD_LABEL[p.method]}</td>
                <td>{p.invoice ? <Link href={`/dashboard/invoices/${p.invoice.id}`}>{p.invoice.number}</Link> : "—"}</td>
                <td className="num">{formatMoney(p.amount, p.currency)}</td>
                <td className="num"><span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                  <a className="btn btn-sm btn-ghost" href={`/api/payments/${p.id}/receipt`}>Receipt</a>
                  {p.customer?.email && p.status === "RECORDED" && canRecord && <ActionButton url={`/api/payments/${p.id}/email`} className="btn btn-sm btn-ghost" success="Receipt email queued.">Email</ActionButton>}
                </span></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pagination page={page} pages={Math.ceil(total / 25)} total={total} basePath="/dashboard/payments" params={sp} noun="payments" />
      </section>
    </>
  );
}
