import { setTimeout as wait } from 'node:timers/promises';

// Parse delay-seconds and the standard IMF-fixdate form. Fail closed on
// obsolete or malformed values, including fractional/negative seconds.
export function retryAfterMs(value, now = Date.now()) {
  const text = value?.trim() ?? '';
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  const stamp = Date.parse(text);
  if (Number.isFinite(stamp) && new Date(stamp).toUTCString() === text)
    return Math.max(0, stamp - now);
  return null;
}

export async function retry429(send, {
  safeToReplay = false,
  isTransient = () => false,
  maxAttempts = 3,
  maxWaitMs = 30_000,
  signal,
} = {}) {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10)
    throw new RangeError('maxAttempts must be 1–10');
  if (!Number.isInteger(maxWaitMs) || maxWaitMs < 0 || maxWaitMs > 2_147_483_647)
    throw new RangeError('invalid maxWaitMs');

  let remaining = maxWaitMs;
  for (let attempt = 1; ; attempt++) {
    signal?.throwIfAborted();
    const response = await send({ attempt, signal });
    if (response.status !== 429 || safeToReplay !== true || attempt >= maxAttempts)
      return response;
    if (await isTransient(response) !== true) return response;

    const raw = response.headers.get('retry-after');
    const minimum = raw === null ? 0 : retryAfterMs(raw);
    if (minimum === null) return response;
    const base = 250 * 2 ** (attempt - 1);
    const delay = Math.max(minimum, base) + Math.floor(Math.random() * base);
    if (delay > remaining) return response;
    remaining -= delay;
    await response.body?.cancel();
    await wait(delay, undefined, { signal });
  }
}
