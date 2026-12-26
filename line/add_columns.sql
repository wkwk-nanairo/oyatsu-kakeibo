-- おこづかい帳 LINE連携用（Supabaseの SQL Editor で1回だけ実行してください）
alter table children add column if not exists line_user_id text;
alter table children add column if not exists link_code text;
