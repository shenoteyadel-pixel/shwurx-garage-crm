alter table public.pn_market_requests add column if not exists buyer_reminded_at timestamptz;
create index if not exists pn_market_requests_buyer_remind_idx on public.pn_market_requests (closes_at) where buyer_reminded_at is null and status in ('open','partially_awarded');
