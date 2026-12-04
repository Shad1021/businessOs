import { requirePageWorkspace } from "@/lib/auth/context";
import { DocumentListPage } from "@/components/documents/document-pages";

export const metadata = { title: "Quotations" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requirePageWorkspace();
  return <DocumentListPage ctx={ctx} kind="QUOTATION" sp={await searchParams} />;
}
