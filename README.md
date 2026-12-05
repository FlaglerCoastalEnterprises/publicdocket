# PublicDocket

Search engine for Flagler County, FL public meetings and agendas.
Owned by Flagler Coastal Enterprises LLC.

- `public/` is the website. Every push to `main` is deployed by Cloudflare automatically.
- `wrangler.jsonc` tells Cloudflare how to publish `public/`.
- Archive: after any change to the data in `public/index.html`, commit it, then run `node scripts/build-archive.mjs` and commit the regenerated `public/archive/` and `public/data/` files. The script rebuilds the archive from every committed version of the page, so past meetings are kept even after they drop off the homepage.

## Shared source list
- The source list lives in github.com/FlaglerCoastalEnterprises/sources (sources.json; the daily source scout maintains it). `public/data/sources.json` here is a published copy: each daily run copies it from that repo unchanged. Don't edit it here.
- Before every push, run `node scripts/check-data.mjs`. It fails if any open-data file stops parsing or loses a field, body key or source URL.

## Calendar feeds and change log
- After any run that changes `public/data/meetings.json`, run `node scripts/generate-calendars.mjs` before pushing, and commit the regenerated `public/calendars/`, `public/data/changes.json` and `public/data/snapshots/meetings-prev.json` with the data change. The script rebuilds the subscribable calendar feeds (one per Flagler body, plus `all-flagler.ics`) from meetings.json and logs new, moved and canceled meetings and newly posted agendas into `public/data/changes.json`, which the Sunday PublicDocket Weekly draft reads for its "Changes this week" section.
