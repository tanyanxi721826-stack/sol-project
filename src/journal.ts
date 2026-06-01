import { mkdir, appendFile } from "node:fs/promises";
import { join } from "node:path";
import type { JsonRecord } from "./types.js";

export class Journal {
  constructor(private readonly dataDir: string) {}

  async write(stream: string, record: JsonRecord): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    const filePath = join(this.dataDir, `${stream}.ndjson`);
    await appendFile(filePath, `${JSON.stringify(record)}\n`, "utf8");
  }
}
