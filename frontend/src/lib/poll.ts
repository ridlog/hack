export interface PollOptions<T> {
  intervalMs: number;
  maxTries: number;
  sleep?: (ms: number) => void | Promise<void>;
  isCancelled?: () => boolean;
}

/** 通用轮询：最多取 maxTries 次，直到谓词通过或被取消。取消返回 null。 */
export async function pollUntil<T>(
  fetcher: () => Promise<T>,
  done: (value: T) => boolean,
  opts: PollOptions<T>,
): Promise<T | null> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let value: T = await fetcher();
  for (let tries = 1; tries < opts.maxTries; tries++) {
    if (opts.isCancelled?.()) return null;
    if (done(value)) return value;
    await sleep(opts.intervalMs);
    if (opts.isCancelled?.()) return null;
    value = await fetcher();
  }
  return value;
}
