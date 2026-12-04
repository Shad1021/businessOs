import { documentRoutes } from "@/lib/http/document-routes";

const routes = documentRoutes("QUOTATION");
export const GET = routes.item.GET;
export const PUT = routes.item.PUT;
export const DELETE = routes.item.DELETE;
