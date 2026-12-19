# Discovery and research

```mermaid
flowchart TD
 Plan --> Map
 Plan --> Intent
 Plan --> Procurement
 Map --> Deduplicate
 Intent --> Deduplicate
 Procurement --> Deduplicate
 Deduplicate --> Website --> PublicContacts --> DNS --> Qualification
```

The initial allocation is 40/30/30 across maps, intent and government. Inactive channels are removed and shares renormalized with largest remainders. Underfilled searches can leave a shortfall. The UI reports qualified opportunities separately. The existing buyer agent requires an exact quotation, validates the candidate index and filters direct selling and unsafe sources.

Configure operator-reviewed boxes in V3_REGIONS as an object mapping exact locations to [south,west,north,east] spanning at most one degree per axis. Import a JSON object with up to 500 Overpass elements, under 450 KB. For a disconnected rehearsal use 100/0/0 and a matching private category. For recurring maps use a permitted HTTPS Overpass instance. Do not bulk-query shared public services. Never use public Nominatim for this workflow. Preserve [OpenStreetMap attribution and licence](https://www.openstreetmap.org/copyright) on exported map-derived data.

A directory entry cannot qualify on its own. Source keys, references and normalized branch locations reduce repeats. Existing CRM rules may merge non-tender opportunities sharing a name. Human company linking remains available. Website research is opt-in for permitted sites only. HTTPS, DNS-pinned public IPv4, a 512 KB response limit, robots checks, no redirects and bounded same-origin pages constrain access. No CAPTCHA, browser automation or login bypass. Inaccessible pages produce unknown capability. Website observations and generated excerpts are untrusted.

Results are bounded by current query and provider limits. Inspect failed jobs and retry after correcting configuration. A run can contain fewer unique qualified companies than requested. No padding occurs.
