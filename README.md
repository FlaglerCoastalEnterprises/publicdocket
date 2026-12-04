# PublicDocket

Search engine for Flagler County, FL public meetings and agendas.
Owned by Flagler Coastal Enterprises LLC.

- `public/` is the website. Every push to `main` is deployed by Cloudflare automatically.
- `wrangler.jsonc` tells Cloudflare how to publish `public/`.
- Archive: after any change to the data in `public/index.html`, commit it, then run `node scripts/build-archive.mjs` and commit the regenerated `public/archive/` and `public/data/` files. The script rebuilds the archive from every committed version of the page, so past meetings are kept even after they drop off the homepage.

## Shared source list
- `public/data/sources.json` is the one source list for PublicDocket and On The Record (live at /data/sources.json). The daily source scout maintains it: add or update entries, never delete them; set `"status":"check"` on dead links. Other sites read it and don't edit it.
- Before every push, run `node scripts/check-data.mjs`. It fails if any open-data file stops parsing or loses a field, body key or source URL.
