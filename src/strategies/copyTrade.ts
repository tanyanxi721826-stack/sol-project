import { Connection, PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import type { SignalHandler, Strategy, StrategySignal } from "../types.js";
import { WRAPPED_SOL_MINT } from "../types.js";
import { bigintAbs, bigintMin, createId, nowIso } from "../utils.js";

type TokenDelta = {
  mint: string;
  owner: string;
  deltaRaw: bigint;
};

export class CopyTradeStrategy implements Strategy {
  private readonly seen = new Set<string>();

  constructor(
    private readonly options: {
      connection: Connection;
      watchedWallets: string[];
      copyFractionBps: number;
      minCopySolLamports: number;
      maxTradeLamports: number;
    }
  ) {}

  async start(handler: SignalHandler, abortSignal: AbortSignal): Promise<void> {
    if (this.options.watchedWallets.length === 0) {
      throw new Error("copy-trade requires WATCHED_WALLETS");
    }

    const subscriptions: number[] = [];
    for (const wallet of this.options.watchedWallets) {
      console.log(`[copy-trade] watching ${wallet}`);
      const id = this.options.connection.onLogs(new PublicKey(wallet), async (logs) => {
        if (this.seen.has(logs.signature)) {
          return;
        }
        this.seen.add(logs.signature);
        await this.processSignature(wallet, logs.signature, handler);
      });
      subscriptions.push(id);
    }

    await new Promise<void>((resolve) => {
      abortSignal.addEventListener("abort", () => resolve(), { once: true });
    });

    await Promise.all(subscriptions.map((id) => this.options.connection.removeOnLogsListener(id)));
  }

  private async processSignature(
    wallet: string,
    signature: string,
    handler: SignalHandler
  ): Promise<void> {
    try {
      const tx = await this.options.connection.getParsedTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0
      });
      if (!tx?.meta) {
        return;
      }

      const solDelta = this.getSolDelta(tx, wallet);
      const tokenDeltas = this.getTokenDeltas(tx, wallet).filter((delta) => delta.mint !== WRAPPED_SOL_MINT);
      const bought = tokenDeltas.find((delta) => delta.deltaRaw > 0n);
      const sold = tokenDeltas.find((delta) => delta.deltaRaw < 0n);

      if (solDelta < -BigInt(this.options.minCopySolLamports) && bought) {
        const copiedLamports = this.copySizeLamports(bigintAbs(solDelta));
        await handler({
          id: createId("sig"),
          ts: nowIso(),
          strategy: "copy-trade",
          side: "buy",
          inputMint: WRAPPED_SOL_MINT,
          outputMint: bought.mint,
          amountRaw: copiedLamports.toString(),
          reason: "watched wallet spent SOL and received token",
          confidence: 0.55,
          metadata: {
            watchedWallet: wallet,
            sourceSignature: signature,
            sourceSolDelta: solDelta.toString(),
            sourceTokenDelta: bought.deltaRaw.toString()
          }
        });
      }

      if (solDelta > BigInt(this.options.minCopySolLamports) && sold) {
        const copiedRaw = (bigintAbs(sold.deltaRaw) * BigInt(this.options.copyFractionBps)) / 10_000n;
        if (copiedRaw > 0n) {
          await handler({
            id: createId("sig"),
            ts: nowIso(),
            strategy: "copy-trade",
            side: "sell",
            inputMint: sold.mint,
            outputMint: WRAPPED_SOL_MINT,
            amountRaw: copiedRaw.toString(),
            reason: "watched wallet sold token and received SOL",
            confidence: 0.5,
            metadata: {
              watchedWallet: wallet,
              sourceSignature: signature,
              sourceSolDelta: solDelta.toString(),
              sourceTokenDelta: sold.deltaRaw.toString()
            }
          });
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[copy-trade] failed ${signature}: ${message}`);
    }
  }

  private getSolDelta(tx: ParsedTransactionWithMeta, wallet: string): bigint {
    const accountKeys = tx.transaction.message.accountKeys;
    const index = accountKeys.findIndex((key) => key.pubkey.toBase58() === wallet);
    if (index < 0 || !tx.meta) {
      return 0n;
    }
    return BigInt(tx.meta.postBalances[index] ?? 0) - BigInt(tx.meta.preBalances[index] ?? 0);
  }

  private getTokenDeltas(tx: ParsedTransactionWithMeta, wallet: string): TokenDelta[] {
    const pre = new Map<string, bigint>();
    const post = new Map<string, bigint>();

    for (const balance of tx.meta?.preTokenBalances ?? []) {
      if (balance.owner === wallet) {
        pre.set(balance.mint, BigInt(balance.uiTokenAmount.amount));
      }
    }

    for (const balance of tx.meta?.postTokenBalances ?? []) {
      if (balance.owner === wallet) {
        post.set(balance.mint, BigInt(balance.uiTokenAmount.amount));
      }
    }

    const mints = new Set([...pre.keys(), ...post.keys()]);
    return [...mints].map((mint) => ({
      mint,
      owner: wallet,
      deltaRaw: (post.get(mint) ?? 0n) - (pre.get(mint) ?? 0n)
    }));
  }

  private copySizeLamports(sourceLamports: bigint): bigint {
    const copied = (sourceLamports * BigInt(this.options.copyFractionBps)) / 10_000n;
    return bigintMin(copied, BigInt(this.options.maxTradeLamports));
  }
}
