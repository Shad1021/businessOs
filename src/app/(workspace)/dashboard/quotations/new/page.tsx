import { requirePageWorkspace } from "@/lib/auth/context";
import { editorData } from "@/lib/services/document-editor-data";
import { PageHeader } from "@/components/ui/page-header";
import { DocumentEditor } from "@/components/documents/document-editor";

export const metadata = { title: "New quotation" };

export default async function Page({ searchParams }: { searchParams: Promise<{ customerId?: string }> }) {
  const ctx = await requirePageWorkspace("documents.write");
  const data = await editorData(ctx.workspaceId);
  const { customerId } = await searchParams;
  return (
    <>
      <PageHeader crumbs={[{ label: "Quotations", href: "/dashboard/quotations" }, { label: "New" }]} title="New quotation" />
      <DocumentEditor kind="QUOTATION" customers={data.customers} products={data.products} defaults={{ ...data.defaults, validityDays: 30 }} initial={customerId && data.customers.some((c) => c.id === customerId) ? { customerId } : undefined} />
    </>
  );
}
