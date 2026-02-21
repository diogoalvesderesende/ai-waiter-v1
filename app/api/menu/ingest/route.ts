import { NextResponse } from "next/server";
import OpenAI from "openai";
import { excelToChunks } from "@/lib/excel";

export const runtime = "nodejs";

function errorMessage(e: unknown): string {
  if (e instanceof Error) {
    // OpenAI SDK and API errors often nest the message
    const err = e as Error & { error?: { message?: string }; response?: { data?: { error?: { message?: string } } } };
    return err.error?.message ?? err.response?.data?.error?.message ?? e.message;
  }
  return String(e);
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return new NextResponse("Missing OPENAI_API_KEY (add it to .env)", { status: 500 });

    let form: FormData;
    try {
      form = await req.formData();
    } catch (formErr) {
      return new NextResponse("Request body too large or invalid. Try a smaller Excel file (under 10MB).", { status: 413 });
    }
    const file = form.get("file");

    if (!(file instanceof File)) {
      return new NextResponse("No file uploaded. Please select an .xlsx or .xls file.", { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    let chunks: { id: string; text: string; meta?: Record<string, unknown> }[];
    try {
      chunks = excelToChunks(buf);
    } catch (parseErr) {
      return new NextResponse("Invalid Excel file or unsupported format. Use .xlsx or .xls.", { status: 400 });
    }

    if (chunks.length === 0) {
      return new NextResponse("Could not parse any menu rows from the Excel file. Ensure the sheet has headers and at least one data row.", { status: 400 });
    }

    const client = new OpenAI({ apiKey });
    const embedModel = process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small";

    const texts = chunks.map((c) => c.text);
    const vectors: number[][] = [];

    const batchSize = 64;
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const emb = await client.embeddings.create({
        model: embedModel,
        input: batch
      });
      for (const item of emb.data) vectors.push(item.embedding);
    }

    return NextResponse.json({
      chunks,
      vectors,
      dim: vectors[0]?.length ?? 0
    });
  } catch (e: unknown) {
    const msg = errorMessage(e);
    return new NextResponse(msg || "Server error during menu ingest", { status: 500 });
  }
}
