# Enquiry capture staging foundation

Source lineage: approved migration/source, based on calculator QA preview commit 6791213bbbf4f3a6a98269d8c59790fb628d3d4a. This branch does not change current website copy, prices, UI, existing email-draft flow, production domains or the main branch.

The new POST /api/enquiry endpoint is disabled by default. It requires LEAD_CAPTURE_ENABLED=true, LEAD_HOSTNAME (exact staging hostname), LEADS_DB (dedicated D1 binding), and TURNSTILE_SECRET (server-only secret). It rejects incorrect origins, missing consent, malformed/oversized bodies, incorrect Turnstile hostname/action, duplicate tokens and failed writes. It returns received only after storage succeeds. No email is sent. The database schema is db/enquiries.sql; the endpoint stores name, email, message, UK/US market, one-use token hash, ID and time. No IP or raw challenge token is stored by the application.

Next steps before activation:
1. Provision an isolated private staging D1 database, apply the schema, and bind it to Preview only. Configure Turnstile for the exact staging hostname and action newclearus_enquiry; keep secret in Cloudflare.
2. Build explicit Submit enquiry UI, including informed privacy/retention wording and a separate draft fallback, and confirm user-facing copy. Use synthetics only in test.
3. Add per-route abuse controls, verify duplicate handling, failure states and accessibility on the actual host, restrict admin/CRM retrieval to authorised staff, establish retention and deletion procedures, and verify operational notification separately.
4. Obtain approval before enabling production, creating a public lead storage workflow, or changing DNS. No bindings, secrets, actual customer records, or outbound emails are introduced by this branch.

Local validation: node --test tests/enquiry.test.mjs (12 mocked tests passed); SQLite schema smoke test passed. Actual Cloudflare hosting, Turnstile and D1 integration have not been tested, and the browser form is not wired to the endpoint. Do not represent this as an operational CRM.