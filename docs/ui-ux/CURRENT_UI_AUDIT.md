# Workspace audit • 32a780b

The source is feature/kryntel-v3. Production uses a different compatibility build. This branch covers both paths provided by the current working implementation. There is one page at / with 12 internal views, a shared workspace loader and dialogs. View changes do not create browser routes. The loader resolves the first membership, checks owner and founder separately, then reads leads, drafts and activity. There is no workspace switcher, separate notification service or standalone inbox.

Inspected the Next layout, API entry points, all component modules, both style sheets, flag switches and the workspace and acquisition Playwright flows. A local browser opened all 12 views with mock auth, six synthetic organizations, two drafts, four events, founder flags and empty campaign history. [Baseline images](screenshots/before) use test records only. Desktop and mobile viewport checks covered 360, 390, 768, 1024, 1280, 1440 and 1920 pixels. No document overflow appeared in this baseline fixture. This does not exercise long real data or external services.

| Area | Observation | Design response |
|---|---|---|
| Entry and navigation | Dashboard opens Reports. Opportunities is the initial view. Five links and an overflow menu hide contact, source and follow-up tools. | A Home overview above the existing queue, grouped sidebar and mobile drawer. |
| Search | Big illustrated shortcuts and a second path precede two search forms. The founder campaign panel touches its edges. | Compact workflow shortcuts, separate campaign and one-time tasks and grouped campaign preferences. |
| Leads | On mobile the first row is below two sets of summary controls. A long centered profile mixes evidence, hypotheses and contacts. | Compact navigation, mobile cards, a detail drawer, explicit score labels and grouped evidence. |
| Communication | Suggested copies, recorded drafts, pending approvals and reply classifications share one long scroll. | Separate review context, reply labels, editable copies and explicit manual decision controls. |
| Results | Reports mix usage, logs and outcomes. V3 rates can be unavailable. | Keep supplied metrics and nest technical logs. Avoid extrapolating outcomes. |
| Access | Low contrast supporting text, unlabeled icon closes, no general dialog focus containment and masked passwords. | Visible focus, dialog keyboard handling, accessible names and visibility toggles. |
| Settings | Company and provider settings share the appearance flyout. Credentials alone cannot prove availability. | Labeled groups, explicit test status and a scrollable panel. |

The V2 search workflow reviews a plan before running. V3 previews the campaign before creation and uses existing pending processing. The review workflow verifies evidence, saves an exact version and separates founder approval from sending. No extra reads should be needed to present this information.
