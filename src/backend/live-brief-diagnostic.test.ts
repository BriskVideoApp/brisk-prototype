// @vitest-environment node
import { expect, it, vi } from "vitest";
import { reportCountFailure } from "./live-brief-diagnostic";

it("writes only three bounded primitive fields, never coercing supplied objects", () => {
  const sink = vi.fn(); const toString = vi.fn(() => "credential_header_body_signature_error");
  const unsafe = { toString, toJSON: toString };
  reportCountFailure(unsafe, unsafe, unsafe, sink);
  expect(sink).toHaveBeenCalledExactlyOnceWith({ stage: "unknown", status: null, elapsed_ms: 0 });
  expect(toString).not.toHaveBeenCalled();
});
it.each([NaN, Infinity, -1, 99, 600, 200.5, "401 secret"])("rejects invalid status %s", status => {
  const sink = vi.fn(); reportCountFailure("transport", status, 999999, sink);
  expect(sink).toHaveBeenCalledExactlyOnceWith({ stage: "transport", status: null, elapsed_ms: 60000 });
});
it("default server logger receives only the serialised whitelist", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    reportCountFailure("upstream_http", 401, 4.9);
    expect(warn).toHaveBeenCalledExactlyOnceWith('{"stage":"upstream_http","status":401,"elapsed_ms":4}');
  } finally { warn.mockRestore(); }
});
it("a logging failure has no raw-error fallback and cannot throw into the workflow", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    expect(() => reportCountFailure("receipt_sign", 200, -4, () => { throw new Error("secret"); })).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  } finally { warn.mockRestore(); }
});
it("never logs in a browser runtime", () => {
  const sink = vi.fn(); vi.stubGlobal("window", {});
  try { reportCountFailure("transport", 503, 5, sink); expect(sink).not.toHaveBeenCalled(); }
  finally { vi.unstubAllGlobals(); }
});
