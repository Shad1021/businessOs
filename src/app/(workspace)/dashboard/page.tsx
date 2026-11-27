import { redirect } from "next/navigation";
import { db } from "@/lib/db/prisma";
import { requireWorkspace } from "@/lib/auth/workspace";
import SignOutButton from "@/components/sign-out-button";
export default async function Dashboard() {
  const { workspaceId } = await requireWorkspace();
  const workspace = await db.workspace.findUnique({ where: { id: workspaceId }, select: { name: true, currency: true } });
  if (!workspace) redirect("/onboarding");
  const [customers, leads, documents, conversations] = await Promise.all([
    db.customer.count({ where: { workspaceId } }), db.lead.count({ where: { workspaceId, status: { notIn: ["WON", "LOST"] } } }),
    db.businessDocument.count({ where: { workspaceId, type: "INVOICE", status: { notIn: ["PAID", "VOID"] } } }),
    db.conversation.count({ where: { workspaceId, status: "OPEN" } }),
  ]);
  return <main className="min-h-screen p-6 md:p-10"><div className="mx-auto max-w-6xl"><header className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-sm font-semibold text-emerald-800">BUSINESS OS WORKSPACE</p><h1 className="mt-2 text-3xl font-semibold">{workspace.name}</h1><p className="mt-1 text-sm text-slate-500">Your business overview · {workspace.currency}</p></div><SignOutButton /></header><section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[["Customers",customers],["Active leads",leads],["Unpaid invoices",documents],["Open conversations",conversations]].map(([label,value])=><article key={label} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-3xl font-semibold">{value}</p></article>)}</section><section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6"><h2 className="text-lg font-semibold">Your workspace is ready</h2><p className="mt-2 text-sm leading-6 text-slate-600">Authentication and workspace isolation are now connected. Next we'll build the CRM so you can add customers, track leads and manage follow-ups.</p></section></div></main>;
}
