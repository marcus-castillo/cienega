import OpenAI from "openai";

export const EMBEDDING_DIMENSIONS = 1536;

export function isEmbeddingConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

let openai: OpenAI | null = null;

export async function embed(texts: string[]): Promise<number[][]> {
  openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const out: number[][] = [];
  // Batch to stay well under request size limits for long reports.
  for (let i = 0; i < texts.length; i += 96) {
    const res = await openai.embeddings.create({
      model: process.env.EMBEDDING_MODEL ?? "text-embedding-3-small",
      input: texts.slice(i, i + 96),
    });
    out.push(...res.data.map((d) => d.embedding));
  }
  return out;
}
