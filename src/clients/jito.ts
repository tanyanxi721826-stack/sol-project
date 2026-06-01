import { PerKeyRateLimiter } from "../rateLimiter.js";
import { solToLamports } from "../utils.js";

const JITO_ENDPOINTS: Record<string, string> = {
  mainnet: "https://mainnet.block-engine.jito.wtf",
  amsterdam: "https://amsterdam.mainnet.block-engine.jito.wtf",
  dublin: "https://dublin.mainnet.block-engine.jito.wtf",
  frankfurt: "https://frankfurt.mainnet.block-engine.jito.wtf",
  london: "https://london.mainnet.block-engine.jito.wtf",
  ny: "https://ny.mainnet.block-engine.jito.wtf",
  slc: "https://slc.mainnet.block-engine.jito.wtf",
  singapore: "https://singapore.mainnet.block-engine.jito.wtf",
  tokyo: "https://tokyo.mainnet.block-engine.jito.wtf"
};

type JsonRpcResponse<T> = {
  jsonrpc: "2.0";
  result?: T;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
  id: number;
};

export type JitoSendResult = {
  signature?: string;
  bundleId?: string;
  region: string;
};

export class JitoClient {
  private readonly limiter: PerKeyRateLimiter;
  private requestId = 1;
  private regionCursor = 0;

  constructor(
    private readonly options: {
      uuid?: string;
      regions: string[];
      maxRpsPerRegion: number;
      multiRegionFanout: boolean;
      minTipLamports: number;
      tipPercentile: "25" | "50" | "75" | "95" | "99" | "ema50";
    }
  ) {
    this.limiter = new PerKeyRateLimiter(options.maxRpsPerRegion);
  }

  get configuredRegions(): string[] {
    return this.options.regions.length > 0 ? this.options.regions : ["ny"];
  }

  async sendTransaction(base64Transaction: string): Promise<JitoSendResult> {
    const regions = this.options.multiRegionFanout
      ? this.configuredRegions
      : [this.nextRegion()];

    const attempts = await Promise.allSettled(
      regions.map(async (region): Promise<JitoSendResult> => {
        const result = await this.rpc<string>(
          region,
          "/api/v1/transactions",
          "sendTransaction",
          [
            base64Transaction,
            {
              encoding: "base64",
              skipPreflight: true,
              maxRetries: 0
            }
          ]
        );
        return {
          signature: result.result,
          bundleId: result.bundleId,
          region
        };
      })
    );

    const success = attempts.find((attempt) => attempt.status === "fulfilled");
    if (success?.status === "fulfilled") {
      return success.value;
    }

    const error = attempts
      .map((attempt) => (attempt.status === "rejected" ? String(attempt.reason) : "unknown"))
      .join("; ");
    throw new Error(`Jito sendTransaction failed: ${error}`);
  }

  async sendBundle(base64Transactions: string[]): Promise<JitoSendResult> {
    const region = this.nextRegion();
    const result = await this.rpc<string>(region, "/api/v1/bundles", "sendBundle", [
      base64Transactions,
      { encoding: "base64" }
    ]);
    return {
      bundleId: result.result,
      region
    };
  }

  async getTipAccounts(): Promise<string[]> {
    const region = this.nextRegion();
    const result = await this.rpc<string[]>(region, "/api/v1/getTipAccounts", "getTipAccounts", []);
    return result.result;
  }

  async getTipFloorLamports(): Promise<number> {
    const response = await fetch("https://bundles.jito.wtf/api/v1/bundles/tip_floor");
    if (!response.ok) {
      console.warn(`Jito tip floor HTTP ${response.status}, using minimum tip`);
      return this.options.minTipLamports;
    }

    const data = (await response.json()) as unknown;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== "object") {
      return this.options.minTipLamports;
    }

    const record = row as Record<string, unknown>;
    const fieldByPercentile = {
      "25": "landed_tips_25th_percentile",
      "50": "landed_tips_50th_percentile",
      "75": "landed_tips_75th_percentile",
      "95": "landed_tips_95th_percentile",
      "99": "landed_tips_99th_percentile",
      ema50: "ema_landed_tips_50th_percentile"
    } as const;

    const selected = Number(record[fieldByPercentile[this.options.tipPercentile]]);
    if (!Number.isFinite(selected) || selected <= 0) {
      return this.options.minTipLamports;
    }

    return Math.max(this.options.minTipLamports, solToLamports(selected));
  }

  private nextRegion(): string {
    const regions = this.configuredRegions;
    const region = regions[this.regionCursor % regions.length] ?? "ny";
    this.regionCursor += 1;
    return region;
  }

  private async rpc<T>(
    region: string,
    path: string,
    method: string,
    params: unknown[]
  ): Promise<{ result: T; bundleId?: string }> {
    const baseUrl = JITO_ENDPOINTS[region] ?? region;
    await this.limiter.take(region);

    const headers: Record<string, string> = {
      "content-type": "application/json"
    };
    if (this.options.uuid) {
      headers["x-jito-auth"] = this.options.uuid;
    }

    const response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: this.requestId++,
        method,
        params
      })
    });

    const bundleId = response.headers.get("x-bundle-id") ?? undefined;
    const payload = (await response.json()) as JsonRpcResponse<T>;
    if (!response.ok || payload.error || payload.result === undefined) {
      throw new Error(
        `${method} ${region} failed: HTTP ${response.status} ${payload.error?.message ?? ""}`
      );
    }

    return {
      result: payload.result,
      bundleId
    };
  }
}
