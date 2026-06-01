import { VersionedTransaction, type Connection, type Keypair } from "@solana/web3.js";
import { JitoClient } from "./clients/jito.js";
import { JupiterClient } from "./clients/jupiter.js";
import { Journal } from "./journal.js";
import { RiskGuard } from "./risk.js";
import type { StrategySignal, TradeResult, TradingMode } from "./types.js";
import { createId, nowIso } from "./utils.js";

export class TradeExecutor {
  constructor(
    private readonly options: {
      mode: TradingMode;
      enableLiveTrading: boolean;
      connection: Connection;
      wallet?: Keypair;
      jito: JitoClient;
      jupiter: JupiterClient;
      journal: Journal;
      risk: RiskGuard;
      slippageBps: number;
      priorityFeeMaxLamports: number;
    }
  ) {}

  async handleSignal(signal: StrategySignal): Promise<void> {
    await this.options.journal.write("signals", signal);
    console.log(`[signal] ${signal.side} ${signal.amountRaw} ${signal.inputMint} -> ${signal.outputMint}`);

    const signalRejection = this.options.risk.validateSignal(signal);
    if (signalRejection) {
      await this.writeTrade(signal, "rejected", { error: signalRejection });
      console.warn(`[risk] ${signalRejection}`);
      return;
    }

    try {
      const quote = await this.options.jupiter.getQuote({
        inputMint: signal.inputMint,
        outputMint: signal.outputMint,
        amountRaw: signal.amountRaw,
        slippageBps: this.options.slippageBps
      });
      await this.options.journal.write("quotes", {
        ts: nowIso(),
        signalId: signal.id,
        quote
      });

      const quoteRejection = this.options.risk.validateQuote(quote);
      if (quoteRejection) {
        await this.writeTrade(signal, "rejected", {
          outAmount: quote.outAmount,
          priceImpactPct: quote.priceImpactPct,
          error: quoteRejection
        });
        console.warn(`[risk] ${quoteRejection}`);
        return;
      }

      if (this.options.mode !== "live" || !this.options.enableLiveTrading) {
        await this.writeTrade(signal, "paper", {
          outAmount: quote.outAmount,
          priceImpactPct: quote.priceImpactPct
        });
        console.log(`[paper] out=${quote.outAmount} priceImpact=${quote.priceImpactPct}`);
        return;
      }

      if (!this.options.wallet) {
        throw new Error("live mode requires SOLANA_PRIVATE_KEY or SOLANA_KEYPAIR_PATH");
      }

      const [tipAccounts, tipLamports] = await Promise.all([
        this.options.jito.getTipAccounts(),
        this.options.jito.getTipFloorLamports()
      ]);
      const tipAccount = tipAccounts[Math.floor(Math.random() * tipAccounts.length)];
      if (!tipAccount) {
        throw new Error("Jito returned no tip accounts");
      }

      const balance = await this.options.connection.getBalance(this.options.wallet.publicKey, "processed");
      const inputLamports = signal.inputMint.endsWith("11111111111111111111111111111111111111112")
        ? Number(signal.amountRaw)
        : 0;
      const requiredLamports = inputLamports + tipLamports + this.options.priorityFeeMaxLamports;
      if (balance < requiredLamports) {
        throw new Error(`wallet balance ${balance} lamports below estimated need ${requiredLamports}`);
      }

      const transaction = await this.options.jupiter.buildSwapTransaction({
        connection: this.options.connection,
        wallet: this.options.wallet,
        quote,
        priorityFeeMaxLamports: this.options.priorityFeeMaxLamports,
        jitoTipLamports: tipLamports,
        jitoTipAccount: tipAccount
      });

      const base64Transaction = this.serialize(transaction);
      const submitted = await this.options.jito.sendTransaction(base64Transaction);
      await this.writeTrade(signal, "submitted", {
        signature: submitted.signature,
        bundleId: submitted.bundleId,
        region: submitted.region,
        outAmount: quote.outAmount,
        priceImpactPct: quote.priceImpactPct,
        jitoTipLamports: tipLamports
      });
      console.log(`[submitted] signature=${submitted.signature ?? "n/a"} region=${submitted.region}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.writeTrade(signal, "failed", { error: message });
      console.error(`[failed] ${message}`);
    }
  }

  private serialize(transaction: VersionedTransaction): string {
    return Buffer.from(transaction.serialize()).toString("base64");
  }

  private async writeTrade(
    signal: StrategySignal,
    status: TradeResult["status"],
    extra: Partial<TradeResult>
  ): Promise<void> {
    const record: TradeResult = {
      id: createId("trade"),
      ts: nowIso(),
      signalId: signal.id,
      mode: this.options.mode,
      status,
      inputMint: signal.inputMint,
      outputMint: signal.outputMint,
      amountRaw: signal.amountRaw,
      ...extra
    };
    await this.options.journal.write("trades", record);
  }
}
