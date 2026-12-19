# Gmail setup for an isolated pilot

1. Use a test Google Cloud project and enable Gmail API. Configure consent and test users. Review [Google scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) and applicable verification requirements.
2. Create a Web OAuth client with redirect URI matching NEXT_PUBLIC_APP_URL plus /api/mail exactly. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET server-side. Supply MAIL_KEY as 32 random bytes encoded in base64. Preserve the same key across instances. Confirm GMAIL_STANDARD_ONLY only after reviewing the project tier. Never reuse Supabase OTP credentials.
3. Keep V3_DRY_RUN=true and V3_LIVE_SENDING=false. Enable inbox sync, verification, outreach and sending flags in an isolated environment for dry-run review. Confirm V3_GMAIL_FREE_CONFIRMED only after provider checks. Connect read-only for monitoring, or explicitly authorize read and send in Activity for a test lead. Existing read-only grants require disconnect and reconsent. The app verifies the sending profile.
4. Verify the published contact and permission in the CRM. Complete eligibility, source recheck and founder approval of the current draft. Verify the exact business address using the individual Power action. Review the sender, recipient time zone, subject, body and step before separate approval. Business hours are weekdays 09–17 local time. Review each subsequent step independently.
5. Sync reads at most 25 matching messages in the selected window. Reply classifications use local rules. Review suggested responses manually. An out-of-office response also pauses sending. Acceptance is unconfirmed delivery. An uncertain result requires reconciliation against Gmail history. Never blindly retry or erase its reservation.

```mermaid
flowchart LR
 PublishedAddress --> DNS --> Power --> Eligibility --> DraftApproval
 DraftApproval --> StepApproval --> InboxSync --> Checks
 Checks --> DryRun
 Checks --> Reservation --> Gmail --> Accepted
 Gmail --> Uncertain --> ManualReview
 InboxSync --> Reply --> Hold
```

Live dispatch also requires production Vercel, V3_DRY_RUN=false and V3_LIVE_SENDING=true. Leave live mode off pending external acceptance. The API uses [Gmail message submission](https://developers.google.com/workspace/gmail/api/guides/sending). No real provider acceptance has been tested.
See [background automation](AUTOMATION_SETUP.md) for optional inbox polling and independent approval of background follow-ups. Both are disabled by default.
