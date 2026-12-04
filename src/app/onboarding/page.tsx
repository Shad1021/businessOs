import { redirect } from "next/navigation";
import { db } from "@/lib/db/prisma";
import { getSession } from "@/lib/auth/session";
import { AuthShell } from "@/components/auth/auth-shell";
import { OnboardingForm } from "./form";

export const metadata = { title: "Set up your workspace" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const additional = (await searchParams).new === "1";
  if (!additional && (await db.workspaceMember.findFirst({ where: { userId: session.userId }, select: { id: true } }))) redirect("/dashboard");
  return (
    <AuthShell>
      <h1>{additional ? "Create another workspace" : "Set up your workspace"}</h1>
      <p>These details appear on your documents and reports. You can change them later in Settings.</p>
      <OnboardingForm additional={additional} />
    </AuthShell>
  );
}
