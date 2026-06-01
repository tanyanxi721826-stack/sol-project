import { config } from "./config.js";
import { JitoClient } from "./clients/jito.js";
import { JupiterClient } from "./clients/jupiter.js";
import { createSolanaConnection, loadKeypair } from "./clients/solana.js";
import { TradeExecutor } from "./executor.js";
import { Journal } from "./journal.js";
import { RiskGuard } from "./risk.js";
import { CopyTradeStrategy } from "./strategies/copyTrade.js";
import { MemeSnipeStrategy } from "./strategies/memeSnipe.js";
import type { Strategy } from "./types.js";
import { nowIso } from "./utils.js";

async function main(): Promise<void> {
  const connection = createSolanaConnection(config.rpcHttpUrl, config.rpcWsUrl);
  const wallet = loadKeypair(config.solanaPrivateKey, config.solanaKeypairPath);
  const journal = new Journal(config.dataDir);

  const jito = new JitoClient({
    uuid: config.jitoUuid,
    regions: config.jitoRegions,
    maxRpsPerRegion: config.jitoMaxRpsPerRegion,
    multiRegionFanout: config.jitoMultiRegionFanout,
    minTipLamports: config.minJitoTipLamports,
    tipPercentile: config.jitoTipPercentile
  });

  const jupiter = new JupiterClient({
    baseUrl: config.jupiterBaseUrl,
    apiKey: config.jupiterApiKey
  });

  const risk = new RiskGuard({
    maxTradeLamports: config.maxTradeLamports,
    priceImpactLimitBps: config.priceImpactLimitBps,
    signalCooldownMs: config.signalCooldownMs
  });

  const executor = new TradeExecutor({
    mode: config.tradingMode,
    enableLiveTrading: config.enableLiveTrading,
    connection,
    wallet,
    jito,
    jupiter,
    journal,
    risk,
    slippageBps: config.slippageBps,
    priorityFeeMaxLamports: config.priorityFeeMaxLamports
  });

  await journal.write("runs", {
    ts: nowIso(),
    tradingMode: config.tradingMode,
    enableLiveTrading: config.enableLiveTrading,
    strategy: config.strategy,
    jitoRegions: config.jitoRegions,
    wallet: wallet?.publicKey.toBase58() ?? null
  });

  if (config.tradingMode === "live" && !config.enableLiveTrading) {
    console.warn("[safety] TRADING_MODE=live but ENABLE_LIVE_TRADING=false, staying paper-safe.");
  }

  if (!config.jupiterApiKey && config.jupiterBaseUrl.includes("api.jup.ag")) {
    console.warn("[config] JUPITER_API_KEY is empty; api.jup.ag may reject requests.");
  }

  const strategy = createStrategy(connection, jupiter);
  const abortController = new AbortController();
  process.once("SIGINT", () => abortController.abort());
  process.once("SIGTERM", () => abortController.abort());

  await strategy.start((signal) => executor.handleSignal(signal), abortController.signal);
}

function createStrategy(
  connection: ReturnType<typeof createSolanaConnection>,
  jupiter: JupiterClient
): Strategy {
  if (config.strategy === "copy-trade") {
    return new CopyTradeStrategy({
      connection,
      watchedWallets: config.watchedWallets,
      copyFractionBps: config.copyTradeFractionBps,
      minCopySolLamports: config.minCopySolLamports,
      maxTradeLamports: config.maxTradeLamports
    });
  }

  if (!config.targetMint) {
    throw new Error("meme-snipe requires TARGET_MINT");
  }

  return new MemeSnipeStrategy({
    jupiter,
    baseMint: config.baseMint,
    targetMint: config.targetMint,
    buyAmountLamports: config.buyAmountLamports,
    slippageBps: config.slippageBps,
    quoteIntervalMs: config.quoteIntervalMs,
    priceImpactLimitBps: config.priceImpactLimitBps,
    exitOnceFilled: config.exitOnceFilled
  });
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[fatal] ${message}`);
  process.exitCode = 1;
});
