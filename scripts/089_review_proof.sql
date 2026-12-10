-- Advisor-submitted proof for Google reviews: star rating + screenshot.
-- Only verified reviews that mention the advisor by name count for commission.
alter table public.review_requests
  add column if not exists rating smallint check (rating between 1 and 5),
  add column if not exists screenshot_path text,
  add column if not exists proof_submitted_at timestamptz,
  add column if not exists mentions_advisor boolean not null default false;
