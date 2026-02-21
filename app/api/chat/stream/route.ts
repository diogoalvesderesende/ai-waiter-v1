import OpenAI from "openai";
import { NextResponse } from "next/server";
import { guardSystemPrompt, waiterSystemPrompt } from "@/lib/prompts";

export const runtime = "nodejs";

type Mode = "embed_only" | "chat";

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return new NextResponse("Missing OPENAI_API_KEY", { status: 500 });

  const body = await req.json().catch(() => null);
  if (!body) return new NextResponse("Invalid JSON", { status: 400 });

  const mode: Mode = body.mode;

  const client = new OpenAI({ apiKey });
  const embedModel = process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small";
  const chatModel = process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini";

  // 1) Embed-only mode (client requests query embedding)
  if (mode === "embed_only") {
    const query = String(body.query ?? "").trim();
    if (!query) return new NextResponse("Missing query", { status: 400 });

    const emb = await client.embeddings.create({ model: embedModel, input: query });
    return NextResponse.json({ queryVector: emb.data[0].embedding });
  }

  // 2) Chat streaming mode (SSE)
  if (mode !== "chat") return new NextResponse("Invalid mode", { status: 400 });

  const messages = Array.isArray(body.messages) ? body.messages : [];
  const context: string[] = Array.isArray(body.context) ? body.context : [];

  const lastUser = [...messages].reverse().find((m: { role?: string }) => m?.role === "user")?.content ?? "";
  if (!String(lastUser).trim()) return new NextResponse("Missing user message", { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: string) => {
        controller.enqueue(encoder.encode(`event: ${event}\n`));
        controller.enqueue(encoder.encode(`data: ${data.replace(/\n/g, "\\n")}\n\n`));
      };

      try {
        send("status", "Checking relevance…");

        // Guard check (Chat Completions for broad SDK compatibility)
        const guard = await client.chat.completions.create({
          model: chatModel,
          messages: [
            { role: "system", content: guardSystemPrompt },
            { role: "user", content: `Customer message: ${lastUser}` }
          ]
        });

        const guardText = (guard.choices[0]?.message?.content ?? "").trim();
        const onTopic = guardText === "True";

        if (!onTopic) {
          send("status", "Off-topic");
          send("delta", "Sorry — I can only help with questions about the menu, food, or ordering.");
          send("done", "");
          controller.close();
          return;
        }

        send("status", "Retrieving menu items…");
        await new Promise((r) => setTimeout(r, 120));

        send("status", "Generating…");

        const system = waiterSystemPrompt();
        const contextBlock = context.length
          ? `MENU CONTEXT:\n${context.map((c) => `- ${c}`).join("\n")}`
          : `MENU CONTEXT:\n(No menu context provided. Ask a short follow-up question if needed.)`;

        const chatMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
          { role: "system", content: system },
          { role: "system", content: contextBlock },
          ...messages.map((m: { role: string; content: string }) => ({
            role: m.role as "user" | "assistant" | "system",
            content: String(m.content ?? "")
          }))
        ];

        const streamResponse = await client.chat.completions.create({
          model: chatModel,
          messages: chatMessages,
          stream: true
        });

        for await (const chunk of streamResponse) {
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) send("delta", delta);
        }

        send("done", "");
        controller.close();
      } catch (e: unknown) {
        const err = e instanceof Error ? e.message : "unknown";
        send("delta", `\n\n(Error: ${err})`);
        send("done", "");
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
}
