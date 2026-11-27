/** Bound a single test-service wait, including response-body consumption.
 * Expiry does not prove rollback: callers retain their original retry key.
 * Late results are ignored; cancellable transports also receive an abort.
 */
export const testRequestTimeoutMs = 30_000;

export async function withTestRequestDeadline<T>(request: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Test service request timed out"));
      controller.abort();
    }, testRequestTimeoutMs);
  });
  try {
    return await Promise.race([request(controller.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}
