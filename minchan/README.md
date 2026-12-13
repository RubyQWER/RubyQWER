# มินจัง 💕

แชทบอทแฟนสไตล์ LINE ทำด้วย Next.js + TypeScript + Tailwind และ Claude API

## วิธีรัน

```bash
cd minchan
npm install
cp .env.example .env.local   # แล้วแก้ ANTHROPIC_API_KEY ในไฟล์ .env.local
npm run dev
```

เปิด http://localhost:3000 (บนมือถือในวง Wi‑Fi เดียวกัน ใช้ `http://<IP เครื่อง>:3000`)

## API key

1. สร้าง key ที่ https://platform.claude.com (Settings → API keys)
2. ใส่ใน `minchan/.env.local`:
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```
3. รีสตาร์ท `npm run dev`

key ถูกอ่านเฉพาะฝั่ง server (`app/api/chat/route.ts`) ไม่ถูกส่งไปที่ browser

## โครงสร้าง

- `app/page.tsx` — หน้าแชท (บับเบิล, กำลังพิมพ์..., ล้างแชท, เก็บประวัติใน localStorage)
- `app/api/chat/route.ts` — เรียก Claude Haiku 5.5 (รุ่นถูกสุด ปิด thinking ส่งประวัติแค่ 10 ข้อความล่าสุด) พร้อม system prompt, เวลาปัจจุบัน และแจ้งเมื่อผู้ใช้หายไปเกิน 3 ชม.
- `public/minchan.svg` — รูปโปรไฟล์ (เปลี่ยนเป็นรูปอื่นได้)
