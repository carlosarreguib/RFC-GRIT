-- Decision 2026-12-14: stock-break alerts are shown only inside the app (no email, no cron),
-- so the state/log tables and the per-user opt-in are no longer needed.
drop table if exists public.alert_log;
drop table if exists public.stock_alert_state;
alter table public.profiles drop column if exists alerts_opt_in;
