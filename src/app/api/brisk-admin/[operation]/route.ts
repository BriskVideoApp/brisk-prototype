import { briskAdminConfig, createBriskAdminApi } from "@/backend/brisk-admin-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ operation: string }> }) {
  const { operation } = await context.params;
  return createBriskAdminApi(briskAdminConfig())(request, operation);
}
