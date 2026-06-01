# Solana Jito Quant Starter

一个偏实战的 Solana 高频交易骨架：支持 Jito UUID 低延迟发送、Jupiter 路由构造交易、meme 首次可交易轮询、钱包跟单信号、风控开关和 NDJSON 数据落盘。

默认只跑 `paper` 模式，不会真实上链。真实交易必须同时设置：

```bash
TRADING_MODE=live
ENABLE_LIVE_TRADING=true
SOLANA_PRIVATE_KEY=...
```

## 能做什么

- `meme-snipe`: 轮询 `BASE_MINT -> TARGET_MINT` 的 Jupiter 报价；发现可路由且价格冲击低于阈值后生成买入信号。
- `copy-trade`: 监听指定钱包的链上日志，解析该钱包 token/SOL 余额变化，生成跟买或跟卖信号。
- Jito 发送：通过 Block Engine JSON-RPC 提交已签名交易，配置 `JITO_UUID` 后会自动写入 `x-jito-auth`。
- Jito tip：实时读取 tip floor，随机选择 tip account，并把 tip 作为同一笔交易里的 SOL transfer 指令加入，避免单独 tip 交易的风险。
- 数据：所有 signal、quote、trade、metric 都写入 `data/*.ndjson`，后续可以接 ClickHouse、DuckDB 或 Python 回测。

## 快速开始

需要 Node.js 20+。如果你在 WSL 里开发，建议在 WSL 内安装原生 Node，例如：

```bash
nvm install
nvm use
```

```bash
cp .env.example .env
npm install
npm run dev
```

狙击某个 mint 的 paper 示例：

```bash
STRATEGY=meme-snipe TARGET_MINT=<mint> npm run dev
```

跟单 paper 示例：

```bash
STRATEGY=copy-trade WATCHED_WALLETS=<wallet1,wallet2> npm run dev
```

## 关键配置

- `JITO_UUID`: Jito UUID，会作为 `x-jito-auth` header 发送。
- `JITO_REGIONS`: 逗号分隔的 region，例如 `ny,slc,tokyo,singapore`。
- `JITO_MAX_RPS_PER_REGION`: 默认 `1`，贴合 Jito 默认限速；提高前应确认你自己的限额。
- `JITO_MULTI_REGION_FANOUT`: `true` 时同一交易会向多个 region 并发发送，可能更快，也更容易触发限速。
- `JUPITER_API_KEY`: Jupiter `api.jup.ag` API key；2026 年之后不要再依赖旧 lite endpoint。
- `PRICE_IMPACT_LIMIT_BPS`: 价格冲击上限，meme 交易建议先保守。
- `MAX_TRADE_LAMPORTS`: 单笔最大输入 SOL lamports。

## Live 模式提示

这个项目不是投资建议，也不会替你判断某个 meme 是否值得买。上 live 前至少做这些事：

1. 使用小钱包和小金额。
2. 换成付费低延迟 RPC，并确认 WebSocket 稳定。
3. 确认 Jito、Jupiter、RPC 的实际限速。
4. 用 `data/*.ndjson` 回放几天，确认信号质量和成交滑点。

## 官方文档

- Jito Low Latency Transaction Send: https://docs.jito.wtf/lowlatencytxnsend/
- Jupiter Swap API: https://dev.jup.ag/docs/swap
- Jupiter API setup: https://dev.jup.ag/docs/api-setup

## 已知依赖提示

`npm audit` 目前会报告 `@solana/web3.js -> jayson -> uuid` 的 moderate advisory。npm 的自动 `--force` 修复会错误降级到不可用的 `@solana/web3.js@0.0.3`，所以这里保留当前官方 1.x SDK；等 Solana SDK 发布兼容修复版后再升级。
