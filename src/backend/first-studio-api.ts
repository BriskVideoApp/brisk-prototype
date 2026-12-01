import { studioConnectionReady, type TestConnectionConfig } from "./connected-test-workflow";
import { maxStudioNameLength, parseFirstStudio, validStudioName } from "./first-studio";
import { createScopedBearerSessionPort, HttpError, readTestJsonBody } from "./http-test-api";
import { parseStudioOnboardingProfile, parseStudioOnboardingState, studioOnboardingFinish,
  studioOnboardingRead, studioOnboardingSave, studioOnboardingTools, studioOnboardingWebsite } from "./studio-onboarding";
import { withTestRequestDeadline } from "./test-request-deadline";
import type { TestSessionPort } from "./test-session";
import { normaliseStudioWebsite } from "@/data/studio-website-profiles";

const headers = { "Cache-Control": "private, no-store", "Vary": "Authorization, Origin" };
const toolName = "create_first_studio";
const saveOwnerName = "save_studio_owner_name";
const readOwnerName = "read_studio_owner_name";
const protocolVersion = "2025-11-25";
const setupBodyLimit = 384 * 1024;
const tool = {
  name: toolName,
  description: "Create the signed-in user's first Brisk Studio with the provided name. Repeated calls return the Studio already created by this action.",
  inputSchema: { type: "object", properties: { name: { type: "string", minLength: 1, maxLength: maxStudioNameLength } },
    required: ["name"], additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};
const ownerNameTool = {
  ...tool,
  name: saveOwnerName,
  description: "Save the signed-in user's own display name during Studio onboarding. Use the name the person explicitly provides.",
};

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function onboardingPort(config: TestConnectionConfig, token: string) {
  return createScopedBearerSessionPort(config.url!, config.publishableKey!, token,
    command => [toolName, "read_first_studio", readOwnerName, saveOwnerName,
      studioOnboardingRead, studioOnboardingSave, studioOnboardingFinish].includes(command));
}

/** REST and MCP authenticate here and run the same fixed command as the caller. */
export function createFirstStudioApi(config: TestConnectionConfig, enabled: boolean,
  makePort: (config: TestConnectionConfig, token: string) => TestSessionPort = onboardingPort,
  ownerNameEnabled = false, fullFlowEnabled = false) {
  async function authenticate(request: Request) {
    const url = new URL(request.url);
    if (!enabled || !studioConnectionReady(config, url.origin)) throw new HttpError(503, "SIGNUP_UNAVAILABLE");
    const origin = request.headers.get("origin");
    if ((origin !== null && origin !== url.origin) || request.headers.get("sec-fetch-site") === "cross-site") {
      throw new HttpError(403, "ORIGIN_DENIED");
    }
    if (url.search) throw new HttpError(400, "INVALID_REQUEST");
    const token = /^Bearer ([A-Za-z0-9._~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) throw new HttpError(401, "AUTH_REQUIRED");
    const port = makePort(config, token);
    if (!await withTestRequestDeadline(() => port.getUser())) throw new HttpError(401, "AUTH_REQUIRED");
    return port;
  }

  function inputName(input: unknown, errorCode: string) {
    const args = object(input);
    const name = validStudioName(args?.name);
    if (!name || !args || Object.keys(args).length !== 1) throw new HttpError(422, errorCode);
    return name;
  }

  async function run(port: TestSessionPort, input?: unknown) {
    const create = input !== undefined;
    const result = await withTestRequestDeadline(signal => port.rpc(create ? toolName : "read_first_studio",
      create ? { p_name: inputName(input, "INVALID_STUDIO_NAME") } : {}, signal));
    if (result.error?.code === "42501") throw new HttpError(403, "STUDIO_ACCESS_DENIED");
    if (result.error?.code === "22023") throw new HttpError(422, "INVALID_STUDIO_NAME");
    if (result.error) throw new HttpError(503, "STUDIO_UNCONFIRMED");
    const studio = parseFirstStudio(result.data);
    if (create && !studio) throw new HttpError(503, "STUDIO_UNCONFIRMED");
    return studio;
  }

  async function runOwnerName(port: TestSessionPort, input?: unknown) {
    const save = input !== undefined;
    const result = await withTestRequestDeadline(signal => port.rpc(save ? saveOwnerName : readOwnerName,
      save ? { p_name: inputName(input, "INVALID_OWNER_NAME") } : {}, signal));
    if (result.error?.code === "42501") throw new HttpError(403, "STUDIO_ACCESS_DENIED");
    if (result.error?.code === "22023") throw new HttpError(422, "INVALID_OWNER_NAME");
    if (result.error?.code === "23505") throw new HttpError(409, "OWNER_NAME_ALREADY_SAVED");
    const confirmed = object(result.data)?.confirmed;
    if (result.error || typeof confirmed !== "boolean" || (save && !confirmed)) throw new HttpError(503, "OWNER_NAME_UNCONFIRMED");
    return { confirmed };
  }

  async function runSetup(port: TestSessionPort, action: unknown, input?: unknown) {
    if (!fullFlowEnabled) throw new HttpError(503, "ONBOARDING_UNAVAILABLE");
    let args: Record<string, unknown> = {};
    if (action === studioOnboardingSave) {
      const profile = parseStudioOnboardingProfile(input);
      if (!profile) throw new HttpError(422, "INVALID_STUDIO_PROFILE");
      args = { p_profile: profile };
    } else if (action === studioOnboardingFinish) {
      const requested = object(input);
      args = { p_client_name: requested && Object.keys(requested).length === 1 && requested.name === null
        ? null : inputName(input, "INVALID_CLIENT_NAME") };
    } else if (action !== studioOnboardingRead) {
      throw new HttpError(400, "INVALID_REQUEST");
    }
    const result = await withTestRequestDeadline(signal => port.rpc(action, args, signal));
    if (result.error?.code === "42501") throw new HttpError(403, "STUDIO_ACCESS_DENIED");
    if (result.error?.code === "22023") throw new HttpError(422, "INVALID_STUDIO_PROFILE");
    if (result.error?.code === "23505" || result.error?.code === "40001") throw new HttpError(409, "ONBOARDING_CONFLICT");
    if (result.error) throw new HttpError(503, "ONBOARDING_UNCONFIRMED");
    if (action === studioOnboardingRead && result.data === null) return null;
    const setup = parseStudioOnboardingState(result.data);
    if (!setup) throw new HttpError(503, "ONBOARDING_UNCONFIRMED");
    return setup;
  }

  function failure(error: unknown) {
    const status = error instanceof HttpError ? error.status : 503;
    const code = error instanceof HttpError ? error.code : "STUDIO_UNCONFIRMED";
    return Response.json({ error: { code } }, { status, headers });
  }

  return {
    async http(request: Request) {
      try {
        const port = await authenticate(request);
        if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED");
        const data = await run(port, request.method === "POST" ? await readTestJsonBody(request, 2048) : undefined);
        return Response.json({ data }, { headers });
      } catch (error) { return failure(error); }
    },
    async ownerName(request: Request) {
      try {
        if (!ownerNameEnabled) throw new HttpError(503, "OWNER_NAME_UNAVAILABLE");
        const port = await authenticate(request);
        if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED");
        const data = await runOwnerName(port, request.method === "POST" ? await readTestJsonBody(request, 2048) : undefined);
        return Response.json({ data }, { headers });
      } catch (error) { return failure(error); }
    },
    async setup(request: Request) {
      try {
        if (!fullFlowEnabled) throw new HttpError(503, "ONBOARDING_UNAVAILABLE");
        const port = await authenticate(request);
        if (request.method === "GET") return Response.json({ data: await runSetup(port, studioOnboardingRead) }, { headers });
        if (request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED");
        const body = await readTestJsonBody(request, setupBodyLimit);
        if (Object.keys(body).length !== 2) throw new HttpError(400, "INVALID_REQUEST");
        if (body.action === studioOnboardingWebsite) {
          const input = object(body.input);
          const url = typeof input?.website === "string" && input.website.length <= 2048
            ? normaliseStudioWebsite(input.website) : null;
          if (!url || !input || Object.keys(input).length !== 1) throw new HttpError(422, "INVALID_STUDIO_WEBSITE");
          const state = await runSetup(port, studioOnboardingRead);
          if (state?.finished) throw new HttpError(403, "STUDIO_ACCESS_DENIED");
          const { importStudioWebsite } = await import("./studio-website-import");
          return Response.json({ data: await importStudioWebsite(url) }, { headers });
        }
        if (body.action !== studioOnboardingSave && body.action !== studioOnboardingFinish) {
          throw new HttpError(400, "INVALID_REQUEST");
        }
        return Response.json({ data: await runSetup(port, body.action, body.input) }, { headers });
      } catch (error) { return failure(error); }
    },
    async mcp(request: Request) {
      try {
        const port = await authenticate(request);
        if (request.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED");
        const version = request.headers.get("mcp-protocol-version");
        if (version && version !== protocolVersion && version !== "2025-06-18") throw new HttpError(400, "UNSUPPORTED_PROTOCOL");
        const message = await readTestJsonBody(request, fullFlowEnabled ? setupBodyLimit : 8192);
        const id = message.id;
        const respond = (payload: object) => Response.json({ jsonrpc: "2.0", id: id ?? null, ...payload }, { headers });
        const rpcError = (code: number, message: string) => respond({ error: { code, message } });
        if (message.jsonrpc !== "2.0" || typeof message.method !== "string"
          || (id !== undefined && typeof id !== "string" && typeof id !== "number")) return rpcError(-32600, "Invalid request");
        if (id === undefined) return new Response(null, { status: 202, headers });
        const params = object(message.params);
        if (message.method === "initialize") return respond({ result: {
          protocolVersion: params?.protocolVersion === "2025-06-18" ? "2025-06-18" : protocolVersion,
          capabilities: { tools: {} }, serverInfo: { name: "brisk-studio-onboarding", version: "1.0.0" },
        } });
        if (message.method === "ping") return respond({ result: {} });
        if (message.method === "tools/list") return respond({ result: { tools: [
          tool, ...(ownerNameEnabled ? [ownerNameTool] : []), ...(fullFlowEnabled ? studioOnboardingTools : []),
        ] } });
        if (message.method !== "tools/call") return rpcError(-32601, "Method not found");
        const saveName = ownerNameEnabled && params?.name === saveOwnerName;
        const setup = fullFlowEnabled && (params?.name === studioOnboardingSave || params?.name === studioOnboardingFinish);
        if (!setup && !saveName && params?.name !== toolName) return rpcError(-32602, "Unknown tool");
        try {
          const result = setup ? await runSetup(port, params?.name, params?.arguments)
            : await (saveName ? runOwnerName : run)(port, params?.arguments ?? null);
          return respond({ result: { structuredContent: result, content: [{ type: "text", text: JSON.stringify(result) }] } });
        } catch (error) {
          const detail = error instanceof HttpError ? error.code : "STUDIO_UNCONFIRMED";
          return respond({ result: { isError: true, content: [{ type: "text", text: detail }] } });
        }
      } catch (error) { return failure(error); }
    },
  };
}
