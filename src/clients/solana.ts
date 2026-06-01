import { existsSync, readFileSync } from "node:fs";
import bs58 from "bs58";
import { Connection, Keypair } from "@solana/web3.js";

export function createSolanaConnection(httpUrl: string, wsUrl?: string): Connection {
  return new Connection(httpUrl, {
    commitment: "processed",
    wsEndpoint: wsUrl
  });
}

export function loadKeypair(secret?: string, keypairPath?: string): Keypair | undefined {
  const raw = secret ?? readSecretFile(keypairPath);
  if (!raw) {
    return undefined;
  }

  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    const values = JSON.parse(trimmed) as number[];
    return Keypair.fromSecretKey(Uint8Array.from(values));
  }

  return Keypair.fromSecretKey(bs58.decode(trimmed));
}

function readSecretFile(keypairPath?: string): string | undefined {
  if (!keypairPath || !existsSync(keypairPath)) {
    return undefined;
  }
  return readFileSync(keypairPath, "utf8");
}
