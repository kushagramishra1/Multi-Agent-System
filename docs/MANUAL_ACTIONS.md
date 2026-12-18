# Acceptance tasks for 18 December

1. Give an independent reviewer only the blank CSV. Open each issuer URL and check buyer identity, requirement, eligibility, amendments and deadline on the review date. Preserve columns id through deadline. Fill expectedRelevant with true only for an open, eligible requirement matching software development. Otherwise use false. Choose High priority, Medium priority, Low priority or Not relevant. Enter reviewer, ISO reviewDate and a specific rationale of at least eight characters. Use eligibility eligible/ineligible/unknown, identity confirmed, sourceChecked yes and status open/closed/cancelled/unknown. Quarantine unverifiable rows. Never assert confirmation to pass validation. Replace invalid records only in a separately frozen version.
2. Save privately as `.benchmark/reviewer.csv`. Run `python scripts/review-register.py .benchmark/reviewer.csv`, then follow [the comparison protocol](SCORING_MODEL_COMPARISON.md). Keep the private files outside commits.
3. Configure an isolated database and accounts as below. Set distinct Preview server credentials and worker digest. Apply both [review migrations](CONTROLLED_AUTOMATION.md). The production-linked Preview intentionally refuses workspace operations. Use a separate authorized non-commercial scheduler target for a real timed trial. Keep Production paused.
4. For optional Gmail follow [the setup guide](MAILBOX_INTEGRATION.md). Approve no external message during testing. Confirm dashboards and a suitable host before commercial use.

# Actions requiring a person

1. **Founder designation completed on Production.** Do not repeat the insert there. For a fresh test environment, confirm the founder's Supabase user UUID and matching workspace UUID privately. A database administrator should check the selected account holds the owner role, then bind the two values in a privileged SQL session after the campaign migration. Never distribute a service key. Do not grant founder status to all owners.

```sql
insert into kryntel_private.founders(workspace_id,user_id)
select workspace_id,user_id from public.workspace_members
where workspace_id=$1 and user_id=$2 and role='owner';
```

Require exactly one inserted row. Sign in again and check founder status. Recheck eligibility and review each positive claim. Verify the published contact and channel permission, then approve an exact draft. A new recipient or revision needs fresh approval. No messages are sent by the application.

2. **Hosted QA.** Production can be checked read-only. For lifecycle and OTP tests create a separate Supabase project, apply migrations in order, configure isolated Preview URL, anon key, PREVIEW_SUPABASE_REF, LOGIN_LOOKUP_KEY and separate provider keys. Keep Preview cron off. Configure allowed origins, username lookup, six-digit templates and SMTP as in MANUAL_SETUP.md. Supply a test-only database connection through local TEST_DATABASE_URL and authorized test addresses. Verify signup, invalid and expired codes, recovery, logout and session expiry. Test a member in the founder workspace and a separate owner in a different workspace. Never copy production records into that project.
3. **Provider permissions.** Check each account's billing and commercial terms. Disable paid recharge. Enable Exa only after confirmation. Record actual receipts by provider in INR. Keep acquisition schedules off on Hobby. On a permitted host, bind a high-entropy worker secret and its database hash, choose authorized providers, schedule one query and verify start, checkpoint, completion, pause and retry logs.
4. **Independent review.** Make a private copy of benchmark/independent-review.csv. Assign a reviewer who has not seen predictions. Inspect every issuer link, deadline, amendment, identity, eligibility and quote. Follow ACCURACY_REPORT.md. Add reviewed India, international non-procurement, outsourcing and partnership cohorts before generalizing.
5. **Rehearsal.** Obtain an eligible buyer and permission to use a professional channel. Complete the two rehearsals and sign the runbook. Confirm an appropriate commercial host before using real customer or business data for acquisition.
