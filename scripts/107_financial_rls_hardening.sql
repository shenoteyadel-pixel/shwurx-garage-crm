-- 107: Financial RLS hardening.
-- Policy-only change: no table data is read, changed or deleted.
-- Rollback: scripts/107_financial_rls_hardening_rollback.sql

begin;

-- 1. approval_requests had a single "allow everything" policy (qual = true),
--    so any signed-in user, including customers, could read and edit every
--    approval request and its totals. Customers approve through the
--    SECURITY DEFINER RPCs get_approval_by_token / submit_item_approval,
--    which are not affected by these policies.
drop policy if exists approval_requests_all on public.approval_requests;

create policy approval_requests_select on public.approval_requests
  for select using (
    public.has_perm('quotations.view')
    or public.has_perm('invoices.view')
    or exists (
      select 1 from public.jobs j
      where j.id = approval_requests.job_id and public.owns_customer(j.customer_id)
    )
  );

create policy approval_requests_insert on public.approval_requests
  for insert with check (
    public.has_perm('quotations.create') or public.has_perm('quotations.edit')
  );

create policy approval_requests_update on public.approval_requests
  for update
  using (public.has_perm('quotations.edit') or public.has_perm('quotations.approve'))
  with check (public.has_perm('quotations.edit') or public.has_perm('quotations.approve'));

create policy approval_requests_delete on public.approval_requests
  for delete using (public.has_perm('quotations.edit'));

-- 2. Quotations: staff need quotations.view. Customers see only quotations
--    for their own jobs. Workshop staff who can merely see the job no longer
--    receive quotation rows (prices, VAT, totals).
drop policy if exists quotations_select on public.quotations;
create policy quotations_select on public.quotations
  for select using (
    public.has_perm('quotations.view')
    or exists (
      select 1 from public.jobs j
      where j.id = quotations.job_id and public.owns_customer(j.customer_id)
    )
  );

drop policy if exists quotation_items_select on public.quotation_items;
create policy quotation_items_select on public.quotation_items
  for select using (
    exists (
      select 1 from public.quotations q
      where q.id = quotation_items.quotation_id
        and (
          public.has_perm('quotations.view')
          or exists (
            select 1 from public.jobs j
            where j.id = q.job_id and public.owns_customer(j.customer_id)
          )
        )
    )
  );

-- 3. job_addons: previously anyone with jobs.view_assigned could read the
--    add-ons (with prices) of every job. Now limited to jobs the user can see.
drop policy if exists job_addons_select on public.job_addons;
create policy job_addons_select on public.job_addons
  for select using (
    public.has_perm('jobs.view_all')
    or public.has_perm('quotations.view')
    or public.job_visible(job_id)
  );

-- job_addons_write was an ALL policy, and ALL policies also grant SELECT, so
-- jobs.update_status (technicians) could still read every job's add-ons.
-- Split it into write-only policies, scoped to jobs the user can see.
drop policy if exists job_addons_write on public.job_addons;
create policy job_addons_insert on public.job_addons
  for insert with check (
    public.has_perm('quotations.create') or public.has_perm('quotations.edit') or public.has_perm('jobs.edit')
    or (public.has_perm('jobs.update_status') and public.job_visible(job_id))
  );
create policy job_addons_update on public.job_addons
  for update
  using (
    public.has_perm('quotations.create') or public.has_perm('quotations.edit') or public.has_perm('jobs.edit')
    or (public.has_perm('jobs.update_status') and public.job_visible(job_id))
  )
  with check (
    public.has_perm('quotations.create') or public.has_perm('quotations.edit') or public.has_perm('jobs.edit')
    or (public.has_perm('jobs.update_status') and public.job_visible(job_id))
  );
create policy job_addons_delete on public.job_addons
  for delete using (
    public.has_perm('quotations.create') or public.has_perm('quotations.edit') or public.has_perm('jobs.edit')
    or (public.has_perm('jobs.update_status') and public.job_visible(job_id))
  );

commit;
