import { createTestClient, supabaseSessionPort, TestSessionError, type TestSdkClient } from "./test-session";
import { studioChatActions, studioCutActions, reviewId, reviewRecord } from "./studio-review-actions";
import { withTestRequestDeadline } from "./test-request-deadline";

export type InternalPilotConfig = { origin: string; url: string; publishableKey: string };

export function internalPilotEnvironment(): InternalPilotConfig | null {
  if (process.env.BRISK_INTERNAL_REVIEW_ENABLED !== "true") return null;
  let origin = process.env.BRISK_INTERNAL_REVIEW_ORIGIN ?? "";
  if (origin === "staging-deployment") {
    const host = process.env.VERCEL_URL ?? "";
    const expires = Date.parse(process.env.BRISK_INTERNAL_REVIEW_EXPIRES_AT ?? "");
    if (process.env.VERCEL_TARGET_ENV !== "brisk-internal-staging" || !(expires > Date.now())
      || !/^brisk-prototype-[a-z0-9]+-brisk1\.vercel\.app$/.test(host)) return null;
    origin = `https://${host}`;
  }
  const publishableKey = process.env.BRISK_INTERNAL_SUPABASE_PUBLISHABLE_KEY ?? "";
  if (!/^sb_publishable_[a-z0-9_-]+$/i.test(publishableKey)) return null;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" || parsed.origin !== origin || parsed.hostname.includes("*")) return null;
    return { origin, url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey };
  } catch {
    return null;
  }
}

export function createPilotBrowserClient(config: InternalPilotConfig) {
  if (location.origin !== config.origin) return null;
  return createTestClient({ ...config, enabled: "true" });
}

export function internalPilotSession(client: TestSdkClient, actorId: string, isCurrent: () => boolean, invalidate: () => void) {
  const session = supabaseSessionPort(client);
  function checkCurrent() {
    if (!isCurrent()) throw new TestSessionError("SESSION_CHANGED");
  }
  function requireActor(actor: string | undefined) {
    checkCurrent();
    if (actor !== actorId) {
      invalidate();
      throw new TestSessionError("SESSION_CHANGED");
    }
  }
  async function rpc(command: string, parameters: Record<string, string | number> = {}) {
    checkCurrent();
    return withTestRequestDeadline(async signal => {
      requireActor((await session.getUser())?.id);
      signal.throwIfAborted();
      const result = await session.rpc(command, parameters, signal);
      checkCurrent();
      if (result.error) {
        const code = result.error.code ?? "ACCESS_UNVERIFIED";
        if (code === "42501" || code === "PGRST301" || code === "PGRST302") invalidate();
        throw new TestSessionError(code);
      }
      return reviewRecord(result.data);
    });
  }
  return { async open() {
    const data = await rpc("read_internal_review_pilot");
    const projectId = reviewId(data.project_id);
    const cutId = reviewId(data.cut_id);
    const { project_name: name, project_code: code, version_number: version, duration_ms: durationMs } = data;
    if (typeof name !== "string" || !name.trim() || typeof code !== "string" || !code.trim()
      || typeof version !== "number" || !Number.isSafeInteger(version) || version < 1
      || typeof durationMs !== "number" || !Number.isSafeInteger(durationMs) || durationMs < 1 || durationMs > 2147483647) {
      throw new Error("Invalid Studio review target.");
    }
    return {
      name, code, version, projectId, cutId, durationMs,
      chat: studioChatActions(rpc, projectId),
      cut: studioCutActions(rpc, projectId, cutId, durationMs),
      async openCut() {
        return withTestRequestDeadline(async signal => {
          requireActor((await session.getUser())?.id);
          const { data: auth, error } = await client.auth.getSession();
          requireActor(auth.session?.user.id);
          if (error || !auth.session) throw new TestSessionError("ACCESS_UNVERIFIED");
          signal.throwIfAborted();
          const response = await fetch(`/api/internal-review/projects/${projectId}/cuts/${cutId}/playback`, {
            headers: { Authorization: `Bearer ${auth.session.access_token}` },
            credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store", signal,
          });
          checkCurrent();
          if (response.status === 401 || response.status === 403) invalidate();
          if (!response.ok) throw new Error("Playback is unavailable.");
          const reply = reviewRecord(await response.json());
          checkCurrent();
          if (reply.cutId !== cutId || typeof reply.url !== "string" || reply.url.length > 2048
            || typeof reply.expiresAt !== "string") throw new Error("Invalid playback response.");
          const url = new URL(reply.url);
          const expires = Date.parse(reply.expiresAt);
          if (url.origin !== "https://stream.mux.com" || url.username || url.password || url.hash
            || !/^\/[a-z0-9_-]{8,128}\/(360p|highest)\.mp4$/i.test(url.pathname)
            || url.searchParams.size !== 1 || !url.searchParams.get("token")
            || !Number.isFinite(expires) || expires <= Date.now() || expires > Date.now() + 660000) {
            throw new Error("Invalid playback response.");
          }
          return { url: url.href, expiresAt: reply.expiresAt };
        });
      },
    };
  } };
}

export type InternalPilotProject = Awaited<ReturnType<ReturnType<typeof internalPilotSession>["open"]>>;
