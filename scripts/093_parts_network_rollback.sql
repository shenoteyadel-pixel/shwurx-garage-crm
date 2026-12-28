-- Rollback for 093_parts_network. STAGING ONLY. Deletes every Parts Network table and its data.
--   select set_config('swurx.target_env', 'staging', false);
--   -- then run this file in the same session.
-- The storage bucket is left in place if it still holds files; empty it first to remove it.

begin;

do $$ begin
  if coalesce(current_setting('swurx.target_env', true), '') <> 'staging' then
    raise exception 'Refusing to roll back 093: set swurx.target_env = staging first.';
  end if;
end $$;

drop view if exists public.pn_supplier_performance;

drop function if exists public.pn_claim_transition(uuid, text, int, text, text);
drop function if exists public.pn_decide_approval(uuid, boolean);
drop function if exists public.pn_public_passport(text);
drop function if exists public.pn_audit_verify();

drop table if exists public.pn_notifications;
drop table if exists public.pn_api_nonces;
drop table if exists public.pn_approvals;
drop table if exists public.pn_claim_events;
drop table if exists public.pn_claim_evidence;
drop table if exists public.pn_claims;
drop table if exists public.pn_warranty_certificates;
drop table if exists public.pn_passport_events;
drop table if exists public.pn_passport_photos;
drop table if exists public.pn_passports;
drop table if exists public.pn_warranty_policies;
drop table if exists public.pn_supplier_brand_authorizations;
drop table if exists public.pn_documents;
drop table if exists public.pn_transactions;
drop table if exists public.pn_quotations;
drop table if exists public.pn_parts_requests;
drop table if exists public.pn_scoring_weights;
drop table if exists public.pn_suppliers;
drop table if exists public.pn_memberships;
drop table if exists public.pn_organizations;
-- The append-only triggers block TRUNCATE/DELETE but not DROP TABLE.
drop table if exists public.pn_audit_log;

drop function if exists public.pn_audit(text, text, text, jsonb);
drop function if exists public.pn_audit_chain();
drop function if exists public.pn_audit_immutable();
drop function if exists public.pn_flag_duplicate_serial();
drop function if exists public.pn_is_passport_supplier(uuid);
drop function if exists public.pn_has_role(uuid, text[]);
drop function if exists public.pn_is_member(uuid);
drop function if exists public.pn_is_staff();

delete from storage.buckets b
 where b.id = 'parts-network-docs'
   and not exists (select 1 from storage.objects o where o.bucket_id = b.id);

commit;
