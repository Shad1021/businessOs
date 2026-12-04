import { requirePageWorkspace } from "@/lib/auth/context";
import { DocumentDetailPage } from "@/components/documents/document-pages";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageWorkspace();
  return <DocumentDetailPage ctx={ctx} kind="QUOTATION" id={(await params).id} />;
}
