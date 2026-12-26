// Spaces campaign emails out so the mail server never sees a burst. On 24 December 2026 this
// app sent about 460 emails in 22 minutes, over InMotion's 350 an hour per domain, and the
// connection was then blocked for days (sign-up and password emails included).
//
// One pacer is shared by every campaign and both sender addresses, because the hosting limit
// applies to the whole domain. Account emails don't wait for it.
export function createPacer(
  intervalMs: number,
  now: () => number = Date.now,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): () => Promise<void> {
  let nextSlot = 0;
  return async function waitForTurn() {
    const slot = Math.max(now(), nextSlot);
    nextSlot = slot + intervalMs;
    const wait = slot - now();
    if (wait > 0) await sleep(wait);
  };
}
