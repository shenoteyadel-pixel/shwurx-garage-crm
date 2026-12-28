alter table public.pn_market_matches add column if not exists reminded_at timestamptz;
create index if not exists pn_market_requests_open_closes_idx on public.pn_market_requests (closes_at) where status in ('open','partially_awarded');
