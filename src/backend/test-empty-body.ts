/** Next.js supplies a stream even for an empty POST. Check bytes, not stream
 * presence, without buffering content or extending the existing deadline. */
export async function hasEmptyBody(request: Request, signal: AbortSignal): Promise<boolean> {
  const reader = request.body?.getReader();
  if (!reader) return true;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return true;
      if (value.byteLength > 0) { cancel(); return false; }
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

