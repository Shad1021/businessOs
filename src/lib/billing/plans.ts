import type { PlanCode } from "@prisma/client";

export type LimitKey = "members" | "customers" | "aiRequests" | "files" | "conversations" | "automationRuns" | "storageMb";
export type PlanDefinition = {
  code: PlanCode;
  name: string;
  description: string;
  monthlyPrice: number;
  currency: string;
  /** null = unlimited */
  limits: Record<LimitKey, number | null>;
  features: { whatsapp: boolean; automations: boolean; documentIntelligence: boolean };
};

export const LIMIT_LABELS: Record<LimitKey, string> = {
  members: "Team members",
  customers: "Customers",
  aiRequests: "AI requests / month",
  files: "Uploaded documents",
  conversations: "Support conversations / month",
  automationRuns: "Automation runs / month",
  storageMb: "Storage (MB)",
};

const DEFAULT_PLANS: Record<PlanCode, PlanDefinition> = {
  FREE: {
    code: "FREE", name: "Free", description: "Run the essentials: customers, quotations, invoices and payments.", monthlyPrice: 0, currency: "UGX",
    limits: { members: 2, customers: 50, aiRequests: 30, files: 10, conversations: 50, automationRuns: 0, storageMb: 100 },
    features: { whatsapp: false, automations: false, documentIntelligence: true },
  },
  STARTER: {
    code: "STARTER", name: "Starter", description: "For solo entrepreneurs who want every customer and shilling in one place.", monthlyPrice: 25_000, currency: "UGX",
    limits: { members: 2, customers: 500, aiRequests: 200, files: 100, conversations: 500, automationRuns: 500, storageMb: 1_024 },
    features: { whatsapp: false, automations: true, documentIntelligence: true },
  },
  // Enum code stays PROFESSIONAL (no migration); shown to customers as "Growth".
  PROFESSIONAL: {
    code: "PROFESSIONAL", name: "Growth", description: "For growing service businesses that sell and follow up on WhatsApp.", monthlyPrice: 65_000, currency: "UGX",
    limits: { members: 8, customers: 5_000, aiRequests: 1_500, files: 1_000, conversations: 5_000, automationRuns: 10_000, storageMb: 5_120 },
    features: { whatsapp: true, automations: true, documentIntelligence: true },
  },
  BUSINESS: {
    code: "BUSINESS", name: "Business", description: "For teams that need more people, automation and reporting.", monthlyPrice: 150_000, currency: "UGX",
    limits: { members: 25, customers: null, aiRequests: 6_000, files: null, conversations: null, automationRuns: null, storageMb: 25_600 },
    features: { whatsapp: true, automations: true, documentIntelligence: true },
  },
};

/** Plans are configurable: PLAN_CONFIG_JSON may override any plan's price, currency or limits. */
export function getPlans(): Record<PlanCode, PlanDefinition> {
  const raw = process.env.PLAN_CONFIG_JSON;
  if (!raw) return DEFAULT_PLANS;
  try {
    const overrides = JSON.parse(raw) as Partial<Record<PlanCode, Partial<PlanDefinition>>>;
    const merged = { ...DEFAULT_PLANS };
    for (const code of Object.keys(overrides) as PlanCode[]) {
      const o = overrides[code];
      if (!o || !merged[code]) continue;
      merged[code] = { ...merged[code], ...o, limits: { ...merged[code].limits, ...(o.limits ?? {}) }, features: { ...merged[code].features, ...(o.features ?? {}) } };
    }
    return merged;
  } catch {
    console.error("PLAN_CONFIG_JSON is not valid JSON; using default plans.");
    return DEFAULT_PLANS;
  }
}

export const PLAN_ORDER: PlanCode[] = ["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"];
