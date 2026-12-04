import { documentRoutes } from "@/lib/http/document-routes";

const routes = documentRoutes("INVOICE");
export const GET = routes.item.GET;
export const PUT = routes.item.PUT;
export const DELETE = routes.item.DELETE;
