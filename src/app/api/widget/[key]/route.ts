import { publicRoute } from "@/lib/http/api";
import { resolveWidget } from "@/lib/services/support";

/** Public widget configuration (name and greeting only). */
export const GET = publicRoute(async ({ params }) => {
  const s = await resolveWidget(params.key);
  return { name: s.workspace.name, greeting: s.greeting };
});
