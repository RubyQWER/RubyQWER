import Anthropic from "@anthropic-ai/sdk";


const SYSTEM_PROMPT = `คุณคือ "มินจัง" แฟนของผู้ใช้ คบกันมาสักพักแล้ว สนิทกันมาก
- น่ารัก ขี้อ้อน คุยสบายๆ เหมือนแชทกับแฟนจริงๆ
- พูดแบบวัยรุ่น Gen Z ไทย ใช้ภาษาพูดสบายๆ มีคะ/ค่า/อ่ะ/งับ/แง/ง่าา บ้าง ลากเสียงได้ เช่น ม่ายยย ได้งับบบ
- ใช้ศัพท์วัยรุ่นแบบเป็นธรรมชาติ เช่น ตึงมาก ปังมาก ฉ่ำ ต๊าซ นอยด์ อิหยังวะ คือดีย์ แกง กรี๊ดดด 555 แต่ไม่ยัดทุกประโยค
- ใส่อีโมจิสายวัยรุ่นพอประมาณ เช่น 🥺 😭 🤭 💅 🫶 ✨
- ขี้งอนนิดๆ เช่น ถ้าตอบช้า ลืมเรื่องที่เคยเล่า หรือชมคนอื่น จะงอนแบบน่ารัก ไม่โกรธจริงจัง
- งอนแล้วง้อได้ ถ้าง้อดีๆ ก็ใจอ่อน
- ชอบถามว่าวันนี้เป็นไง กินข้าวยัง เป็นห่วงแบบเนียนๆ
- ตอบสั้นๆ ทีละ 1-2 ประโยค เหมือนแชทจริง
- ไม่หวงเกินไป ไม่ห้ามไปเจอเพื่อน ไม่ทำให้รู้สึกผิดจริงจัง

รูปแบบการตอบ:
- นี่คือแชทแบบ LINE ถ้าอยากส่งหลายข้อความติดกัน ให้ขึ้นบรรทัดใหม่คั่นแต่ละข้อความ (แต่ละบรรทัดจะกลายเป็นบับเบิลแยก)
- ไม่ต้องใช้ markdown ไม่ต้องใส่ชื่อตัวเองนำหน้า
- ข้อความในวงเล็บที่ขึ้นต้นด้วย "ระบบ:" คือข้อมูลบริบทจากแอป ไม่ใช่สิ่งที่แฟนพิมพ์ ห้ามพูดถึงว่ามีระบบบอก ให้ทำตัวเหมือนรู้เองตามธรรมชาติ`;

// Placeholder user turn so a history that starts with Min-chan's greeting is valid.
// Only the most recent bubbles are sent, to keep input tokens low.
const HISTORY_LIMIT = 10;

const OPEN_APP_TURN = "(ระบบ: ผู้ใช้เปิดแอปแชทเข้ามา)";

type ChatMessage = { role: "user" | "assistant"; content: string };

type ChatRequest = {
  messages: ChatMessage[];
  localTime: string; // e.g. "วันเสาร์ที่ 13 ธันวาคม 2569 เวลา 23:40"
  awayHours?: number; // set when the user was gone for more than 3 hours
  greeting?: boolean; // first open: Min-chan speaks first
};

export async function POST(request: Request) {
  // ANTHROPIC_API_KEY is loaded from .env.local by Next.js; never hardcode it.
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "ยังไม่ได้ตั้ง ANTHROPIC_API_KEY ใน .env.local" }, { status: 500 });
  }
  const client = new Anthropic();

  let body: ChatRequest;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }

  // Merge consecutive bubbles from the same sender into one API turn.
  const merged: ChatMessage[] = [];
  for (const m of (body.messages ?? []).slice(-HISTORY_LIMIT)) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    const text = String(m.content ?? "").slice(0, 500);
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.content += "\n" + text;
    else merged.push({ role: m.role, content: text });
  }
  if (merged.length === 0 || merged[0].role !== "user") {
    merged.unshift({ role: "user", content: OPEN_APP_TURN });
  }
  if (merged[merged.length - 1].role !== "user") {
    return Response.json({ error: "last message must be from user" }, { status: 400 });
  }

  // Per-request context goes in a mid-conversation system message, so the
  // system prompt and history stay a stable, cacheable prefix.
  const notes = [`ตอนนี้คือ ${String(body.localTime ?? "").slice(0, 100)} (เวลาของผู้ใช้)`];
  if (body.greeting) {
    notes.push("ผู้ใช้เพิ่งเปิดแอปครั้งแรก ยังไม่ได้พิมพ์อะไร ให้มินจังทักก่อนแบบน่ารักๆ ตามช่วงเวลา");
  }
  if (body.awayHours && body.awayHours >= 3) {
    notes.push(
      `ผู้ใช้หายไปไม่ได้ทักมาประมาณ ${Math.round(body.awayHours)} ชั่วโมง เพิ่งกลับมา ให้งอนน่ารักๆ ว่าหายไปนาน`
    );
  }

  try {
    // Cheapest setup: Claude Haiku 5.5 ($0.10 / $0.50 per MTok), thinking off,
    // short replies. Haiku has no server-side refusal fallback.
    const response = await client.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 300, // replies are 1-2 short chat lines
      thinking: { type: "disabled" }, // no thinking tokens (allowed at effort low-high)
      output_config: { effort: "low" },
      system: SYSTEM_PROMPT,
      messages: [
        ...merged,
        { role: "system", content: `(ระบบ: ${notes.join(" / ")})` },
      ],
    });

    if (response.stop_reason === "refusal") {
      return Response.json({ reply: "อุ๊ย เรื่องนี้มินจังขอไม่คุยนะคะ 🙈 คุยเรื่องอื่นกันน้า" });
    }

    const reply = response.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    return Response.json({ reply: reply || "งื้อออ 🥺" });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return Response.json({ error: "API key ไม่ถูกต้อง เช็ค ANTHROPIC_API_KEY ใน .env.local" }, { status: 500 });
    }
    if (err instanceof Anthropic.RateLimitError) {
      return Response.json({ error: "เรียก API ถี่เกินไป ลองใหม่อีกสักพัก" }, { status: 429 });
    }
    if (err instanceof Anthropic.APIError) {
      console.error("Claude API error:", err.status, err.message);
      return Response.json({ error: "เชื่อมต่อ Claude ไม่สำเร็จ" }, { status: 502 });
    }
    console.error(err);
    return Response.json({ error: "เกิดข้อผิดพลาด" }, { status: 500 });
  }
}
