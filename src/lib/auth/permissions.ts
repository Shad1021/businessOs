import type { WorkspaceRole } from "@prisma/client";

const ALL: WorkspaceRole[] = ["OWNER", "ADMIN", "MANAGER", "STAFF"];
const MANAGERS: WorkspaceRole[] = ["OWNER", "ADMIN", "MANAGER"];
const ADMINS: WorkspaceRole[] = ["OWNER", "ADMIN"];
const OWNER: WorkspaceRole[] = ["OWNER"];

export const PERMISSIONS = {
  "workspace.view": ALL,
  "workspace.manage": ADMINS,
  "members.manage": ADMINS,
  "billing.manage": OWNER,
  "customers.write": ALL,
  "customers.archive": MANAGERS,
  "leads.write": ALL,
  "pipeline.manage": MANAGERS,
  "products.write": MANAGERS,
  "documents.write": ALL,
  "documents.cancel": MANAGERS,
  "payments.record": MANAGERS,
  "payments.void": ADMINS,
  "expenses.write": ALL,
  "expenses.approve": MANAGERS,
  "finance.view": MANAGERS,
  "reports.view": MANAGERS,
  "support.reply": ALL,
  "support.manage": ADMINS,
  "files.write": ALL,
  "files.delete": MANAGERS,
  "tasks.write": ALL,
  "ai.use": ALL,
  "automations.manage": ADMINS,
  "integrations.manage": ADMINS,
  "audit.view": ADMINS,
} as const satisfies Record<string, WorkspaceRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: WorkspaceRole, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly WorkspaceRole[]).includes(role);
}

const RANK: Record<WorkspaceRole, number> = { OWNER: 4, ADMIN: 3, MANAGER: 2, STAFF: 1 };

/** Whether `actor` may assign/remove/change a member who has `target` role, or grant `target`. */
export function canManageRole(actor: WorkspaceRole, target: WorkspaceRole): boolean {
  if (actor === "OWNER") return true;
  if (actor === "ADMIN") return RANK[target] < RANK.ADMIN;
  return false;
}

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  OWNER: "Owner",
  ADMIN: "Administrator",
  MANAGER: "Manager",
  STAFF: "Staff",
};
