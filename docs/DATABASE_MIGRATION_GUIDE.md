# Supabase migration

Follow [production deployment and recovery](PRODUCTION_DEPLOYMENT_GUIDE.md) and [founder setup](MANUAL_ACTIONS.md). Fresh installations require every migration in filename order. On existing databases reconcile direct SQL changes with CLI history before applying only pending migrations.

1. Confirm the target reference in Supabase Settings and take a restorable backup of schema, auth and data. Rehearse restoration in an isolated project. Pause campaigns and workspace writes during cutover.
2. In SQL Editor check migration history with `select version from supabase_migrations.schema_migrations order by version;` if managed by CLI. For editor installs also inspect actual tables, triggers and functions. Never blindly replay files. A new project needs every migration in filename order. Before V2, verify the eight preceding migrations through 20261216000000_username_login.sql.
3. Review and run [20261216010000_v2.sql](../supabase/migrations/20261216010000_v2.sql) as one transaction in the isolated project. It replaces two checks and quota and outreach functions, adds review fields, revision guards, claims, history, feedback, evaluations, draft retirement and a search view. It preserves existing data. Old leads must be reviewed before reuse. Legacy incomplete scores may need owner correction before edits.
4. After V2, apply [20261217010000_buyer_intent.sql](../supabase/migrations/20261217010000_buyer_intent.sql) once. It requires a buying signal rating of at least two with a linked excerpt and adds safeguards for legacy outreach. Run supabase/tests/v2.sql only in a disposable migrated database. It rolls back. The older SQL fixtures target the previous schema and are exercised automatically before the new migration by npm test. Verify two-account separation, quotas, owner review, source links, superseded and unapproved send rejection and reapproval.
5. After backup, authorization and staging success, apply only pending reviewed SQL in production. Confirm RLS on each added table, check row counts against backup and use a controlled account for acceptance. Keep primary keys and audit history intact. If the transaction fails, roll back and inspect the first error. Do not reset or delete records. See deployment guide for rollback.


## Migration troubleshooting

Provider controls enforce uniqueness after URL tracking parameters are normalized. If the index fails, roll back and review duplicates with the owner. Preserve evidence and linked drafts. Correct historical unscored leads beyond research before validating the scored_pipeline constraint. Restrict enrollment to intended users because confirmed accounts receive workspaces and members can reserve provider quota.
