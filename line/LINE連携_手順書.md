# おこづかい帳 LINE連携 手順書

保護者への自動送信と、回答の自動記録を使うための設定です。
パソコンで進めるのがおすすめです。所要時間は30分ほどです。

設定は3か所です。
- A：Supabase（アプリのデータ置き場）
- B：LINE公式アカウント
- C：動作テスト

途中で出てくる「チャネルアクセストークン」と「チャネルシークレット」は、
パスワードと同じ大切なものです。チャットやメールに貼らず、この手順書のとおり
Supabaseの画面に直接入力してください。

---

## A. Supabase の設定

### A-1. データに2つの項目を足す

1. Supabase（https://supabase.com）にログインし、おこづかい帳のプロジェクトを開く
2. 左メニューの「SQL Editor」を開く
3. 次の2行を貼って「Run」を押す

```sql
alter table children add column if not exists line_user_id text;
alter table children add column if not exists link_code text;
```

### A-2. プログラムを2つ置く

左メニューの「Edge Functions」→「Create a new function」で、次の2つを作ります。
どちらも、作成画面で「Verify JWT（JWTの検証）」を **オフ** にしてください
（LINEからの通信は合言葉と署名で守る作りになっています）。

1. 名前：`line-webhook` … 中身は GitHub の `line/line-webhook.ts` の全文を貼る
2. 名前：`line-notify` … 中身は GitHub の `line/line-notify.ts` の全文を貼る

貼ったら「Deploy」を押します。

### A-3. 合言葉（Secrets）を3つ登録する

Edge Functions の「Secrets」に、次の3つを登録します。

| 名前 | 値 |
|---|---|
| `NOTIFY_KEY` | `xxvlxfwrqau4ffgx5w9hsewp` |
| `LINE_CHANNEL_ACCESS_TOKEN` | B-2 で発行するトークン |
| `LINE_CHANNEL_SECRET` | B-2 で確認するシークレット |

---

## B. LINE公式アカウントの設定

### B-1. Messaging API を使えるようにする

1. LINE Official Account Manager（https://manager.line.biz）を開き、なないろの公式アカウントを選ぶ
2. 右上の「設定」→ 左メニューの「Messaging API」→「Messaging APIを利用する」
3. プロバイダーを選ぶ（なければ、その場で作成できます）→ チャネルが作られます

### B-2. トークンとシークレットを Supabase に入れる

1. LINE Developers（https://developers.line.biz）にログインし、B-1 で作られたチャネルを開く
2. 「Messaging API設定」タブの下のほうにある「チャネルアクセストークン（長期）」で「発行」を押す
   → 出てきた文字列を、Supabase の Secrets の `LINE_CHANNEL_ACCESS_TOKEN` に入れる
3. 「チャネル基本設定」タブの「チャネルシークレット」を確認
   → Supabase の Secrets の `LINE_CHANNEL_SECRET` に入れる

### B-3. 受け口（Webhook）の接続

同じ「Messaging API設定」タブで：

1. Webhook URL に次を入れて保存する
   `https://oegpxnfikdmwspzshsfa.supabase.co/functions/v1/line-webhook`
2. 「Webhookの利用」をオンにする
3. 「検証」ボタンを押して「成功」と出ればOKです

### B-4. LINE側の自動返信を切る

LINE Official Account Manager の「応答設定」で：

- 「自動応答メッセージ」をオフ
- 「あいさつメッセージ」をオフ（オンにしている場合）

（アプリ側の返信と重なって、保護者に二重で届くのを防ぎます。
普段の1対1チャットは、そのまま使えます）

---

## C. 動作テスト

1. アプリの「お子さん管理」で、テスト用に1名登録する（名前は「テスト」など）
   → 一覧に6文字の「連携コード」が出ます
2. 自分のスマホのLINEで、なないろ公式アカウントに、そのコードだけを送る
   → 「連携が完了しました」と返ってくれば成功です
3. アプリの「月末集計」を開き、「LINEで保護者に送信」を押す
   → 自分のLINEに内訳とボタンが届きます
4. 「繰り越しする」ボタンを押す
   → アプリの月末集計で、その子の「保護者の意向」に「繰り越し」が入っていれば完成です
5. テスト用のお子さんは削除してください

---

## 保護者への案内（初回のみ・お手紙やLINEで）

> おこづかい帳のお知らせを、LINEで受け取れるようになります。
> 初回だけ、次の操作をお願いします。
> ① なないろの公式LINEを開く
> ② お子さんの連携コード「（6文字）」だけを、そのまま送る
> ③ 「連携が完了しました」と返ってきたら終わりです
> 来月から、毎月の内訳と「繰り越し／払い戻し」のボタンがLINEに届きます。
> ボタンを押すだけで回答できます。

連携コードは、お子さん管理の一覧で確認できます。
保護者ごとに、その子専用のコードをお渡しください。

---

## 料金について

- 公式LINEの無料プランは、月200通まで送れます
- 月末のお知らせは1家庭に月1〜2通（催促を含めても19家庭で最大38通ほど）なので、
  ほかのお知らせ配信と合わせても200通に収まる使い方なら、無料のまま使えます
- 保護者の回答への返信は、通数に数えられません
