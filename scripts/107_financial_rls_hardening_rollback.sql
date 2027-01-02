-- Rollback for 107, 106 and Ahmed's role change.
-- Restores policies exactly as captured before the change (2027-01-02T09:26:11.417Z).
-- Policy/permission only: no business data is touched.
begin;
drop policy if exists approval_requests_select on public.approval_requests;
drop policy if exists approval_requests_insert on public.approval_requests;
drop policy if exists approval_requests_update on public.approval_requests;
drop policy if exists approval_requests_delete on public.approval_requests;
drop policy if exists quotations_select on public.quotations;
drop policy if exists quotation_items_select on public.quotation_items;
drop policy if exists job_addons_select on public.job_addons;
drop policy if exists job_addons_insert on public.job_addons;
drop policy if exists job_addons_update on public.job_addons;
drop policy if exists job_addons_delete on public.job_addons;
drop policy if exists approval_requests_all on public.approval_requests;
create policy approval_requests_all on public.approval_requests as PERMISSIVE for ALL to public using (true) with check (true);
drop policy if exists job_addons_select on public.job_addons;
create policy job_addons_select on public.job_addons as PERMISSIVE for SELECT to public using ((has_perm('jobs.view_all'::text) OR has_perm('jobs.view_assigned'::text) OR job_visible(job_id)));
drop policy if exists job_addons_write on public.job_addons;
create policy job_addons_write on public.job_addons as PERMISSIVE for ALL to public using ((has_perm('quotations.create'::text) OR has_perm('quotations.edit'::text) OR has_perm('jobs.edit'::text) OR has_perm('jobs.update_status'::text))) with check ((has_perm('quotations.create'::text) OR has_perm('quotations.edit'::text) OR has_perm('jobs.edit'::text) OR has_perm('jobs.update_status'::text)));
drop policy if exists quotation_items_select on public.quotation_items;
create policy quotation_items_select on public.quotation_items as PERMISSIVE for SELECT to public using ((EXISTS ( SELECT 1
   FROM quotations q
  WHERE ((q.id = quotation_items.quotation_id) AND (has_perm('quotations.view'::text) OR job_visible(q.job_id))))));
drop policy if exists quotations_select on public.quotations;
create policy quotations_select on public.quotations as PERMISSIVE for SELECT to public using ((has_perm('quotations.view'::text) OR job_visible(job_id)));
delete from public.role_permissions where role = 'workshop_engineer';
update public.profiles set role = 'master_technician' where id = '1f905ca0-9f51-4c73-ac56-e262af6da150';
commit;
