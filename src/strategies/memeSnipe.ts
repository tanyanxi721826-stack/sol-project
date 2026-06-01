import { JupiterClient } from "../clients/jupiter.js";
import type { SignalHandler, Strategy, StrategySignal } from "../types.js";
import { createId, nowIso, sleep, bpsOfDecimal } from "../utils.js";

export class MemeSnipeStrategy implements Strategy {
  constructor(
    private readonly options: {
      jupiter: JupiterClient;
      baseMint: string;
      targetMint: string;
      buyAmountLamports: number;
      slippageBps: number;
      quoteIntervalMs: number;
      priceImpactLimitBps: number;
      exitOnceFilled: boolean;
    }
  ) {}

  async start(handler: SignalHandler, abortSignal: AbortSignal): Promise<void> {
    console.log(`[meme-snipe] watching route ${this.options.baseMint} -> ${this.options.targetMint}`);

    while (!abortSignal.aborted) {
      try {
        const quote = await this.options.jupiter.getQuote({
          inputMint: this.options.baseMint,
          outputMint: this.options.targetMint,
          amountRaw: String(this.options.buyAmountLamports),
          slippageBps: this.options.slippageBps
        });

        const impactBps = bpsOfDecimal(quote.priceImpactPct);
        if (BigInt(quote.outAmount) > 0n && impactBps <= this.options.priceImpactLimitBps) {
          const signal: StrategySignal = {
            id: createId("sig"),
            ts: nowIso(),
            strategy: "meme-snipe",
            side: "buy",
            inputMint: this.options.baseMint,
            outputMint: this.options.targetMint,
            amountRaw: String(this.options.buyAmountLamports),
            reason: "target mint has a Jupiter route inside price impact limit",
            confidence: 0.65,
            metadata: {
              outAmount: quote.outAmount,
              priceImpactPct: quote.priceImpactPct,
              impactBps
            }
          };
          await handler(signal);

          if (this.options.exitOnceFilled) {
            return;
          }
        } else {
          console.log(`[meme-snipe] route found but rejected impact=${impactBps}bps out=${quote.outAmount}`);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.log(`[meme-snipe] no usable route yet: ${message}`);
      }

      await sleep(this.options.quoteIntervalMs);
    }
  }
}
