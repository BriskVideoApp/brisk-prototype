// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createMockBriefSpendGuard, mockBriefSpendLimits, mockBriefSpendMarker } from "./mock-brief-spend-guard";

const directories: string[] = [];
const envelope = { inputTokens: 1024, maxOutputTokens: 1024 };
async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "brisk-mock-spend-")); directories.push(directory);
  const fakeOperation = vi.fn(async () => "Synthetic dogs Brief answer");
  const options = { directory, enabled: true, fakeOperation };
  return { directory, fakeOperation, options, run: createMockBriefSpendGuard(options) };
}
afterEach(async () => {
  vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});

it("reserves the full token cost before the fake operation and stores no source/answer", async () => {
  const h = await fixture(); const network = vi.fn(); vi.stubGlobal("fetch", network);
  const log = vi.spyOn(console, "log"); const error = vi.spyOn(console, "error");
  const run = createMockBriefSpendGuard({ ...h.options, fakeOperation: async limits => {
    const receipt = JSON.parse(await readFile(join(h.directory, mockBriefSpendMarker), "utf8"));
    expect(receipt).toEqual({ state: "consumed", model: "gpt-6-luna", ...envelope, reservedNanoUsd: 614400 });
    expect(limits).toMatchObject({ ...envelope, model: "gpt-6-luna" });
    expect(Object.isFrozen(limits)).toBe(true);
    return "Synthetic dogs Brief answer";
  } });
  expect(await run(envelope)).toEqual({ ok: true, value: "Synthetic dogs Brief answer", reservedNanoUsd: 614400 });
  expect(614400 / 1e9).toBe(0.0006144);
  expect(mockBriefSpendLimits.ceilingNanoUsd / 1e9).toBe(0.01);
  expect(network).not.toHaveBeenCalled(); expect(log).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
});

it("allows one ordinary double submission across separate guard instances", async () => {
  const h = await fixture();
  const results = await Promise.all([h.run(envelope), createMockBriefSpendGuard(h.options)(envelope)]);
  expect(results.filter(r => r.ok)).toHaveLength(1);
  expect(results).toContainEqual({ ok: false, code: "consumed" });
  expect(h.fakeOperation).toHaveBeenCalledTimes(1);
});

it("retains consumption when a guard is recreated after completion", async () => {
  const h = await fixture(); await h.run(envelope);
  expect(await createMockBriefSpendGuard(h.options)(envelope)).toEqual({ ok: false, code: "consumed" });
  expect(h.fakeOperation).toHaveBeenCalledTimes(1);
});

it("does not retry or refund a failed fake operation", async () => {
  const h = await fixture(); h.fakeOperation.mockRejectedValue(new Error("Synthetic unavailable"));
  expect(await h.run(envelope)).toEqual({ ok: false, code: "unconfirmed" });
  expect(await createMockBriefSpendGuard(h.options)(envelope)).toEqual({ ok: false, code: "consumed" });
  expect(h.fakeOperation).toHaveBeenCalledTimes(1);
});

it("keeps a timed-out attempt consumed even when its late answer arrives", async () => {
  const h = await fixture(); let finish: (value: string) => void = () => {};
  let started: () => void = () => {}; const ready = new Promise<void>(resolve => { started = resolve; });
  let signal: AbortSignal | undefined;
  vi.useFakeTimers();
  const operation = vi.fn((limits: { signal: AbortSignal }) => { signal = limits.signal; started();
    return new Promise<string>(resolve => { finish = resolve; }); });
  const result = createMockBriefSpendGuard({ ...h.options, timeoutMs: 20, fakeOperation: operation })(envelope);
  await ready; await vi.advanceTimersByTimeAsync(20);
  expect(await result).toEqual({ ok: false, code: "unconfirmed" }); expect(signal?.aborted).toBe(true);
  finish("Late synthetic answer");
  expect(await createMockBriefSpendGuard(h.options)(envelope)).toEqual({ ok: false, code: "consumed" });
  expect(operation).toHaveBeenCalledTimes(1); expect(h.fakeOperation).not.toHaveBeenCalled();
});

it.each([0, -1, 1.5, NaN, Infinity, 1025])("rejects invalid token count %s before claiming", async count => {
  const h = await fixture();
  expect(await h.run({ ...envelope, inputTokens: count })).toEqual({ ok: false, code: "invalid_limits" });
  expect(await h.run({ ...envelope, maxOutputTokens: count })).toEqual({ ok: false, code: "invalid_limits" });
  expect(h.fakeOperation).not.toHaveBeenCalled();
  expect((await h.run(envelope)).ok).toBe(true);
});

it("fails closed for unavailable storage", async () => {
  const h = await fixture();
  expect(await createMockBriefSpendGuard({ ...h.options, directory: join(h.directory, "missing") })(envelope))
    .toEqual({ ok: false, code: "storage_unavailable" });
  expect(h.fakeOperation).not.toHaveBeenCalled();
});

it("treats a partial prior claim as consumed without resetting it", async () => {
  const h = await fixture(); await writeFile(join(h.directory, mockBriefSpendMarker), "");
  expect(await h.run(envelope)).toEqual({ ok: false, code: "consumed" });
  expect(h.fakeOperation).not.toHaveBeenCalled();
});

it("is disabled by default and outside test mode", async () => {
  const h = await fixture();
  expect(await createMockBriefSpendGuard({ ...h.options, enabled: undefined })(envelope))
    .toEqual({ ok: false, code: "disabled" });
  vi.stubEnv("NODE_ENV", "production");
  expect(await h.run(envelope)).toEqual({ ok: false, code: "disabled" });
  expect(h.fakeOperation).not.toHaveBeenCalled();
});
