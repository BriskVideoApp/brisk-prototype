import type { DescriptionRewriteRequest } from "@/backend/ask-brisk-rewrite";
import type { BriefDraftBudget } from "@/backend/ask-brisk-draft";

export async function requestPassageRewrite(surface: "brief-rewrite" | "draft-rewrite", getBearer: () => Promise<string | null>,
  request: DescriptionRewriteRequest & { workspaceId?: string; projectId?: string }, signal: AbortSignal): Promise<{ replacement: string; budget: BriefDraftBudget }> {
  const bearer = await getBearer();
  if (!bearer) throw new Error("Sign in to Brisk to edit this text with AI.");
  const response = await fetch(`/api/test/ask-brisk/${surface}`, {
    method: "POST", headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: JSON.stringify(request), signal, mode: "same-origin", redirect: "error", cache: "no-store",
  });
  if (response.status === 409) throw new Error("The Studio’s AI budget is unavailable or too low for another rewrite.");
  if (response.status === 422) throw new Error("Shorten your passage or instruction, then try again.");
  if (!response.ok) throw new Error("Brisk couldn’t rewrite this passage. Try again.");
  const result = await response.json();
  if (typeof result?.replacement !== "string" || !result.replacement.trim() || !result.budget) {
    throw new Error("Brisk didn’t return a replacement. Try again.");
  }
  return result;
}
