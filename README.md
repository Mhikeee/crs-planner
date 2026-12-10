# CRS Schedule Planner

An unofficial schedule and wishlist planner for UP Diliman.

**[Open the planner](https://mhikeee.github.io/crs-planner/)**

Choose a term and enter required or optional courses. The planner reads the
public CRS catalog, applies your time and program filters, and shows up to three
distinct schedules and a ranked wish list. Live RUPP professor ratings are
used after schedule fit, eligibility, and seat availability. When an instructor
has no clear match or RUPP is unavailable, the planner still works using CRS.

For Chrome on **Windows and macOS**, install the
[CRS Planner Assistant extension](https://github.com/Mhikeee/crs-planner/releases/tag/chrome-v1.0.0)
once. On the planner, click **Open CRS Assistant**, then sign in directly
in the official CRS tab, open Preenlistment, and confirm **Auto-add ranked wishes**.
The extension does not save rankings for you.

You can also copy the codes to enter them manually, or export the ranked wishlist and
import it into the [Windows helper](https://github.com/Mhikeee/crs-planner/releases/latest).
The helper runs Playwright on your computer. You sign in in its separate Edge
window, approve adding classes, and save rankings yourself in CRS.

## How the live catalog loads

GitHub Pages serves the files in `docs/`. `docs/feed-config.js` points to a
read-only HTTPS feed. That feed fetches live pages from
[`crs.upd.edu.ph/schedule/`](https://crs.upd.edu.ph/schedule/), accepts only
term and course queries, and allows the GitHub Pages origin. Responses can be
cached in your browser for up to two minutes; no catalog snapshots are
published to this repository.

The same read-only feed also returns public RUPP name, score, and review-count
aggregates from the By Subject lookup. The website does not send account data
to either source.

The CRS website does not expose its catalog directly to other browser origins,
so the feed is needed even though the schedule calculations run in-browser.
`feed/worker.mjs` is the feed source and can also be deployed as a standalone
Cloudflare Worker. If moving hosts, update `docs/feed-config.js` to point to the
new Worker’s HTTPS `/public-crs` and `/public-rupp` URLs.
