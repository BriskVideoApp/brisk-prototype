import { productionStudioConnection } from "@/backend/production-studio-config";
import { googleStudioPreviewEnabled } from "@/backend/google-studio-preview-config";
import { httpTestEnvironment } from "@/backend/http-test-api";
import { createStockPreviewApi } from "@/backend/magnific-stock";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  const production = productionStudioConnection();
  return createStockPreviewApi(production ?? httpTestEnvironment(), {
    enabled: Boolean(production) || googleStudioPreviewEnabled(),
    getKey: () => process.env.BRISK_MAGNIFIC_API_KEY ?? "",
  })(request);
}
