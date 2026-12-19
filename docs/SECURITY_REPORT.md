# Review branch, 18 December

Local PGlite exercised account isolation, membership changes, founder-only approval, the second user's inability to read founder token or message rows, reply suppression and prevention of re-opening an already sent draft. Crypto tests reject altered ciphertext and incorrect scope. Browser OTP cases use mocks. Anonymous Production checks returned 401 for four POSTs and agent GET. There was no signed-in two-account hosted test, real recovery, session expiry, mailbox authorization or cross-workspace export trial. Do not infer hosted security acceptance from these results.

# Campaign release security verification · 17 December

Local PostgreSQL fixtures exercise buyer evidence, score arithmetic, owner-only review, designated founder approval, latest contact permission, stale draft rejection, tenant separation, campaign claim replay and denial of unapproved providers. The browser exposes a manual email link only for approved, matched contacts. There is no automatic delivery integration. Keep confidential material out of prompts. No application key belongs in client props.

Source URLs are display links and public evidence inputs. Model content is rendered as text. Provider fetches use fixed endpoints and reject redirects. Filters are allowlisted, approvals are checked by database triggers, campaign provider lists are validated and false claims remain subject to issuer review. These checks cannot certify content accuracy or protect a person following an untrusted link. Anonymous production home and guard checks are separate from hosted tenant isolation, SMTP, permissions, concurrency and recovery tests. Remaining controls require isolated accounts. Never use a live buyer as a test recipient. No broad security guarantee.

## Production checks

Real signup verification and sign-out passed. In a read-only transaction two existing owner identities were exercised under PostgreSQL authenticated role with scoped claims. Neither could see foreign lead, draft, activity or campaign rows. The designated founder check succeeded only in the intended workspace. The hosted DB had no shared membership for a live team test. Local rollback fixtures tested same-workspace collaboration and revocation. Cross-account HTTP sessions, hosted write isolation, recovery and negative OTP delivery remain open.

## Historical report

# Security assessment

PASSED locally for tested paths. No claim of a complete security audit or absence of critical vulnerabilities.

- Authentication precedes model and search access. Workspace reads use the caller JWT. Fixed provider origins and disabled redirects prevent arbitrary server fetches. The app never directly fetches discovered sites. Source links reject credentials, non-HTTP schemes, common local names and numeric IP forms. Browser links still require human caution.
- Prompts separate untrusted data and system instructions. Provider credentials remain in headers. Server checks filters, known capabilities, data lengths, excerpt indices and exact single-page matches. Untrusted prose can still mislead a reviewer. Only approved wording choices and quoted evidence enter the grounded message generator. Human edits require another saved version and approval.
- The limited process cache separates callers and coalesces requests for two minutes. Quota reservations precede attempts and errors count. Cache hits are free. A multi-instance system can still duplicate requests. Provider limits and billing settings need independent review.
- SQL applies RLS, owner verification, immutable source fields, revision history, exact quotes, expiry and score validation. A verified email needs an owner activity matching published contact evidence. No mailbox ownership verification is performed. The credibility of saved pages and activity notes depends on honest reviewers. Workspace users can submit research text. Snippets have no cryptographic provenance. Malicious privileged users, aliases, ambiguous dates and stale external pages remain risks.
- Existing approvals are preserved as history. The current database review and draft revision are required for recording a send. A mail client already opened outside the app cannot be recalled. No automatic delivery integration exists.
- npm audit reported zero known production vulnerabilities during this run. Hosted RLS, real SMTP, production permissions and end-to-end schema compatibility still require controlled acceptance.
