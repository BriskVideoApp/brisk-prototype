// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { TestSessionPort } from "./test-session";
import { createAskBriskDraftApi } from "./ask-brisk-draft-api";
import { readBriefWebSources } from "./brief-web-sources";
import { productionStudioDatabase, productionStudioOrigin } from "./production-studio-config";
import { applyBriefDraftSuggestion, draftBriefTool, parseBriefDraftResult, parseBriefDraftSuggestion } from "./ask-brisk-draft";
import { scriptBriefContext } from "@/data/script-brief-context";
import { createInitialBriefFields, parseVoiceoverValue, serialiseVoiceoverValue } from "@/data/brief";
import { briskReplyStyle } from "@/data/studio-ai-playbook";

const origin = "https://ask-brisk.example.test";
const config = { enabled: "true", url: "https://ujfxeoyfpobxvvhdxqnu.supabase.co", publishableKey: "sb_publishable_fixture",
  deploymentMode: "public-synthetic-test", publicTestOrigin: origin };
const budgetId = "10000000-0000-0000-0000-000000000001";
const notes = "An informative TikTok explainer about a fictional energy project. Reuse our footage, no voiceover. Ask viewers to subscribe.";
const draft = {
  logline: "A short film about an energy project.", workingTitle: "Synthetic energy", description: "A short fictional explainer.",
  purpose: "Explain energy use.", audience: "", videoType: "Explainer", platform: "TikTok",
  feeling: "Informative", callToAction: "Subscribe", liveFootage: "Use existing", voiceover: "No",
};

const followUps = [
  { field: "audience", question: "Who are you trying to reach with this explainer?" },
  { field: "deadline", question: "Is this for a particular launch date?" },
];
const referenceImage = "data:image/jpeg;base64,/9j/2Q==";

function harness(enabled = true, allowed = true, amount = 10_000_000_000, turn: object = {},
  options?: { production?: boolean; productionAssistant?: boolean; readSources?: typeof readBriefWebSources; getMagnificKey?: () => string }) {
  let remaining = amount;
  const holds = new Map<string, number>();
  const rpc = vi.fn(async (command: string, params: Record<string, unknown>): Promise<Awaited<ReturnType<TestSessionPort["rpc"]>>> => {
    if (!allowed) return { data: null, error: { code: "42501" } };
    const id = String(params.p_request_id);
    const estimate = Number(params.p_estimate_nano_usd);
    if (command === "reserve_ask_brisk_budget" || params.p_action === "reserve") {
      if (estimate > remaining) return { data: null, error: null };
      remaining -= estimate;
      holds.set(id, estimate);
    }
    if (command === "settle_ask_brisk_budget" || params.p_action === "settle") {
      remaining += holds.get(id)! - estimate;
      holds.delete(id);
    }
    return { data: { remaining_nano_usd: remaining }, error: null };
  });
  const fetcher = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) => {
    if (String(url).endsWith("/input_tokens")) return Response.json({ object: "response.input_tokens", input_tokens: 300 });
    return Response.json({ status: "completed", model: "gpt-6.2-sol", service_tier: "default",
      usage: { input_tokens: 300, output_tokens: 100, total_tokens: 400,
        input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 } },
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ ...draft, followUps, ...turn }) }] }],
    });
  });
  const getServerKey = vi.fn(() => "synthetic_brisk_key");
  const connection = options?.production
    ? { ...config, url: productionStudioDatabase, publicTestOrigin: productionStudioOrigin, deploymentMode: "production" } : config;
  const api = createAskBriskDraftApi(connection, { enabled, budgetId, getServerKey, fetcher, ...options,
    makePort: (_url, _key, token) => ({ getUser: async () => token === "fixture" ? { id: "studio-fixture" } : null, rpc, onIdentityChange: () => () => {} }) });
  return { api, fetcher, rpc, getServerKey };
}

function request(body: object, token = "fixture", production = false) {
  const url = production ? productionStudioOrigin + "/api/studio/brief-draft" : origin + "/api/test/ask-brisk/brief-draft";
  return new Request(url, { method: "POST", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token } });
}

it("gives the model the original link and complete article, including the final paragraph", async () => {
  const page = "https://example.test/article?edition=au#comments";
  const privatePage = "https://example.test/private";
  const article = "The team is launching free, captioned training videos for volunteer surf lifesavers. ".repeat(120)
    + "\nThe last section sets 15 June as the booking deadline.";
  const readSources = vi.fn<typeof readBriefWebSources>().mockResolvedValue([
    { href: page, text: article, title: "Training launch" }, { href: privatePage, text: null },
  ]);
  const h = harness(true, true, undefined, {}, { production: true, readSources });
  h.fetcher.mockResolvedValueOnce(Response.json({ object: "response.input_tokens", input_tokens: 12_000 }));
  const project = { workspaceId: budgetId, projectId: "test-project" };
  const result = await h.api(request({ ...project, notes: "", sourceLinks: [page, privatePage] }, "fixture", true));
  expect(result.status).toBe(200);
  expect(h.rpc).toHaveBeenCalledWith("studio_brief_ai_budget", {
    p_studio: project.workspaceId, p_project: project.projectId, p_action: "read",
  }, expect.any(AbortSignal));
  for (const call of h.fetcher.mock.calls) {
    const input = JSON.parse(JSON.parse(String(call[1]?.body)).input);
    expect(input.attachedArticles).toEqual([{ href: page, text: article, title: "Training launch" }]);
    expect(input.unreadablePageCount).toBe(1);
  }
  expect(h.rpc).toHaveBeenCalledWith("studio_brief_ai_budget", expect.objectContaining({
    p_action: "reserve", p_estimate_nano_usd: 44_264_000,
  }), expect.any(AbortSignal));
  expect(await result.json()).toMatchObject({
    sources: [{ label: "Training launch", href: page }], unreadableLinks: [privatePage],
  });
});

it("reports a source that exceeds the model's window without sending an abbreviated draft request", async () => {
  const page = "https://example.test/article";
  const readSources = vi.fn<typeof readBriefWebSources>().mockResolvedValue([{ href: page, title: "Long article", text: "Article text" }]);
  const h = harness(true, true, undefined, {}, { readSources });
  h.fetcher.mockResolvedValueOnce(Response.json({ object: "response.input_tokens", input_tokens: 922_001 }));
  const result = await h.api(request({ notes: "", sourceLinks: [page] }));
  expect(result.status).toBe(422);
  expect(await result.json()).toEqual({ error: { code: "BRIEF_SOURCE_TOO_LONG" } });
  expect(h.fetcher).toHaveBeenCalledTimes(1);
  expect(h.rpc).toHaveBeenCalledTimes(1);
});

it("reserves the provider's long-context rate before generating from a long article", async () => {
  const page = "https://example.test/article";
  const readSources = vi.fn<typeof readBriefWebSources>().mockResolvedValue([{ href: page, title: "Long article", text: "Article text" }]);
  const h = harness(true, true, undefined, {}, { readSources });
  h.fetcher.mockResolvedValueOnce(Response.json({ object: "response.input_tokens", input_tokens: 300_000 }));
  expect((await h.api(request({ notes: "", sourceLinks: [page] }))).status).toBe(200);
  expect(h.rpc).toHaveBeenCalledWith("reserve_ask_brisk_budget", expect.objectContaining({
    p_estimate_nano_usd: 1_666_896_000,
  }), expect.any(AbortSignal));
});

it("checks Studio project access before fetching links and skips OpenAI for an unreadable link alone", async () => {
  const page = "https://example.test/private";
  const readSources = vi.fn<typeof readBriefWebSources>().mockResolvedValue([{ href: page, text: null }]);
  const allowed = harness(true, true, undefined, {}, { production: true, readSources });
  const denied = harness(true, false, undefined, {}, { production: true, readSources });
  const input = { workspaceId: budgetId, projectId: "test-project", notes: "", sourceLinks: [page] };
  expect((await denied.api(request(input, "fixture", true))).status).toBe(403);
  expect(readSources).not.toHaveBeenCalled();
  const response = await allowed.api(request(input, "fixture", true));
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ error: { code: "BRIEF_SOURCE_UNREADABLE" } });
  expect(allowed.fetcher).not.toHaveBeenCalled();
  expect(denied.fetcher).not.toHaveBeenCalled();
});

it("keeps the Brief open when an unreadable link leaves the model with a question and no draft", async () => {
  const link = "https://example.test/published-page";
  const readSources = vi.fn<typeof readBriefWebSources>().mockResolvedValue([{ href: link, text: null }]);
  const question = { field: "description", question: "What is the video about?" };
  const h = harness(true, true, undefined, { logline: "", description: "", followUps: [question] }, { readSources });
  const response = await h.api(request({ notes: "About this video here", sourceLinks: [link] }));
  expect(response.status).toBe(200);
  const provider = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(JSON.parse(provider.input).unreadablePageCount).toBe(1);
  expect(provider.instructions).toContain("The user did attach links.");
  expect(provider.input).not.toContain(link);
  const payload = await response.json();
  expect(parseBriefDraftResult(payload)).toMatchObject({
    data: null, followUps: [question], sources: [], unreadableLinks: [link],
  });
  expect(parseBriefDraftResult({ ...payload, data: {}, followUps: [question] })).toBeNull();
  expect(parseBriefDraftResult({ ...payload, followUps: [] })).toBeNull();
});

it("asks about the video subject if there is neither a draft nor a usable question", async () => {
  const h = harness(true, true, undefined, { logline: "", description: "", followUps: [] });
  const response = await h.api(request({ notes: "This video" }));
  expect(response.status).toBe(200);
  expect(parseBriefDraftResult(await response.json())).toMatchObject({
    data: null, followUps: [{ field: "description", question: "What’s the main thing this video should be about?" }],
  });
});

it("uses the same model request and validated draft for the Brief screen and MCP", async () => {
  const ui = harness();
  const mcp = harness();
  const fromUi = await (await ui.api(request({ notes }))).json();
  const fromMcp = await (await mcp.api(request({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: draftBriefTool, arguments: { notes } } }), "mcp")).json();
  expect(fromUi.data).toEqual(draft);
  expect(fromUi.followUps).toEqual(followUps);
  expect(fromUi.referenceAnalysed).toBe(false);
  expect(fromMcp.result.structuredContent).toEqual(fromUi);
  expect(fromUi.budget).toEqual({ model: "gpt-6.2-sol", estimatedNanoUsd: 1_760_000, remainingNanoUsd: 9_998_240_000 });
  expect(ui.rpc).toHaveBeenCalledWith("reserve_ask_brisk_budget", {
    p_budget_id: budgetId, p_request_id: expect.any(String), p_estimate_nano_usd: 12_089_000,
  }, expect.any(AbortSignal));
  expect(ui.fetcher.mock.calls[1][1]?.body).toEqual(mcp.fetcher.mock.calls[1][1]?.body);
  const body = JSON.parse(String(ui.fetcher.mock.calls[1][1]?.body));
  expect(body).toMatchObject({ input: notes, store: false, max_output_tokens: 1024 });
  const countRequest = JSON.parse(String(ui.fetcher.mock.calls[0][1]?.body));
  expect(countRequest.instructions).toEqual(body.instructions);
  expect(body.instructions.split(briskReplyStyle)).toHaveLength(2);
  expect(body).not.toHaveProperty("tools");
  expect(body.text.format.schema.required).toEqual(expect.arrayContaining(["videoType", "platform", "callToAction"]));
  expect(body.text.format.schema.properties.platform.enum).toContain("TikTok");
  const second = await (await ui.api(request({ notes }))).json();
  expect(second.budget.remainingNanoUsd).toBe(9_996_480_000);
});

it("limits draft video types to the Studio list and keeps custom names with commas", async () => {
  const h = harness();
  const videoTypeOptions = ["Documentary", "People, Places"];
  const response = await h.api(request({ notes, videoTypeOptions }));
  const parsed = await response.json();
  expect(parsed.data.videoType).toBe("");
  const body = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(body.text.format.schema.properties.videoType.description).toContain(JSON.stringify(videoTypeOptions));

  const result = parseBriefDraftResult({ ...parsed, data: { ...parsed.data, videoType: "people, places, Documentary" } }, videoTypeOptions);
  expect(result?.data?.videoType).toBe("People, Places, Documentary");
  expect(applyBriefDraftSuggestion(result!.data!, undefined, undefined, videoTypeOptions).fields.videoType.value)
    .toBe("People, Places, Documentary");
});

it("stops spending when the budget cannot cover another request, retaining a hold after an uncertain response", async () => {
  const h = harness(true, true, 12_100_000);
  h.fetcher.mockImplementationOnce(async () => Response.json({ object: "response.input_tokens", input_tokens: 300 }));
  h.fetcher.mockRejectedValueOnce(new Error("network interrupted"));
  expect((await h.api(request({ notes }))).status).toBe(503);
  expect((await h.api(request({ notes }))).status).toBe(409);
  expect(h.fetcher).toHaveBeenCalledTimes(2);
  expect(h.rpc.mock.calls.some(call => call[0] === "settle_ask_brisk_budget")).toBe(false);
});

it("rejects disabled, unauthenticated, denied and invalid requests before any provider or key call", async () => {
  const off = harness(false);
  expect((await off.api(request({ notes }))).status).toBe(503);
  const on = harness();
  expect((await on.api(request({ notes }, "bad"))).status).toBe(401);
  expect((await on.api(request({ notes, actorId: "not-the-caller" }))).status).toBe(422);
  expect((await on.api(request({ notes, referenceImage: "https://example.test/private.jpg" }))).status).toBe(422);
  const denied = harness(true, false);
  expect((await denied.api(request({ notes }))).status).toBe(403);
  for (const h of [off, on, denied]) {
    expect(h.fetcher).not.toHaveBeenCalled();
    expect(h.getServerKey).not.toHaveBeenCalled();
  }
});

it("fills supported Brief fields as guesses and keeps existing edits and exclusions", () => {
  const fields = createInitialBriefFields();
  fields.workingTitle.value = "Existing title";
  const applied = applyBriefDraftSuggestion(draft, fields);
  expect(applied.fields.workingTitle.value).toBe("Existing title");
  expect(applied.fields.description).toMatchObject({ value: draft.description, source: "ai_inferred", confidence: "guess" });
  expect(applied.fields.videoType).toMatchObject({ value: "Explainer", source: "ai_inferred", confidence: "guess" });
  expect(applied.fields.platform.value).toBe("TikTok");
  expect(applied.fields.feeling.value).toBe("Informative");
  expect(applied.fields.callToAction.value).toBe("Subscribe");
  expect(applied.fields.liveFootage.value).toBe("Use existing");
  expect(applied.fields.voiceover.value).toBe("No");
  expect(applied.fields.deadline).toBe(fields.deadline);
  expect(applied.fields.audience).toBe(fields.audience);
  const excluded = applyBriefDraftSuggestion(draft, fields, {
    excludedFieldIds: ["voiceover"],
    excludedOptionValues: { videoType: ["Explainer"] },
  });
  expect(excluded.fields.videoType).toBe(fields.videoType);
  expect(excluded.fields.voiceover).toBe(fields.voiceover);
});

it("keeps only valid dropdown options when parsing a draft", () => {
  expect(parseBriefDraftSuggestion({ ...draft, videoType: "made up, documentary, Documentary, Explainer, Animation",
    platform: "unknown platform", liveFootage: "Use existing, Shoot new" })).toMatchObject({
    videoType: "Documentary, Explainer", platform: "", liveFootage: "Use existing, Shoot new",
  });
});

it("uses optional reference frames and known Brief answers through the same budgeted operation", async () => {
  const h = harness();
  const payload = await (await h.api(request({ notes, currentBrief: { audience: "Regional customers" }, referenceImage }))).json();
  expect(payload.referenceAnalysed).toBe(true);
  expect(payload.followUps).toEqual([followUps[1]]);
  const counted = JSON.parse(String(h.fetcher.mock.calls[0][1]?.body));
  const generated = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(generated.input).toEqual(counted.input);
  expect(generated.input[0].content).toEqual([
    { type: "input_text", text: expect.stringContaining("Regional customers") },
    { type: "input_image", detail: "low", image_url: referenceImage },
  ]);
});

it("can refine earlier AI guesses and preserves confirmed fields", () => {
  const fields = createInitialBriefFields();
  fields.videoType = { ...fields.videoType, value: "Brand Film", confidence: "guess", source: "ai_inferred" };
  fields.platform = { ...fields.platform, value: "LinkedIn", confidence: "confident", source: "ai_inferred" };
  const applied = applyBriefDraftSuggestion(draft, fields);
  expect(applied.fields.videoType.value).toBe("Explainer");
  expect(applied.fields.platform.value).toBe("LinkedIn");
});

it("carries the unanswered decision forward even when the model supplies a draft guess and no follow-ups", async () => {
  const action = { field: "callToAction", question: "What would you like them to do after watching?" };
  const pendingQuestions = [followUps[0], action];
  const h = harness(true, true, 10_000_000_000, {
    audience: "Cat lovers", answeredFields: ["audience"], followUps: [], acknowledgement: "The film is for cat lovers.",
  });
  const partial = await (await h.api(request({ notes: "User: Cat lovers.", pendingQuestions }))).json();
  expect(partial.followUps).toEqual([action]);
  expect(parseBriefDraftResult(partial)?.acknowledgement).toBe("The film is for cat lovers.");
  const deferred = harness(true, true, 10_000_000_000, { deferredFields: ["callToAction"] });
  const ready = await (await deferred.api(request({ notes: "User: I’m not sure yet.", pendingQuestions: partial.followUps }))).json();
  expect(ready.followUps).toEqual([]);
  expect(ready.data.callToAction).toBe("");
  const previous = createInitialBriefFields();
  previous.callToAction = { ...previous.callToAction, value: "Subscribe", confidence: "guess", source: "ai_inferred" };
  const parsed = parseBriefDraftResult(ready)!;
  expect(applyBriefDraftSuggestion(parsed.data!, previous, undefined, undefined, parsed.deferredFields).fields.callToAction.value).toBe("");
  previous.callToAction.source = "manual_edit";
  expect(applyBriefDraftSuggestion(parsed.data!, previous, undefined, undefined, parsed.deferredFields).fields.callToAction.value).toBe("Subscribe");
});

it("continues a source-led interview after audience, and carries the chosen angle, points and message to Script", async () => {
  const source = "https://example.test/election";
  const readSources = vi.fn<typeof readBriefWebSources>().mockResolvedValue([
    { href: source, title: "The new parliament", text: "A party becomes the official opposition. The new role brings responsibilities and resources." },
  ]);
  const audience = { field: "audience", question: "Who should this speak to first?" };
  const angle = { field: "theme", question: "Should we focus on what the opposition role changes, or on how the party got there?" };
  const points = { field: "keyPoints", question: "Which changes should the video explain first?" };
  const takeaway = { field: "keyMessage", question: "What do you want supporters to take away from the story?" };
  const input = { clarify: true, sourceLinks: [source] };
  const remaining = async (turn: object, notes: string, pendingQuestions: unknown[]) => {
    const h = harness(true, true, undefined, turn, { readSources });
    const result = await h.api(request({ ...input, notes, pendingQuestions }));
    expect(result.status).toBe(200);
    return parseBriefDraftResult(await result.json())!;
  };
  const afterAudience = await remaining({
    answeredFields: ["audience"], followUps: [angle],
  }, "User: Party supporters.", [audience]);
  expect(afterAudience.data).toBeNull();
  expect(afterAudience.followUps[0]).toEqual(angle);

  const afterAngle = await remaining({
    answeredFields: ["audience", "theme"], followUps: [points],
  }, "User: Party supporters.\nUser: What the role changes.", afterAudience.followUps);
  expect(afterAngle.data).toBeNull();
  expect(afterAngle.followUps[0]).toEqual(points);

  const afterPoints = await remaining({
    answeredFields: ["audience", "theme", "keyPoints"], followUps: [takeaway],
  }, "User: Party supporters.\nUser: What the role changes.\nUser: Extra staff and the duties of the opposition.", afterAngle.followUps);
  expect(afterPoints.data).toBeNull();
  expect(afterPoints.followUps).toEqual([takeaway]);

  const description = "Explain the new opposition role to supporters and why it increases accountability.\n\nKey points\nExtra staff\nOpposition duties";
  const complete = await remaining({
    audience: "Party supporters", description, answeredFields: ["audience", "theme", "keyPoints", "keyMessage"], followUps: [],
  }, "User: Party supporters.\nUser: What the role changes.\nUser: Extra staff and the duties of the opposition.\nUser: The role increases accountability.", afterPoints.followUps);
  expect(complete.followUps).toEqual([]);
  expect(complete.data?.description).toBe(description);
  const script = JSON.parse(scriptBriefContext(applyBriefDraftSuggestion(complete.data!)));
  expect(script.fields).toContainEqual(expect.objectContaining({ value: description }));
});

it("asks about a missing story decision even when the provider skips it", async () => {
  const h = harness(true, true, undefined, { answeredFields: ["audience"], followUps: [] });
  const result = await h.api(request({ clarify: true, notes: "An explainer for supporters." }));
  expect(parseBriefDraftResult(await result.json())).toMatchObject({
    data: null, followUps: [{ field: "theme" }, { field: "keyPoints" }],
  });
});

it("accepts choices supplied up front and deferrals without making the user repeat them", async () => {
  const h = harness(true, true, undefined, { answeredFields: ["theme", "keyMessage"], deferredFields: ["keyPoints"], followUps: [] });
  const result = await h.api(request({
    clarify: true, notes: "Tell it from the volunteers’ perspective. We want viewers to see why the training matters. I’ll decide the key points later.\n" + notes.repeat(35),
  }));
  expect(result.status).toBe(200);
  expect(parseBriefDraftResult(await result.json())).toMatchObject({ data: expect.any(Object), followUps: [], deferredFields: ["keyPoints"] });
});

it("passes the current project's creative preferences as user context without granting actions", async () => {
  const h = harness();
  const studioGuidance = "Start with a customer's own words.";
  const projectName = "Workshop film";
  expect((await h.api(request({ notes, studioGuidance, projectName }))).status).toBe(200);
  const provider = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(JSON.parse(provider.input)).toEqual({ stage: "Brief", conversation: notes, studioGuidance, projectName });
  expect(provider.instructions).toContain("Project decisions take precedence");
  expect(provider.instructions).not.toContain(studioGuidance);
  expect(provider.instructions).toContain("capture only its underlying message in the description");
  expect(provider.tools).toBeUndefined();
  const oversized = harness();
  expect((await oversized.api(request({ notes, studioGuidance: "a".repeat(6001) }))).status).toBe(422);
  expect(oversized.fetcher).not.toHaveBeenCalled();
});

const stageTurn = {
  workspaceId: budgetId, projectId: "test-film", projectName: "Test film", prompt: "Suggest an opening",
  stage: "script", history: [], studioGuidance: "Use a real moment.", records: [{ label: "Working Brief", text: "An interview for local residents." }],
};

const stockTurn = { ...stageTurn, stockRowId: "budget", prompt: "Now can you find me some stock footage to help with this?",
  records: [{ label: "Script V1", text: JSON.stringify({ rows: [
    { id: "intro", words: "An opening line.", visuals: "The city at dawn." },
    { id: "budget", words: "The team reviews the budget.", visuals: "People comparing documents at a table." },
  ] }) }] };
const stockAccess = { user_id: "studio-fixture", studio_memberships: [{ studio_id: budgetId, access_level: "studio_staff" }] };

it("redraws one Script sketch for its row after verifying Studio and project access", async () => {
  const original = { caption: "A clock on the wall", silhouette: "", lines: "M10 10L20 20" };
  const replacement = { caption: "A close view of a wristwatch", silhouette: "", lines: "M15 15L25 25" };
  const payload = { ...stageTurn, prompt: "Draw a close-up of a wristwatch",
    sketchEdit: { rowId: "opening", frame: original, words: "Time is short.", visuals: "Show a clock." } };
  const h = harness(true, true, undefined, { ...replacement, rowId: "other-row" });
  const allowed = { data: { revision: 0 }, error: null };
  const missing = { data: null, error: { code: "42501" } };
  function authorize(fixture: ReturnType<typeof harness>, reply: typeof allowed | typeof missing) {
    fixture.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null })
      .mockResolvedValueOnce({ data: stockAccess, error: null }).mockResolvedValueOnce(reply);
  }
  authorize(h, allowed);
  const result = await h.api(request(payload), "stage");
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ sketch: { ...replacement, rowId: "opening" } });
  const sent = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(sent.text.format.name).toBe("brisk_script_sketch");
  expect(JSON.parse(sent.input)).toMatchObject({ instruction: payload.prompt, words: "Time is short.", sketch: original });
  expect(h.rpc).toHaveBeenCalledWith("read_work_script", { p_studio: budgetId, p_project: stageTurn.projectId }, expect.any(AbortSignal));

  const denied = harness();
  authorize(denied, missing);
  expect((await denied.api(request(payload), "stage")).status).toBe(403);
  expect(denied.fetcher).not.toHaveBeenCalled();
});

it("searches Magnific for a verified Script row and returns a clip reference without downloading it", async () => {
  const h = harness(true, true, undefined, { rowId: "budget", query: "people comparing documents at a table", answer: "" },
    { getMagnificKey: () => "fixture-magnific" });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  const openAi = h.fetcher.getMockImplementation()!;
  const url = "https://www.magnific.com/free-video/reading-documents_70000";
  const preview = "https://v4.cdnpk.net/stock/reading-preview.mp4";
  h.fetcher.mockImplementation(async (destination, init) => {
    const target = new URL(String(destination));
    if (target.hostname !== "api.magnific.com") return openAi(destination, init);
    expect(new Headers(init?.headers).get("x-magnific-api-key")).toBe("fixture-magnific");
    expect(init?.redirect).toBe("error");
    if (target.pathname === "/v1/videos") {
      expect(target.searchParams.get("term")).toBe("people comparing documents at a table");
      expect(target.searchParams.get("filters[category]")).toBe("footage");
      return Response.json({ data: [{ id: 70000 }, { id: 9, is_ai_generated: true }] });
    }
    expect(target.pathname).toBe("/v1/videos/70000");
    return Response.json({ data: { id: 70000, name: "Reading documents", url, previews: [{ url: preview }], item_subtype: "footage" } });
  });
  const result = await h.api(request(stockTurn), "stage");
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ draft: "", stock: { rowId: "budget", rowNumber: 2, clips: [
    { id: 70000, title: "Reading documents", url, preview },
  ] } });
  const payload = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(JSON.parse(payload.input).rows).toEqual([{ id: "budget", rowNumber: 2, words: "The team reviews the budget.", visuals: "People comparing documents at a table." }]);
  expect(h.fetcher).toHaveBeenCalledTimes(4);
});

it("requires the Studio role and a configured key before requesting stock suggestions", async () => {
  const denied = harness(true, true, undefined, {}, { getMagnificKey: () => "fixture-magnific" });
  const missing = harness();
  for (const h of [denied, missing]) h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  denied.rpc.mockResolvedValueOnce({ data: { ...stockAccess, studio_memberships: [] }, error: null });
  missing.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  expect((await denied.api(request(stockTurn), "stage")).status).toBe(403);
  const unconfigured = await missing.api(request(stockTurn), "stage");
  expect(await unconfigured.json()).toMatchObject({ answer: expect.stringContaining("API key"), draft: "" });
  expect(denied.fetcher).not.toHaveBeenCalled();
  expect(missing.fetcher).not.toHaveBeenCalled();
});

it("uses short footage feedback to search Magnific again for the same row and skips clips already shown", async () => {
  const query = "Victoria Parliament House Melbourne exterior";
  const h = harness(true, true, undefined, { rowId: "budget", query, answer: "" }, { getMagnificKey: () => "fixture-magnific" });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  const openAi = h.fetcher.getMockImplementation()!;
  h.fetcher.mockImplementation(async (destination, init) => {
    const target = new URL(String(destination));
    if (target.hostname !== "api.magnific.com") return openAi(destination, init);
    expect(target.pathname).toBe("/v1/videos");
    expect(target.searchParams.get("term")).toBe(query);
    return Response.json({ data: [
      { id: 70000 },
      { id: 70001, name: "Parliament in Victoria", url: "https://www.magnific.com/free-video/parliament_70001",
        previews: [{ url: "https://v4.cdnpk.net/stock/parliament.mp4" }] },
    ] });
  });
  const prompt = "Find something about Victoria";
  const previousQuery = "government building";
  const result = await h.api(request({ ...stockTurn, prompt, stockFollowUp: { query: previousQuery, clipIds: [70000] } }), "stage");
  expect(result.status).toBe(200);
  const response = await result.json();
  expect(response).toMatchObject({ draft: "", stockSearch: true, stock: { rowId: "budget", query } });
  expect(response.stock.clips.map((clip: { id: number }) => clip.id)).toEqual([70001]);
  const payload = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(JSON.parse(payload.input)).toMatchObject({ prompt, previousQuery, rows: [{ id: "budget" }] });
  expect(h.fetcher).toHaveBeenCalledTimes(3);
});

it("does not search for a row outside the requested stock search context", async () => {
  const h = harness(true, true, undefined, { rowId: "intro", query: "city at dawn" }, { getMagnificKey: () => "fixture-magnific" });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  const result = await h.api(request(stockTurn), "stage");
  expect(await result.json()).toMatchObject({ draft: "", answer: expect.stringContaining("row") });
  expect(h.fetcher).toHaveBeenCalledTimes(2);
});

it("returns only insertable words on the first Script draft, using an available Brief even with an unread reference", async () => {
  const words = "The new role brings more scrutiny. It could change how decisions are questioned.";
  const h = harness(true, true, undefined, { draft: words });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: { user_id: "studio-fixture", studio_memberships: [{ studio_id: budgetId, access_level: "studio_staff" }] }, error: null });
  const records = [{ label: "Working Brief", text: "Explain how the role brings more responsibilities. Article reference, contents unavailable." }];
  const response = await h.api(request({ ...stageTurn, records, firstScriptDraft: true }), "stage");
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ answer: "", draft: words, scriptCopy: true, sourceLabels: [] });
  const body = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(JSON.parse(body.input).sources).toEqual(records);
  expect(body.text.format.schema.required).toEqual(["draft"]);
  expect(body.instructions).toContain("Use the Brief's supported facts");
  expect(body.instructions).toContain(briskReplyStyle);
});

it("asks for a subject only when the words-first response has no usable draft", async () => {
  const h = harness(true, true, undefined, { draft: "" });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: { user_id: "studio-fixture", studio_memberships: [{ studio_id: budgetId, access_level: "studio_staff" }] }, error: null });
  const response = await h.api(request({ ...stageTurn, records: [], firstScriptDraft: true }), "stage");
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ error: { code: "SCRIPT_DRAFT_EMPTY" } });
});

it.each(["script", "storyboard", "shoot", "edit", "masters"])("drafts for %s using permitted context and the shared budget", async stage => {
  const h = harness(true, true, 10_000_000_000, { answer: "Try this.", draft: "Open on a resident.", sources: [0, 99] });
  h.rpc.mockImplementationOnce(async () => ({ data: { remaining_nano_usd: 10_000_000_000 }, error: null }));
  h.rpc.mockResolvedValueOnce({ data: { user_id: "studio-fixture", studio_memberships: [{ studio_id: budgetId, access_level: "studio_staff" }] }, error: null });
  const response = await h.api(request({ ...stageTurn, stage }), "stage");
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ answer: "Try this.", draft: "Open on a resident.", sourceLabels: ["Working Brief"] });
  const body = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(JSON.parse(body.input)).toMatchObject({ stage, studioGuidance: stageTurn.studioGuidance, sources: stageTurn.records });
  if (stage === "script") expect(body.instructions).toContain("Develop the creative concept from the Brief");
  expect(body).not.toHaveProperty("tools");
  expect(h.rpc.mock.calls.map(([rpc]) => rpc)).toEqual(["read_ask_brisk_budget", "read_session_access", "reserve_ask_brisk_budget", "settle_ask_brisk_budget"]);
});

it("keeps reference names and user notes distinct from source contents", () => {
  const fields = createInitialBriefFields();
  fields.referenceVideos.value = JSON.stringify([{ id: "1", title: "Style sample", source: "example.mov", duration: "2 mins", tags: ["mock tag"] }]);
  const messages = [{ id: "note", role: "client" as const, body: "The audience already knows the issue.", createdAt: "Now",
    attachments: [{ id: "2", kind: "link" as const, label: "Source article", source: "https://example.org/article?private=1" }] }];
  const context = JSON.parse(scriptBriefContext({ fields, messages }));
  expect(context.references).toEqual([
    { label: "Source article", kind: "link", contentsAvailable: false },
    { label: "Style sample", kind: "reference_video", contentsAvailable: false },
  ]);
  expect(context.userNotesWithAttachments).toEqual([messages[0].body]);
  const excluded = JSON.parse(scriptBriefContext({ fields, messages, excludedFieldIds: ["referenceVideos"] }));
  expect(excluded.references).toEqual([]);
  expect(excluded.userNotesWithAttachments).toEqual([]);
});

it("keeps legacy voiceover choices and supplies the new voice direction to Script", () => {
  const older = parseVoiceoverValue("Yes|Female voiceover|Kai");
  expect(older).toEqual({ choice: "Yes", gender: "Female", tone: "", age: "" });
  expect(parseVoiceoverValue("No, or we'll do our own").choice).toBe("We'll do our own");

  const preferences = { ...older, tone: "Warm | direct", age: "30s or 40s" };
  const fields = createInitialBriefFields();
  fields.voiceover.value = serialiseVoiceoverValue(preferences);
  expect(parseVoiceoverValue(fields.voiceover.value)).toEqual(preferences);
  expect(serialiseVoiceoverValue({ ...preferences, choice: "No" })).toBe("No");
  const context = JSON.parse(scriptBriefContext({ fields }));
  expect(context.fields).toContainEqual(expect.objectContaining({
    label: fields.voiceover.label, value: "Yes · Female voice · Warm | direct · Age range 30s or 40s",
  }));
});

it("returns picture panels without directing notes or a replace-words action", async () => {
  const frame = { caption: "A cat curled on a cushion", silhouette: "M30 60 Q70 15 105 60 Z", lines: "M15 68 L140 68" };
  const h = harness(true, true, 10_000_000_000, { answer: "Hold for two seconds.", draft: "One note per line.", scriptCopy: true, storyboardFrames: [frame], sources: [0] });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: { user_id: "studio-fixture", studio_memberships: [{ studio_id: budgetId, access_level: "studio_staff" }] }, error: null });
  const response = await h.api(request({ ...stageTurn, prompt: "Show the storyboard." }), "stage");
  expect(await response.json()).toMatchObject({ answer: "Storyboard", storyboardFrames: [frame], draft: "", scriptCopy: false });
  const payload = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(payload.text.format.schema.required).toContain("storyboardFrames");
});

it("keeps written visual descriptions separate from sketches and Script words", async () => {
  const answer = "Here are the visual descriptions.";
  const draft = "1: A cat curled on a cushion";
  const prompt = "There are double up descriptions in the visuals cloumm. Can you clean it up";
  const h = harness(true, true, 10_000_000_000, { answer, draft, scriptCopy: false, replaceVisuals: true, storyboardFrames: [], sources: [0] });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: { user_id: "studio-fixture", studio_memberships: [{ studio_id: budgetId, access_level: "studio_staff" }] }, error: null });
  const response = await h.api(request({ ...stageTurn, prompt }), "stage");
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result).toMatchObject({ answer, draft, scriptCopy: false, replaceVisuals: true });
  expect(result.storyboardFrames).toBeUndefined();
  const payload = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(payload.instructions).toContain("Handle this request as a Visuals column edit");
  expect(payload.text.format.schema.required).toContain("replaceVisuals");
});

it("does not expose an insert action if a visual cleanup is returned as Script words or sketches", async () => {
  const frame = { caption: "A cat on a cushion", silhouette: "M30 60 Q70 15 105 60 Z", lines: "" };
  const h = harness(true, true, 10_000_000_000, { answer: "Here is a rewrite.", draft: "The cat curled up.", scriptCopy: true,
    replaceVisuals: false, storyboardFrames: [frame], sources: [] });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: { user_id: "studio-fixture", studio_memberships: [{ studio_id: budgetId, access_level: "studio_staff" }] }, error: null });
  const response = await h.api(request({ ...stageTurn, prompt: "Clean up the Visuals column." }), "stage");
  const output = await response.json();
  expect(output).toMatchObject({ draft: "", scriptCopy: false });
  expect(output.storyboardFrames).toBeUndefined();
});

it("withholds an editable script during clarification and carries the question into the next turn", async () => {
  const question = "Could you paste the article passage, or shall I use the Brief alone?";
  const history = [{ role: "user", text: "Write a first draft." }, { role: "assistant", text: question }];
  for (const clarifying of [true, false]) {
    const h = harness(true, true, 10_000_000_000, { answer: clarifying ? question : "I’ll use the Brief.", draft: "Opening line.",
      needsClarification: clarifying, scriptCopy: true, visualDirection: "Shall we use observational footage?", sources: [0] });
    h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
    h.rpc.mockResolvedValueOnce({ data: { user_id: "studio-fixture", studio_memberships: [{ studio_id: budgetId, access_level: "studio_staff" }] }, error: null });
    const input = { ...stageTurn, prompt: clarifying ? history[0].text : "Use the Brief alone.", history: clarifying ? [] : history };
    const response = await h.api(request(input), "stage");
    const result = await response.json();
    expect(result).toMatchObject({ draft: clarifying ? "" : "Opening line.", scriptCopy: !clarifying });
    expect(result.visualDirection).toBe(clarifying ? undefined : "Shall we use observational footage?");
    const payload = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
    expect(JSON.parse(payload.input)).toMatchObject({ prompt: input.prompt, history: input.history });
    expect(payload.text.format.schema.required).toContain("needsClarification");
  }
});

it.each(["test-film", "41000000-0000-0000-0000-000000000002"])("denies an unverified project or workspace before source retrieval or provider use (%s)", async projectId => {
  const h = harness();
  const result = await h.api(request({ ...stageTurn, projectId }), "stage");
  expect(result.status).toBe(403);
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.rpc.mock.calls.map(([name]) => name)).not.toContain("read_brief_draft");
});

it("uses the authenticated project side and cites the saved Brief revision for a hosted project", async () => {
  const h = harness(true, true, 10_000_000_000, { answer: "Here is a plan.", draft: "", sources: [1] });
  const projectId = "41000000-0000-0000-0000-000000000002";
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: { project_id: projectId, user_id: "studio-fixture", studio_id: budgetId, side: "client", name: "Verified project" }, error: null });
  h.rpc.mockResolvedValueOnce({ data: { project_id: projectId, project_revision: 4, brief: { revision_id: budgetId, revision_number: 2,
    schema_version: 1, content: { logline: "Local interview", fields: createInitialBriefFields() } } }, error: null });
  const response = await h.api(request({ ...stageTurn, projectId }), "stage");
  expect(await response.json()).toMatchObject({ sourceLabels: ["Saved Brief revision 2"] });
  const sent = JSON.parse(JSON.parse(String(h.fetcher.mock.calls[1][1]?.body)).input);
  expect(sent.projectName).toBe("Verified project");
  expect(sent.studioGuidance).toBe("");
});

it("accepts sampled cut frames only for Edit and never sends the video URL to the provider", async () => {
  const h = harness(true, true, 10_000_000_000, { answer: "The four sampled frames show a wide shot.", draft: "", sources: [1] });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: { user_id: "studio-fixture", studio_memberships: [{ studio_id: budgetId, access_level: "studio_staff" }] }, error: null });
  const result = await h.api(request({ ...stageTurn, stage: "edit", referenceImage }), "stage");
  expect(await result.json()).toMatchObject({ sourceLabels: ["Sampled cut frames"] });
  const sent = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(sent.input[0].content[1]).toEqual({ type: "input_image", image_url: referenceImage, detail: "low" });
  const unsafe = harness();
  expect((await unsafe.api(request({ ...stageTurn, stage: "edit", referenceImage: "https://example.test/file" }), "stage")).status).toBe(422);
  expect((await unsafe.api(request({ ...stageTurn, referenceImage }), "stage")).status).toBe(422);
  expect(unsafe.fetcher).not.toHaveBeenCalled();
});

it.each(["brief-rewrite", "draft-rewrite"] as const)("rewrites only the selected passage for %s", async surface => {
  const h = harness(true, true, undefined, { replacement: "New wording." });
  const edit = { before: "Keep this. ", passage: "Change me.", after: " And this.", instruction: "Shorten" };
  expect((await h.api(request({ ...edit, passage: " " }), surface)).status).toBe(422);
  expect(h.fetcher).not.toHaveBeenCalled();
  const result = await h.api(request(edit), surface);
  expect(await result.json()).toMatchObject({ replacement: "New wording.", budget: { model: "gpt-6.2-sol" } });
  const payload = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(JSON.parse(payload.input)).toMatchObject(edit);
  expect(payload.text.format.schema.required).toEqual(["replacement"]);
  expect(payload.instructions).toContain(surface === "brief-rewrite" ? "capture only its underlying message in the description" : "including script row numbers");
});

it("analyses Studio video frames within the preview allowance and offers editable visual features", async () => {
  const studioId = crypto.randomUUID();
  const feature = { aspect: "Visual style", note: "Use warm colours against a neutral background." };
  const h = harness(true, true, undefined, { features: [feature, feature, {aspect: "Music", note: "Unobserved audio"}] });
  h.rpc.mockResolvedValueOnce({data: {user_id: "studio-fixture", studio_memberships: [{studio_id: studioId, access_level: "studio_staff"}]}, error: null});
  const response = await h.api(request({studioId, referenceImage}), "reference-analysis");
  expect(response.status).toBe(200);
  expect((await response.json()).features).toEqual([feature]);
  expect(JSON.parse(String(h.fetcher.mock.calls[1][1]?.body))).toMatchObject({
    store: false, input: [{role: "user", content: [{type: "input_image", image_url: referenceImage}]}],
  });
  expect(h.rpc.mock.calls.slice(1).map(([command, params]) => [command, params.p_studio, params.p_action])).toEqual(
    ["read", "reserve", "settle"].map(action => ["reference_analysis_budget", studioId, action]));
});

it("checks Studio membership and rejects remote images before spending on video analysis", async () => {
  const studioId = crypto.randomUUID();
  const h = harness();
  for (const [id, level] of [[studioId, "studio_freelancer"], [crypto.randomUUID(), "studio_admin"], [studioId, "client_owner"]]) {
    h.rpc.mockResolvedValueOnce({data: {user_id:"studio-fixture",studio_memberships:[{studio_id:id,access_level:level}]},error:null});
    expect((await h.api(request({studioId, referenceImage}), "reference-analysis")).status).toBe(403);
  }
  expect((await h.api(request({studioId, referenceImage: "https://example.test/image.jpg"}), "reference-analysis")).status).toBe(422);
  expect(h.fetcher).not.toHaveBeenCalled();
});

const studioQuestion = {
  workspaceId:"c123b176-e32d-4897-916d-847a9e5cfca0", prompt:"What needs me today?",
  history:[], hostedProjects:[], records:[{label:"To Do",text:"Two planned videos."}]
};
it("denies Studio questions before exposing any source to the model when the signed-in user is outside this Studio", async () => {
  const h=harness();
  h.rpc.mockImplementation(async command=>({data:command==="read_session_access"
    ? {user_id:"studio-fixture",studio_memberships:[{studio_id:"other",access_level:"studio_admin"}]}
    : {remaining_nano_usd:9e9},error:null}));
  expect((await h.api(request(studioQuestion),"studio")).status).toBe(403);
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.rpc.mock.calls.some(([command])=>command==="reserve_ask_brisk_budget")).toBe(false);
});

it("checks project access against the Studio before retrieving internal messages", async () => {
  const h=harness();
  const projectId="f9787a44-5678-4123-9876-123456789012";
  h.rpc.mockImplementation(async command=>({data:command==="read_project_access"
    ? {studio_id:"another studio",user_id:"studio-fixture",side:"studio",project_id:projectId}
    : command==="read_session_access" ? {user_id:"studio-fixture",studio_memberships:[{studio_id:studioQuestion.workspaceId,access_level:"studio_staff"}]}
    : {remaining_nano_usd:9e9},error:null}));
  expect((await h.api(request({...studioQuestion,hostedProjects:[projectId]}),"studio")).status).toBe(403);
  expect(h.rpc.mock.calls.some(([command])=>command==="read_internal_project_chat")).toBe(false);
  expect(h.fetcher).not.toHaveBeenCalled();
});

it("answers the daily work count from the schedule without a model request or budget charge", async () => {
  const h=harness();
  h.rpc.mockResolvedValue({data:{user_id:"studio-fixture",studio_memberships:[
    {studio_id:studioQuestion.workspaceId,access_level:"studio_staff"}]},error:null});
  const response=await h.api(request({...studioQuestion,prompt:"How many videos do we have to do today?", records:[
    {label:"To Do",text:JSON.stringify({date:"2026-11-29",distinctVideos:2})},
    {label:"Videos",text:JSON.stringify({date:"2026-11-29",finalDeliveriesDue:1})}
  ]}),"studio");
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({answer:expect.stringContaining("2 videos"),sourceLabels:["To Do","Videos"]});
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.rpc.mock.calls.map(([name])=>name)).toEqual(["read_session_access"]);
});

it.each([
  ["teammate@example.test", true, "tom@chopchop.film", 403, 0],
  ["tom@chopchop.film", false, "tom@chopchop.film", 403, 0],
  ["tom@chopchop.film", true, "other@example.test", 403, 1],
  ["tom@chopchop.film", true, "tom@chopchop.film", 200, 2],
] as const)("checks the Brisk actor %s, membership %s and Google account %s before reading mail", async (email, member, mailbox, status, calls) => {
  const google = vi.spyOn(globalThis,"fetch").mockImplementation(async target => {
    const url = new URL(String(target));
    expect(url.hostname).toBe("gmail.googleapis.com");
    return Response.json(url.pathname.endsWith("/profile") ? {emailAddress:mailbox} : {messages:[]});
  });
  try {
    const api = createAskBriskDraftApi(config, {enabled:true,budgetId,getServerKey:() => { throw Error("Unexpected model request"); },
      makePort:() => ({getUser:async()=>({id:"actor",email}), onIdentityChange:()=>()=>{},
        rpc:async () => ({data:{user_id:"actor",studio_memberships:member ? [{studio_id:budgetId,access_level:"studio_staff"}] : []},error:null})})});
    const result = await api(request({action:"searchGmail",workspaceId:budgetId,googleToken:"synthetic-token",query:"subject:launch"}),"studio");
    expect(result.status).toBe(status);
    expect(google).toHaveBeenCalledTimes(calls);
    if (calls) expect(google.mock.calls[0][0]).toMatch(/\/profile$/);
    if (status === 200) expect(await result.json()).toEqual({messages:[]});
  } finally { google.mockRestore(); }
});

it("plans a video draft and looks up distinct stock footage for its first two rows", async () => {
  const rows = [
    { words: "The garden is open.", visuals: "Wide community garden at dawn." },
    { words: "Everyone can lend a hand.", visuals: "Hands planting seedlings." },
  ];
  const stockSearches = [{ row: 1, query: "community garden at dawn" }, { row: 2, query: "planting seedlings" }];
  const h = harness(true, true, undefined, { rows, stockSearches, voiceover: "female" },
    { getMagnificKey: () => "fixture-magnific" });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  h.rpc.mockResolvedValueOnce({ data: { revision: 0, document: null }, error: null });
  h.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  const openAi = h.fetcher.getMockImplementation()!;
  h.fetcher.mockImplementation(async (destination, init) => {
    const address = new URL(String(destination));
    if (address.hostname !== "api.magnific.com") return openAi(destination, init);
    const id = address.searchParams.get("term") === stockSearches[0].query ? 70000 : 70001;
    return Response.json({ data: [{ id, name: "Garden footage", url: `https://www.magnific.com/free-video/garden_${id}`,
      previews: [{ url: "https://v4.cdnpk.net/preview.mp4" }], item_subtype: "footage" }] });
  });
  const reply = await h.api(request({ ...stageTurn, videoDraft: true, prompt: "Make a video draft with two clips and a female voiceover." }), "stage");
  expect(reply.status).toBe(200);
  expect(await reply.json()).toMatchObject({ videoDraft: { rows, stockSearches, voiceover: "female", footage: [
    { row: 1, clip: { id: 70000 } }, { row: 2, clip: { id: 70001 } },
  ] } });
  expect(h.rpc).toHaveBeenCalledWith("read_work_script", { p_studio: stageTurn.workspaceId, p_project: stageTurn.projectId }, expect.any(AbortSignal));
  expect(h.fetcher).toHaveBeenCalledTimes(4);
});

it("checks Script access before dispatching any video draft generation or stock search", async () => {
  const h = harness(true, true, undefined, {}, { getMagnificKey: () => "fixture-magnific" });
  h.rpc.mockResolvedValueOnce({ data: { remaining_nano_usd: 10_000_000_000 }, error: null });
  h.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  h.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
  expect((await h.api(request({ ...stageTurn, videoDraft: true }), "stage")).status).toBe(403);
  expect(h.fetcher).not.toHaveBeenCalled();
});

const chatDraftInput = {
  workspaceId: budgetId, projectId: "fixture-garden", projectName: "Garden Film",
  channel: "external", instruction: "Give the client a quick progress update.",
  thread: true, messages: ["@Brisk, is the script ready?", "The draft is with the client now."],
  stages: "Internal status for the studio",
};

it("returns a client chat draft using shared conversation and read-only project access", async () => {
  const proposedReply = "The script draft is with you now for review.";
  const h = harness(true, true, undefined, { draft: proposedReply });
  h.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  h.rpc.mockResolvedValueOnce({ data: { revision: 0, document: null }, error: null });
  const result = await h.api(request(chatDraftInput), "chat-draft");
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ draft: proposedReply });
  const body = JSON.parse(String(h.fetcher.mock.calls[1][1]?.body));
  expect(JSON.parse(body.input)).toEqual({
    projectName: chatDraftInput.projectName, instruction: chatDraftInput.instruction,
    thread: true, messages: chatDraftInput.messages,
  });
  expect(body.store).toBe(false);
  expect(h.rpc.mock.calls.map(([command]) => command)).toEqual([
    "read_session_access", "read_work_script", "read_ask_brisk_budget", "reserve_ask_brisk_budget", "settle_ask_brisk_budget",
  ]);
});

it("meters Live Chat drafts against the authorised Studio project and never sends the reply", async () => {
  const proposedReply = "The script draft is with you now for review.";
  const h = harness(true, true, undefined, { draft: proposedReply }, { production: true, productionAssistant: true });
  h.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  h.rpc.mockResolvedValueOnce({ data: { revision: 0, document: null }, error: null });
  const result = await h.api(request(chatDraftInput, "fixture", true), "chat-draft");
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ draft: proposedReply });
  expect(h.rpc.mock.calls.map(([command]) => command)).toEqual([
    "read_session_access", "read_work_script", "studio_brief_ai_budget", "studio_brief_ai_budget", "studio_brief_ai_budget",
  ]);
  expect(h.rpc.mock.calls.slice(2).map(([, params]) => [params.p_studio, params.p_project, params.p_action])).toEqual(
    ["read", "reserve", "settle"].map(action => [chatDraftInput.workspaceId, chatDraftInput.projectId, action]));
});

it("uses the Live workspace budget for reference analysis and rejects calls on the Preview hostname", async () => {
  const studioId = crypto.randomUUID();
  const feature = { aspect: "Visual style", note: "Use warm colours against a neutral background." };
  const h = harness(true, true, undefined, { features: [feature] }, { production: true, productionAssistant: true });
  h.rpc.mockResolvedValueOnce({ data: { user_id: "studio-fixture",
    studio_memberships: [{ studio_id: studioId, access_level: "studio_staff" }] }, error: null });
  expect((await h.api(request({ studioId, referenceImage }), "reference-analysis")).status).toBe(503);
  expect(h.fetcher).not.toHaveBeenCalled();
  const response = await h.api(request({ studioId, referenceImage }, "fixture", true), "reference-analysis");
  expect(response.status).toBe(200);
  expect(h.rpc.mock.calls.slice(1).map(([command, params]) => [command, params.p_studio, params.p_project, params.p_action])).toEqual(
    ["read", "reserve", "settle"].map(action => ["studio_brief_ai_budget", studioId, null, action]));
});

it("denies Chat drafting without project access before using the model", async () => {
  const h = harness(true, true);
  h.rpc.mockResolvedValueOnce({ data: stockAccess, error: null });
  h.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
  expect((await h.api(request(chatDraftInput), "chat-draft")).status).toBe(403);
  expect(h.fetcher).not.toHaveBeenCalled();
});
