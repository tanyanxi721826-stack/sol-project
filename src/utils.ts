import { randomUUID } from "node:crypto";

export function nowIso(): string {
  return new Date().toISOString();
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

export function parseCsv(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function solToLamports(sol: number): number {
  return Math.ceil(sol * 1_000_000_000);
}

export function lamportsToSol(lamports: number): number {
  return lamports / 1_000_000_000;
}

export function bpsOfDecimal(decimal: string | number): number {
  const value = typeof decimal === "string" ? Number(decimal) : decimal;
  if (!Number.isFinite(value)) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.round(value * 10_000);
}

export function bigintAbs(value: bigint): bigint {
  return value < 0n ? -value : value;
}

export function bigintMin(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}
