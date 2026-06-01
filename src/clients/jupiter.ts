import {
  AddressLookupTableAccount,
  Connection,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type Keypair
} from "@solana/web3.js";
import type { JupiterQuote } from "../types.js";

type JupiterInstruction = {
  programId: string;
  accounts: Array<{
    pubkey: string;
    isSigner: boolean;
    isWritable: boolean;
  }>;
  data: string;
};

type SwapInstructionsResponse = {
  tokenLedgerInstruction?: JupiterInstruction | null;
  computeBudgetInstructions?: JupiterInstruction[];
  setupInstructions?: JupiterInstruction[];
  swapInstruction: JupiterInstruction;
  cleanupInstruction?: JupiterInstruction | null;
  otherInstructions?: JupiterInstruction[];
  addressLookupTableAddresses?: string[];
};

export class JupiterClient {
  constructor(
    private readonly options: {
      baseUrl: string;
      apiKey?: string;
    }
  ) {}

  async getQuote(params: {
    inputMint: string;
    outputMint: string;
    amountRaw: string;
    slippageBps: number;
  }): Promise<JupiterQuote> {
    const url = new URL(`${this.options.baseUrl}/quote`);
    url.searchParams.set("inputMint", params.inputMint);
    url.searchParams.set("outputMint", params.outputMint);
    url.searchParams.set("amount", params.amountRaw);
    url.searchParams.set("slippageBps", String(params.slippageBps));
    url.searchParams.set("restrictIntermediateTokens", "true");

    const response = await fetch(url, { headers: this.headers() });
    if (!response.ok) {
      throw new Error(`Jupiter quote HTTP ${response.status}: ${await response.text()}`);
    }
    return (await response.json()) as JupiterQuote;
  }

  async buildSwapTransaction(params: {
    connection: Connection;
    wallet: Keypair;
    quote: JupiterQuote;
    priorityFeeMaxLamports: number;
    jitoTipLamports: number;
    jitoTipAccount: string;
  }): Promise<VersionedTransaction> {
    const instructions = await this.getSwapInstructions({
      quote: params.quote,
      userPublicKey: params.wallet.publicKey.toBase58(),
      priorityFeeMaxLamports: params.priorityFeeMaxLamports
    });

    const txInstructions = [
      ...this.mapInstructions(instructions.computeBudgetInstructions),
      ...this.mapInstructions(instructions.otherInstructions),
      ...this.mapInstructions(instructions.setupInstructions),
      this.toInstruction(instructions.swapInstruction),
      ...this.mapInstructions(instructions.cleanupInstruction ? [instructions.cleanupInstruction] : []),
      SystemProgram.transfer({
        fromPubkey: params.wallet.publicKey,
        toPubkey: new PublicKey(params.jitoTipAccount),
        lamports: params.jitoTipLamports
      })
    ];

    const lookupTables = await this.getAddressLookupTables(
      params.connection,
      instructions.addressLookupTableAddresses ?? []
    );
    const { blockhash } = await params.connection.getLatestBlockhash("processed");
    const message = new TransactionMessage({
      payerKey: params.wallet.publicKey,
      recentBlockhash: blockhash,
      instructions: txInstructions
    }).compileToV0Message(lookupTables);

    const transaction = new VersionedTransaction(message);
    transaction.sign([params.wallet]);
    return transaction;
  }

  private async getSwapInstructions(params: {
    quote: JupiterQuote;
    userPublicKey: string;
    priorityFeeMaxLamports: number;
  }): Promise<SwapInstructionsResponse> {
    const body = {
      userPublicKey: params.userPublicKey,
      quoteResponse: params.quote,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports:
        params.priorityFeeMaxLamports > 0
          ? {
              priorityLevelWithMaxLamports: {
                maxLamports: params.priorityFeeMaxLamports,
                priorityLevel: "veryHigh"
              }
            }
          : undefined
    };

    const response = await fetch(`${this.options.baseUrl}/swap-instructions`, {
      method: "POST",
      headers: {
        ...this.headers(),
        "content-type": "application/json"
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      throw new Error(`Jupiter swap-instructions HTTP ${response.status}: ${await response.text()}`);
    }
    return (await response.json()) as SwapInstructionsResponse;
  }

  private async getAddressLookupTables(
    connection: Connection,
    addresses: string[]
  ): Promise<AddressLookupTableAccount[]> {
    const results = await Promise.all(
      addresses.map(async (address) => connection.getAddressLookupTable(new PublicKey(address)))
    );
    return results
      .map((result) => result.value)
      .filter((value): value is AddressLookupTableAccount => value !== null);
  }

  private mapInstructions(instructions: JupiterInstruction[] | undefined): TransactionInstruction[] {
    return (instructions ?? []).map((instruction) => this.toInstruction(instruction));
  }

  private toInstruction(instruction: JupiterInstruction): TransactionInstruction {
    return new TransactionInstruction({
      programId: new PublicKey(instruction.programId),
      keys: instruction.accounts.map((account) => ({
        pubkey: new PublicKey(account.pubkey),
        isSigner: account.isSigner,
        isWritable: account.isWritable
      })),
      data: Buffer.from(instruction.data, "base64")
    });
  }

  private headers(): Record<string, string> {
    return this.options.apiKey ? { "x-api-key": this.options.apiKey } : {};
  }
}
