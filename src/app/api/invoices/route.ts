import { documentRoutes } from "@/lib/http/document-routes";

const routes = documentRoutes("INVOICE");
export const GET = routes.collection.GET;
export const POST = routes.collection.POST;
