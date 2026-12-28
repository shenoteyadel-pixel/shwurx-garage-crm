alter table public.pn_market_requests add column if not exists expiry_reminded_at timestamptz;
create index if not exists pn_market_quotes_active_valid_idx on public.pn_market_quotes (valid_until) where status = 'active';
