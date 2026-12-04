import { z } from "zod";

export const KNOWLEDGE_KINDS = ["DESCRIPTION", "FAQ", "POLICY", "PRODUCT", "SERVICE", "HOURS", "CONTACT", "OTHER"] as const;
export const knowledgeSchema = z.object({
  kind: z.enum(KNOWLEDGE_KINDS),
  title: z.string().trim().min(2).max(200),
  content: z.string().trim().min(2).max(10_000),
});
