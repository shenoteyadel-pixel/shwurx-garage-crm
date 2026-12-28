# SWURX Parts Network — AI, Security & Warranty (Preview build)

Status: **demonstration only**. Runs on in-memory demo data inside the preview. No database migrations, no paid services, no production deploy. Production release needs explicit owner approval.

## Where it lives

| Area | Route | Code |
| --- | --- | --- |
| Overview + supplier scoring (configurable weights) | `/parts-network` | `lib/parts-network/scoring.ts`, `anomalies.ts` |
| AI Parts Intelligence (EN/AR) | `/parts-network/assistant` | `app/api/parts-network/assistant/route.ts`, `catalog.ts` |
| Digital Parts Passports | `/parts-network/passports` | `passport.ts`, `authenticity.ts` |
| Public QR passport (no login) | `/passport/[token]` | `toPublicPassport()` |
| Warranty policies + certificates | `/parts-network/warranty` | `warranty.ts` |
| Warranty claims, disputes, appeals | `/parts-network/claims` | `claims.ts` |
| Security centre (audit chain, approvals, MFA) | `/parts-network/security` | `security.ts`, `access.ts` |
| SWURX AI Control Centre | `/parts-network/control` | `metrics.ts` |
| Integrations registry | shown on overview | `integrations.ts` |

All `/parts-network` pages require a signed-in CRM staff user (existing Supabase auth). Inside the module, staff can switch between **demo personas** (workshop, supplier, customer, admin) to see organisation isolation working. Personas only act on demo data.

## Safety rules built into the code

- **AI never invents OEM numbers.** The assistant can only return part numbers from a catalog tool lookup. Every answer shows a confidence level and a source. Fitment is never "guaranteed".
- **AI never rejects claims.** It sorts evidence, lists missing documents, flags possible duplicates and suggests inspection steps. Approve/reject needs an authorised human with MFA and a written reason.
- **No "counterfeit" label from AI.** Parts are only: independently verified, supplier-declared, unverified, or flagged for investigation.
- **No manufacturer warranty claim without documents.** Policies of type manufacturer are only shown when a supporting document is on file.
- **Public QR page** shows warranty status only. No supplier price, no customer name, VIN is masked. Tokens are HMAC-signed; a forged token returns 404.
- **Best offer, not cheapest.** Suppliers with unverified trade licences can be quoted but are never recommended.

## Security controls (implemented in preview)

- Role + organisation access checks on every read and write (`authorize()`), server side.
- MFA required for sensitive actions (claim decisions, payouts, supplier approval).
- Two-person approval queue for sensitive operations (requester cannot approve own request).
- Signed, expiring document URLs bound to the viewer's organisation.
- API request signing with timestamp + nonce (replay protection).
- Sliding-window rate limiting.
- Tamper-evident hash-chained audit log (any edit breaks the chain and is detected).
- Upload screening by file signature (blocks disguised executables) + size limits.
- Per-record locks + version checks so two people cannot overwrite the same claim.

## Tests

`npx tsx --test tests/parts-network.test.ts` — 12 tests, all passing: weights, best-offer logic, org isolation, claim permissions/MFA/version conflicts, duplicate claims, public passport privacy, no-counterfeit verdict, signed URLs, replay protection, audit tamper detection, upload screening, concurrent updates.

## Integrations — what is needed for production

| Capability | Status in preview | Needed for production |
| --- | --- | --- |
| VIN decoding | Uses existing CarsXE key if present, else demo decode | Licensed VIN data contract (CarsXE already configured) |
| OEM catalogs / supersessions | Demo catalog | Licensed EPC access (e.g. TecDoc, PartsLink24, brand EPCs) |
| Photo OCR of part numbers | AI vision, results marked "unverified" | Keep human confirmation; optional dedicated OCR |
| Manufacturer serial verification | Not available → "supplier-declared" | Brand verification APIs where offered |
| Recall alerts | Demo feed | Official recall sources (e.g. NHTSA, brand bulletins, UAE MoIAT) |
| Payments, refunds, commissions, disputes | Design only, no money moves | Stripe Connect (licensed provider) with delayed payouts; no own escrow; no card data stored |
| Malware scanning | File-signature screening | Real AV scanner (e.g. ClamAV service or cloud scanning) |
| Passkeys | Not enabled | Enable in Supabase Auth / WebAuthn |
| Data storage | In-memory, resets on restart | Supabase tables with RLS per organisation (migration still to be written; **nothing run**) |
| Backups / recovery | Not applicable to demo | Supabase PITR + a tested restore drill |
| Notifications (advisor, parts, finance) | Logged in audit trail | Resend email / WhatsApp via existing D360 |

## Database migration (staging)

Files: `scripts/093_parts_network.sql` and `scripts/093_parts_network_rollback.sql`.

1. Open the Supabase SQL editor of the **staging** project (not live).
2. Run `select set_config('swurx.target_env', 'staging', false);`
3. In the same session, paste and run `093_parts_network.sql`. It stops with an error if step 2 was skipped.
4. To undo: set the same flag, then run `093_parts_network_rollback.sql`. This deletes all Parts Network data.

Tested in a throwaway Postgres (43 checks): the staging guard, re-running the migration, org isolation, claim workflow order and version checks, two-person approvals, duplicate serial and invoice detection, the public QR data limits, the tamper-evident audit log, and rollback.

## Required before go-live

1. Set `PARTS_NETWORK_SIGNING_SECRET` (32+ chars). Production refuses to start without it.
2. Owner approves the Supabase migration and RLS policies; run on staging first.
3. Sign data licences (VIN, EPC, recall).
4. Set up Stripe Connect and legal review of payout timing.
5. Add real malware scanning and passkeys.
6. Security review and a restore test.
7. Owner gives written approval to release.

## Known limits

- Demo data resets when the server restarts.
- Personas are a demo tool, not real accounts.
- AI answers depend on the demo catalog; real fitment needs licensed data.
