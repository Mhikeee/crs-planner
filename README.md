# CRS Schedule Planner

An unofficial schedule and wishlist planner for UP Diliman.

**[Open the planner](https://mhikeee.github.io/crs-planner/)**

Choose a term and enter required or optional courses. The planner reads the
public CRS catalog, applies your time and program filters, and shows up to three
distinct schedules and a ranked wish list. Copy the class codes and add them
directly in CRS. GitHub Pages does not sign in, auto-add, or save rankings.
RUPP subject links are provided for reference; the web planner does not fetch
ratings.

## How the live catalog loads

GitHub Pages serves the files in `docs/`. `docs/feed-config.js` points to a
read-only HTTPS feed. That feed fetches live pages from
[`crs.upd.edu.ph/schedule/`](https://crs.upd.edu.ph/schedule/), accepts only
term and course queries, and allows the GitHub Pages origin. Responses can be
cached in your browser for up to two minutes; no catalog snapshots are
published to this repository.

The CRS website does not expose its catalog directly to other browser origins,
so the feed is needed even though the schedule calculations run in-browser.
`feed/worker.mjs` is the feed source and can also be deployed as a standalone
Cloudflare Worker. If moving hosts, update `docs/feed-config.js` to point to
the new Worker’s HTTPS `/public-crs` URL. Do not send CRS passwords, cookies,
or account requests through the feed.
