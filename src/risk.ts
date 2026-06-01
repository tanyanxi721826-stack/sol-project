import type { JupiterQuote, StrategySignal } from "./types.js";
import { bpsOfDecimal, nowIso } from "./utils.js";

export class RiskGuard {
  private readonly lastSignalAt = new Map<string, number>();

  constructor(
    private readonly options: {
      maxTradeLamports: number;
      priceImpactLimitBps: number;
      signalCooldownMs: number;
    }
  ) {}

  validateSignal(signal: StrategySignal): string | undefined {
    const amount = BigInt(signal.amountRaw);
    if (amount <= 0n) {
      return "amount must be positive";
    }

    if (signal.inputMint.endsWith("11111111111111111111111111111111111111112")) {
      if (amount > BigInt(this.options.maxTradeLamports)) {
        return `amount exceeds MAX_TRADE_LAMPORTS=${this.options.maxTradeLamports}`;
      }
    }

    const key = `${signal.side}:${signal.inputMint}:${signal.outputMint}`;
    const now = Date.now();
    const last = this.lastSignalAt.get(key) ?? 0;
    if (now - last < this.options.signalCooldownMs) {
      return `cooldown active until ${nowIso()}`;
    }

    this.lastSignalAt.set(key, now);
    return undefined;
  }

  validateQuote(quote: JupiterQuote): string | undefined {
    const impactBps = bpsOfDecimal(quote.priceImpactPct);
    if (impactBps > this.options.priceImpactLimitBps) {
      return `price impact ${impactBps} bps exceeds limit ${this.options.priceImpactLimitBps}`;
    }

    if (BigInt(quote.outAmount) <= 0n) {
      return "quote output is zero";
    }

    return undefined;
  }
}
