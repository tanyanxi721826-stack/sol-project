export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";

export type TradingMode = "paper" | "live";
export type StrategyName = "meme-snipe" | "copy-trade";
export type TradeSide = "buy" | "sell";

export type StrategySignal = {
  id: string;
  ts: string;
  strategy: StrategyName;
  side: TradeSide;
  inputMint: string;
  outputMint: string;
  amountRaw: string;
  reason: string;
  confidence: number;
  metadata?: Record<string, unknown>;
};

export type TradeResult = {
  id: string;
  ts: string;
  signalId: string;
  mode: TradingMode;
  status: "paper" | "submitted" | "rejected" | "failed";
  signature?: string;
  bundleId?: string;
  region?: string;
  inputMint: string;
  outputMint: string;
  amountRaw: string;
  outAmount?: string;
  priceImpactPct?: string;
  jitoTipLamports?: number;
  error?: string;
};

export type JupiterQuote = {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: "ExactIn" | "ExactOut";
  slippageBps: number;
  priceImpactPct: string;
  routePlan?: unknown[];
  [key: string]: unknown;
};

export type JsonRecord = Record<string, unknown>;

export type SignalHandler = (signal: StrategySignal) => Promise<void>;

export interface Strategy {
  start(handler: SignalHandler, abortSignal: AbortSignal): Promise<void>;
}
