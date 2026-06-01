import "dotenv/config";
import { z } from "zod";
import { parseCsv } from "./utils.js";
import { WRAPPED_SOL_MINT, type StrategyName, type TradingMode } from "./types.js";

const boolFromEnv = z
  .string()
  .optional()
  .transform((value) => value === "true" || value === "1" || value === "yes");

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() ? value.trim() : undefined));

const envSchema = z.object({
  TRADING_MODE: z.enum(["paper", "live"]).default("paper"),
  ENABLE_LIVE_TRADING: boolFromEnv,
  STRATEGY: z.enum(["meme-snipe", "copy-trade"]).default("meme-snipe"),
  DATA_DIR: z.string().default("data"),

  RPC_HTTP_URL: z.string().url().default("https://api.mainnet-beta.solana.com"),
  RPC_WS_URL: optionalString,
  SOLANA_PRIVATE_KEY: optionalString,
  SOLANA_KEYPAIR_PATH: optionalString,

  JITO_UUID: optionalString,
  JITO_REGIONS: z.string().default("ny"),
  JITO_MAX_RPS_PER_REGION: z.coerce.number().positive().default(1),
  JITO_MULTI_REGION_FANOUT: boolFromEnv,
  MIN_JITO_TIP_LAMPORTS: z.coerce.number().int().positive().default(1000),
  JITO_TIP_PERCENTILE: z.enum(["25", "50", "75", "95", "99", "ema50"]).default("50"),

  JUPITER_BASE_URL: z.string().url().default("https://api.jup.ag/swap/v1"),
  JUPITER_API_KEY: optionalString,

  TARGET_MINT: optionalString,
  BASE_MINT: z.string().default(WRAPPED_SOL_MINT),
  BUY_AMOUNT_LAMPORTS: z.coerce.number().int().positive().default(10_000_000),
  QUOTE_INTERVAL_MS: z.coerce.number().int().positive().default(400),
  SLIPPAGE_BPS: z.coerce.number().int().min(1).max(10_000).default(300),
  PRICE_IMPACT_LIMIT_BPS: z.coerce.number().int().min(1).default(1500),
  SIGNAL_COOLDOWN_MS: z.coerce.number().int().min(0).default(5000),
  EXIT_ONCE_FILLED: boolFromEnv,

  WATCHED_WALLETS: z.string().default(""),
  COPY_TRADE_FRACTION_BPS: z.coerce.number().int().min(1).max(10_000).default(2000),
  MIN_COPY_SOL_LAMPORTS: z.coerce.number().int().positive().default(5_000_000),

  MAX_TRADE_LAMPORTS: z.coerce.number().int().positive().default(100_000_000),
  PRIORITY_FEE_MAX_LAMPORTS: z.coerce.number().int().nonnegative().default(1_000_000)
});

const parsed = envSchema.parse(process.env);

export const config = {
  tradingMode: parsed.TRADING_MODE as TradingMode,
  enableLiveTrading: parsed.ENABLE_LIVE_TRADING,
  strategy: parsed.STRATEGY as StrategyName,
  dataDir: parsed.DATA_DIR,

  rpcHttpUrl: parsed.RPC_HTTP_URL,
  rpcWsUrl: parsed.RPC_WS_URL,
  solanaPrivateKey: parsed.SOLANA_PRIVATE_KEY,
  solanaKeypairPath: parsed.SOLANA_KEYPAIR_PATH,

  jitoUuid: parsed.JITO_UUID,
  jitoRegions: parseCsv(parsed.JITO_REGIONS),
  jitoMaxRpsPerRegion: parsed.JITO_MAX_RPS_PER_REGION,
  jitoMultiRegionFanout: parsed.JITO_MULTI_REGION_FANOUT,
  minJitoTipLamports: parsed.MIN_JITO_TIP_LAMPORTS,
  jitoTipPercentile: parsed.JITO_TIP_PERCENTILE,

  jupiterBaseUrl: parsed.JUPITER_BASE_URL.replace(/\/$/, ""),
  jupiterApiKey: parsed.JUPITER_API_KEY,

  targetMint: parsed.TARGET_MINT,
  baseMint: parsed.BASE_MINT,
  buyAmountLamports: parsed.BUY_AMOUNT_LAMPORTS,
  quoteIntervalMs: parsed.QUOTE_INTERVAL_MS,
  slippageBps: parsed.SLIPPAGE_BPS,
  priceImpactLimitBps: parsed.PRICE_IMPACT_LIMIT_BPS,
  signalCooldownMs: parsed.SIGNAL_COOLDOWN_MS,
  exitOnceFilled: parsed.EXIT_ONCE_FILLED,

  watchedWallets: parseCsv(parsed.WATCHED_WALLETS),
  copyTradeFractionBps: parsed.COPY_TRADE_FRACTION_BPS,
  minCopySolLamports: parsed.MIN_COPY_SOL_LAMPORTS,

  maxTradeLamports: parsed.MAX_TRADE_LAMPORTS,
  priorityFeeMaxLamports: parsed.PRIORITY_FEE_MAX_LAMPORTS
} as const;
