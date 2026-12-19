# Architecture

```mermaid
flowchart LR
 Browser --> Dashboard --> NextRoutes --> Supabase
 NextRoutes --> Providers
 Supabase --> RLS
```

```mermaid
flowchart TD
 Dashboard --> CampaignEditor
 CampaignEditor --> API
 API --> Planner
 API --> Queue
 API --> Research --> Qualification --> Review
 API --> Mail
```

The application renders controls only for enabled capabilities. Routes independently validate the session, workspace and action. Existing V2 score and founder review stay authoritative for V2 outreach. Keep secrets out of client props.
