// おこづかい帳 LINE送信（Supabase Edge Function）
// アプリの月末集計画面から呼ばれ、保護者へ個別にLINEを送る。
//  body: { "ym": "2026-12", "mode": "send" }   … 全員（連携済み）に内訳とボタンを送信
//        { "ym": "2026-12", "mode": "remind" } … 未回答の人だけに催促を送信
// 必要な Secrets: LINE_CHANNEL_ACCESS_TOKEN / NOTIFY_KEY
// （SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY は自動で入ります）

const LINE_TOKEN = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN")!;
const NOTIFY_KEY = Deno.env.get("NOTIFY_KEY")!;
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUDGET_PER_DAY = 100;

async function sb(path: string) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
  });
  const t = await r.text();
  return t ? JSON.parse(t) : [];
}

async function push(to: string, messages: unknown[]) {
  const r = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${LINE_TOKEN}`,
    },
    body: JSON.stringify({ to, messages }),
  });
  if (!r.ok) console.error("LINE push error:", r.status, await r.text());
  return r.ok;
}

const yen = (n: number) => "¥" + n.toLocaleString();

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  if (req.headers.get("x-function-key") !== NOTIFY_KEY) {
    return new Response("forbidden", { status: 403 });
  }
  const { ym, mode } = await req.json();
  if (!ym) return new Response("ym required", { status: 400 });

  const [yy, mm] = ym.split("-").map(Number);
  const nextYm = mm === 12 ? `${yy + 1}-01` : `${yy}-${String(mm + 1).padStart(2, "0")}`;
  const [children, entries] = await Promise.all([
    sb("children?order=created_at"),
    sb(`entries?date=gte.${ym}-01&date=lt.${nextYm}-01&select=child_id,date,price`),
  ]);
  const monthEntries = entries.filter((e: any) => e.date.startsWith(ym));
  const [y, m] = ym.split("-").map(Number);

  let sent = 0;
  const unlinked: string[] = [];
  const alreadyAnswered: string[] = [];

  for (const c of children) {
    if (!c.line_user_id) { unlinked.push(c.name); continue; }
    if (mode === "remind" && c.parent_choice) { alreadyAnswered.push(c.name); continue; }
    const mine = monthEntries.filter((e: any) => e.child_id === c.id);
    const days = new Set(mine.map((e: any) => e.date)).size;
    const used = mine.reduce((s: number, e: any) => s + e.price, 0);
    const carry = c.carry_over || 0;
    const bal = carry + BUDGET_PER_DAY * days - used;

    const summary =
      `${c.name}さんのおこづかい帳（${m}月分）です。\n` +
      `前月繰越 ${yen(carry)}／今月のおやつ ${yen(used)}（${days}日分）／残高 ${yen(bal)}\n` +
      (mode === "remind"
        ? "来月への繰り越しか、払い戻しか、お知らせください。"
        : "来月の予算は、残高をどうするか教えてください。");

    const ok = await push(c.line_user_id, [
      {
        type: "template",
        altText: summary,
        template: {
          type: "buttons",
          title: `おこづかい帳 ${m}月分`,
          text: summary.slice(0, 160),
          actions: [
            {
              type: "postback",
              label: "繰り越しする",
              data: `action=choice&child=${c.id}&choice=carry&ym=${ym}`,
              displayText: "繰り越しします",
            },
            {
              type: "postback",
              label: "払い戻しを希望",
              data: `action=choice&child=${c.id}&choice=refund&ym=${ym}`,
              displayText: "払い戻しを希望します",
            },
          ],
        },
      },
    ]);
    if (ok) sent++;
  }

  return new Response(
    JSON.stringify({ sent, unlinked, alreadyAnswered }),
    { headers: { "Content-Type": "application/json" } },
  );
});
