import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { editorData } from "@/lib/services/document-editor-data";
import { PageHeader } from "@/components/ui/page-header";
import { DocumentEditor } from "@/components/documents/document-editor";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageWorkspace("documents.write");
  const { id } = await params;
  const doc = await db.businessDocument.findFirst({ where: { id, workspaceId: ctx.workspaceId, type: "QUOTATION" }, include: { lineItems: { orderBy: { position: "asc" } } } });
  if (!doc) notFound();
  if (doc.status !== "DRAFT") redirect(`/dashboard/quotations/${id}`);
  const data = await editorData(ctx.workspaceId);
  return (
    <>
      <PageHeader crumbs={[{ label: "Quotations", href: "/dashboard/quotations" }, { label: "Edit draft" }]} title="Edit draft quotation" />
      <DocumentEditor kind="QUOTATION" customers={data.customers} products={data.products} defaults={data.defaults} initial={{
        id: doc.id, customerId: doc.customerId ?? undefined, title: doc.title, currency: doc.currency, issueDate: doc.issueDate.toISOString(), dueDate: doc.dueDate?.toISOString() ?? null, notes: doc.notes, terms: doc.terms,
        lines: doc.lineItems.map((l) => ({ productId: l.productId, description: l.description, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice), discountRate: Number(l.discountRate), taxRate: Number(l.taxRate) })),
      }} />
    </>
  );
}
