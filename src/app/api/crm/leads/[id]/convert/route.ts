import { workspaceRoute } from "@/lib/http/api";
import { convertLead } from "@/lib/services/leads";

export const POST = workspaceRoute("customers.write", async ({ ctx, params }) => convertLead(ctx, params.id));
