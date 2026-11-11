import { createHttpTestApi, httpTestEnvironment } from "@/backend/http-test-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return createHttpTestApi(httpTestEnvironment())(request);
}
