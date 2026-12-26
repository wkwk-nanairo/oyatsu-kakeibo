// おこづかい帳 LINE Webhook（Supabase Edge Function）
// 役割:
//  1) 保護者が連携コード（6文字）をLINEで送ると、そのLINEとお子さんを紐付ける
//  2) 保護者が「繰り越し／払い戻し」ボタンを押すと、アプリの parent_choice に記録する
// 連携コードでもボタンでもない通常のメッセージには何も返信しない（普段の1対1チャットに影響しない）
// 必要な Secrets: LINE_CHANNEL_ACCESS_TOKEN / LINE_CHANNEL_SECRET
// （SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY は自動で入ります）

const LINE_TOKEN = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN")!;
const LINE_SECRET = Deno.env.get("LINE_CHANNEL_SECRET")!;
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function sb(path: string, opt: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...opt,
    headers: {
      "Content-Type": "application/json",
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      ...(opt.headers || {}),
    },
  });
  const t = await r.text();
  return t ? JSON.parse(t) : [];
}

async function reply(replyToken: string, text: string) {
  await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${LINE_TOKEN}`,
    },
    body: JSON.stringify({
      replyToken,
      messages: [{ type: "text", text }],
    }),
  });
}

async function verifySignature(body: string, signature: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(LINE_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return expected === signature;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const body = await req.text();
  const sig = req.headers.get("x-line-signature") || "";
  if (!(await verifySignature(body, sig))) {
    return new Response("invalid signature", { status: 401 });
  }
  const data = JSON.parse(body);
  for (const ev of data.events || []) {
    const userId = ev.source?.userId;
    if (!userId) continue;

    // --- 連携コードの受付（テキストメッセージ） ---
    if (ev.type === "message" && ev.message?.type === "text") {
      const code = (ev.message.text || "").trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(code)) continue; // コード以外は無視（返信しない）
      const rows = await sb(`children?link_code=eq.${code}&select=id,name`);
      if (rows.length) {
        await sb(`children?id=eq.${rows[0].id}`, {
          method: "PATCH",
          body: JSON.stringify({ line_user_id: userId }),
        });
        await reply(
          ev.replyToken,
          `連携が完了しました。\n${rows[0].name}さんのおこづかい帳のお知らせを、このLINEにお送りします。`,
        );
      } else {
        await reply(
          ev.replyToken,
          "コードが見つかりませんでした。お手紙に書かれた6文字のコードをご確認ください。",
        );
      }
    }

    // --- 繰り越し／払い戻しボタンの受付 ---
    if (ev.type === "postback") {
      const params = new URLSearchParams(ev.postback.data || "");
      if (params.get("action") !== "choice") continue;
      const childId = params.get("child");
      const choice = params.get("choice") === "refund" ? "払い戻し" : "繰り越し";
      const rows = await sb(`children?id=eq.${childId}&select=id,name,line_user_id`);
      if (rows.length && rows[0].line_user_id === userId) {
        await sb(`children?id=eq.${childId}`, {
          method: "PATCH",
          body: JSON.stringify({ parent_choice: choice }),
        });
        await reply(
          ev.replyToken,
          `「${choice}」で承りました。ありがとうございます。\n変更したい場合は、なないろまでご連絡ください。`,
        );
      }
    }
  }
  return new Response("ok");
});
