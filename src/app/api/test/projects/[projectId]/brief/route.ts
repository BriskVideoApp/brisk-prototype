import { createHttpTestApi, httpTestEnvironment } from "@/backend/http-test-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ projectId: string }> };
export async function GET(request: Request, context: Context) {
  return createHttpTestApi(httpTestEnvironment())(request, (await context.params).projectId);
}
export async function PUT(request: Request, context: Context) {
  return createHttpTestApi(httpTestEnvironment())(request, (await context.params).projectId);
}
