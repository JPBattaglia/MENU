# Walk-in sales routes

Owner, Dec 2, 2026: prospect outreach email stopped (tools/prospects/send.mjs). The weekly prospect finder's
Bay Area results feed the "Walk-in Routes" artifact instead: https://claude.ai/artifact/TD7kiYMkbrjTXvzsQDuzyX
(page + `routes.json`; visit marks live in the artifact's `visits` database collection, keyed by prospect id with
`/` replaced by `_`, and survive republishes). A weekly Claude scheduled task refreshes it.

## Weekly refresh

1. Read the published page and data: Artifact `read` on the URL above (saves the page HTML), and `read` with
   `path: "routes.json"` (the previous routes).
2. Pull the prospects with the Cloudflare D1 connector (database `menu-made-db`, id
   `1387bcdc-e462-41ce-bc6b-5cc1b0a47ad0`). Run this with OFFSET 0, 360, 720, … until a page comes back empty:

   ```sql
   SELECT group_concat(line, char(10)) t FROM (SELECT p.id||'|'||replace(p.name,'|','/')||'|'||coalesce(p.kind,'')||'|'||p.address||'|'||p.city||'|'||replace(replace(replace(replace(replace(replace(replace(replace(p.gaps_json,'"',''),'no_tap_to_call','tel'),'menu_missing','nomenu'),'site_down','down'),'menu_image','img'),'menu_pdf','pdf'),'no_https','http'),'no_phone_layout','nomob')||'|'||substr(p.status,1,2)||'|'||p.score||'|'||coalesce(p.website,'') line FROM prospects p WHERE p.city IN ('San Francisco','Oakland','Berkeley','Alameda','Albany','Emeryville','Daly City','Sausalito','South San Francisco') AND p.status NOT IN ('OPTED_OUT','BOUNCED') AND p.address<>'' AND EXISTS (SELECT 1 FROM json_each(p.gaps_json) j WHERE j.value IN ('menu_pdf','menu_image','menu_missing','no_phone_layout','site_down','no_website')) ORDER BY p.id LIMIT 360 OFFSET 0)
   ```
3. `python3 extract_rows.py rows.txt` (collects those results from the session transcript).
4. `python3 build_routes.py rows.txt <previous routes.json> routes.json`. Existing routes keep their numbers;
   new places become new routes after the last number, or join the scattered list.
5. Republish: Artifact publish with `url` = the artifact, `file_path` = the saved page HTML unchanged, and
   `files: {"routes.json": "<new routes.json>"}`. Leave `capabilities` out so the database stays as it is.
