# Walk-in sales routes

Owner, Dec 2, 2026: prospect outreach email stopped (tools/prospects/send.mjs). The weekly prospect finder's
Bay Area results feed the "Walk-in Routes" artifact instead: https://claude.ai/artifact/TD7kiYMkbrjTXvzsQDuzyX
(page + `routes.json` + `checks.json` + `open.json`; visit marks live in the artifact's `visits` database collection, keyed by prospect id with
`/` replaced by `_`, and survive republishes). A weekly Claude scheduled task refreshes it.

## Weekly refresh

1. Read the published page and data: Artifact `read` on the URL above (saves the page HTML), and `read` with
   `path: "routes.json"` (the previous routes) `path: "checks.json"` (the previous website checks) and `path: "open.json"` (the previous open-or-closed lookups).
2. Pull the prospects with the Cloudflare D1 connector (database `menu-made-db`, id
   `1387bcdc-e462-41ce-bc6b-5cc1b0a47ad0`). Run this with OFFSET 0, 360, 720, … until a page comes back empty:

   ```sql
   SELECT group_concat(line, char(10)) t FROM (SELECT p.id||'|'||replace(p.name,'|','/')||'|'||coalesce(p.kind,'')||'|'||p.address||'|'||p.city||'|'||replace(replace(replace(replace(replace(replace(replace(replace(p.gaps_json,'"',''),'no_tap_to_call','tel'),'menu_missing','nomenu'),'site_down','down'),'menu_image','img'),'menu_pdf','pdf'),'no_https','http'),'no_phone_layout','nomob')||'|'||substr(p.status,1,2)||'|'||p.score||'|'||coalesce(p.website,'') line FROM prospects p WHERE p.city IN ('San Francisco','Oakland','Berkeley','Alameda','Albany','Emeryville','Daly City','Sausalito','South San Francisco') AND p.status NOT IN ('OPTED_OUT','BOUNCED') AND p.address<>'' AND EXISTS (SELECT 1 FROM json_each(p.gaps_json) j WHERE j.value IN ('menu_pdf','menu_image','menu_missing','no_phone_layout','site_down','no_website')) ORDER BY p.id LIMIT 360 OFFSET 0)
   ```
3. `python3 extract_rows.py rows.txt` (collects those results from the session transcript).
4. `python3 -W ignore check_sites.py rows.txt checks.json --minutes 8`, run again until it prints `0 places still unchecked`
   (start from the published `checks.json`, so only new, unclear and older results are looked at again; needs Playwright with
   Chromium, Pillow and tesseract). Owner, Dec 15, 2026: the finder's own flags were often wrong (it reads pages without a browser),
   so this opens every site as a phone would and decides what is wrong with it. It names a problem only when it saw one:
   a photo of a menu counts only if menu text can be read in the picture, and "no menu" only after the site's own pages were
   looked through. Anything unclear is `unsure`, with no claim. Entries with `"hand": 1` were settled by eye.
5. `python3 open_check.py rows.txt open.json` (start from the published `open.json`). Owner, Dec 16, 2026: "make sure these
   are viable prospects". It looks each San Francisco and Berkeley address up in the city's public business register and
   says whether a business of that name is registered there as open, has ended (San Francisco only), or can't be told.
6. `python3 build_routes.py rows.txt <previous routes.json> routes.json checks.json open.json`. Existing routes keep their
   numbers; new places become new routes after the last number, or join the scattered list. Left out: places whose site is
   fine, places in `not_fit.txt` (chains, corporate and club dining rooms, judged by eye; add a line to drop one for good),
   places sharing a website with two or more others, and places the register shows as ended whose website is gone too.
   `unsure` ones, and places with only a dead or missing website that the register doesn't show as open, go to the page's
   "Couldn't confirm" list. A route left with fewer than 4 stops is dissolved.
7. Republish the page HTML unchanged with the new `routes.json`, `checks.json` and `open.json`. Leave `capabilities` out so
   the database stays as it is.
