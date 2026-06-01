import { sleep } from "./utils.js";

export class PerKeyRateLimiter {
  private readonly intervalMs: number;
  private readonly nextAt = new Map<string, number>();

  constructor(maxPerSecond: number) {
    this.intervalMs = Math.ceil(1000 / Math.max(0.001, maxPerSecond));
  }

  async take(key: string): Promise<void> {
    const now = Date.now();
    const next = this.nextAt.get(key) ?? now;
    const waitMs = Math.max(0, next - now);
    this.nextAt.set(key, Math.max(now, next) + this.intervalMs);

    if (waitMs > 0) {
      await sleep(waitMs);
    }
  }
}
