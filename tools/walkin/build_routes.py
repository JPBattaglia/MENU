#!/usr/bin/env python3
"""Walk-in sales routes (owner, Dec 2, 2026: outreach email stopped; the prospect finder's results become walking routes).

Builds routes.json for the "Walk-in Routes" artifact from the Bay Area prospects in the private database.

  python3 build_routes.py ROWS.txt PREVIOUS_routes.json OUT_routes.json CHECKS.json [OPEN.json]

ROWS.txt: one prospect per line, "id|name|kind|address|city|[gap,gap]|status2|score|website" (the D1 query in README.md).
PREVIOUS_routes.json: the routes.json currently published (or a missing path for a first build).

Existing routes keep their numbers and order, so visit marks and half-walked routes stay put. Stops whose
prospect has dropped out (opted out, bounced, problem fixed, gone) are removed from them. Places not on any
route yet (new finds plus the old scattered list) are clustered into new walks, numbered after the last route;
the rest stay in the scattered list.

CHECKS.json (check_sites.py) decides what is wrong with each website (owner, Dec 15, 2026: the finder's own flags were
often wrong). A place whose site turned out fine is left out. A place whose site couldn't be checked goes to the
"unsure" list with no problem stated, never on a route.

OPEN.json (open_check.py) and not_fit.txt decide whether a place is a prospect at all (owner, Dec 16, 2026: "make sure these
are viable prospects"). Left out: places in not_fit.txt (chains, corporate and club dining rooms), places sharing one website
with two or more others (a chain), and places the city register shows as ended whose website is also gone. A place whose only
problem is a missing or dead website is listed only when the register shows it open; otherwise it goes to "unsure". Coordinates come from OpenStreetMap (api.openstreetmap.org, then Nominatim).
"""
import collections, json, math, re, sys, time, urllib.parse, urllib.request

W = {'taken': 6, 'hacked': 6, 'down': 5, 'no_website': 5, 'social': 4, 'pdf': 4, 'img': 4, 'nomenu': 3, 'nomob': 3, 'tel': 1, 'http': 1}
UA = {'User-Agent': 'MenuMadeRoutes/1.0 (+https://menu-made.com)'}
CITY_GROUP = {'Emeryville': 'Oakland', 'Albany': 'Berkeley'}
CITY_ORDER = {'San Francisco': 0, 'Oakland': 1, 'Berkeley': 2, 'Alameda': 3, 'Daly City': 4, 'South San Francisco': 5, 'Sausalito': 6}
HOODS = {
 'San Francisco': [('Mission',37.7599,-122.4148),('Valencia Corridor',37.7590,-122.4215),('Castro',37.7609,-122.4350),('Noe Valley',37.7502,-122.4337),('Haight-Ashbury',37.7692,-122.4481),('Lower Haight',37.7717,-122.4310),('Hayes Valley',37.7759,-122.4245),('Inner Richmond',37.7830,-122.4645),('Outer Richmond',37.7790,-122.4930),('Inner Sunset',37.7630,-122.4680),('Outer Sunset',37.7553,-122.4950),('Union Square',37.7880,-122.4075),('Financial District',37.7946,-122.3999),('Chinatown',37.7941,-122.4078),('North Beach',37.8003,-122.4100),('Polk Gulch / Russian Hill',37.7960,-122.4210),('Nob Hill',37.7930,-122.4161),('Tenderloin',37.7847,-122.4141),('SoMa',37.7785,-122.4056),('Mission Bay',37.7706,-122.3910),('Dogpatch',37.7605,-122.3880),('Potrero Hill',37.7577,-122.4010),('Bernal Heights',37.7390,-122.4156),('Excelsior',37.7246,-122.4329),('Marina',37.8030,-122.4370),('Cow Hollow',37.7979,-122.4330),('Pacific Heights',37.7910,-122.4350),('Japantown',37.7854,-122.4294),('Western Addition',37.7800,-122.4330),('NoPa',37.7760,-122.4400),('Cole Valley',37.7655,-122.4500),('West Portal',37.7405,-122.4660),('Parkside',37.7425,-122.4870),('Glen Park',37.7337,-122.4337),('Embarcadero',37.7955,-122.3937),("Fisherman's Wharf",37.8080,-122.4177),('Bayview',37.7290,-122.3910),('Duboce Triangle',37.7680,-122.4330),('Civic Center',37.7790,-122.4180),('Presidio Heights',37.7880,-122.4510),('Outer Mission',37.7160,-122.4420)],
 'Oakland': [('Downtown Oakland',37.8044,-122.2711),('Uptown',37.8110,-122.2680),('Oakland Chinatown',37.7990,-122.2720),('Jack London Square',37.7955,-122.2789),('Temescal',37.8350,-122.2630),('Rockridge',37.8440,-122.2510),('Piedmont Ave',37.8250,-122.2550),('Grand Lake',37.8110,-122.2470),('Fruitvale',37.7750,-122.2240),('West Oakland',37.8100,-122.2930),('Emeryville',37.8313,-122.2852),('Old Oakland',37.8020,-122.2760)],
 'Berkeley': [('Downtown Berkeley',37.8700,-122.2680),('Telegraph / Southside',37.8670,-122.2590),('North Shattuck',37.8800,-122.2690),('Elmwood',37.8580,-122.2530),('Fourth Street',37.8700,-122.3000),('Solano Ave',37.8910,-122.2800),('San Pablo Ave',37.8650,-122.2920),('University Ave',37.8700,-122.2850),('Lorin / Adeline',37.8500,-122.2700)]}


def hav(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def get(u):
    err = None
    for _ in range(3):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60))
        except Exception as e:
            err = e; time.sleep(2)
    print('fetch failed:', u[:90], err, file=sys.stderr)
    return None


def geocode(rows, known):
    coords = dict(known)
    need = [r for r in rows if r[0] not in coords]
    nodes = [r[0].split('/')[1] for r in need if r[0].startswith('node/')]
    for i in range(0, len(nodes), 150):
        for e in (get('https://api.openstreetmap.org/api/0.6/nodes.json?nodes=' + ','.join(nodes[i:i + 150])) or {}).get('elements', []):
            if 'lat' in e: coords['node/%d' % e['id']] = (e['lat'], e['lon'])
    for r in need:
        if r[0].startswith('way/') and r[0] not in coords:
            pts = [(e['lat'], e['lon']) for e in (get('https://api.openstreetmap.org/api/0.6/way/%s/full.json' % r[0][4:]) or {}).get('elements', []) if e['type'] == 'node']
            if pts: coords[r[0]] = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
    for r in need:
        if r[0] in coords: continue
        d = get('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + urllib.parse.quote(f'{r[3]}, {r[4]}, CA'))
        time.sleep(1.1)
        if d: coords[r[0]] = (float(d[0]['lat']), float(d[0]['lon']))
    return coords


def plain(why):
    if 'net::' not in why and 'Page.goto' not in why and 'check failed' not in why: return why
    if 'CERT' in why or 'SSL' in why: return 'its security certificate looks wrong from here; your phone may open it fine'
    return 'the site would not open from here; your phone may open it fine'


def stop(p):
    s = dict(id=p['id'], n=p['name'], k=p['kind'], a=p['addr'], c=p['city'], g=p['gaps'], s=p['st'], ll=[round(p['ll'][0], 5), round(p['ll'][1], 5)])
    if p.get('web', '').startswith(('http://', 'https://')): s['w'] = p['web']
    for k, v in (('y', p.get('why')), ('m', p.get('menu')), ('t', p.get('at')), ('o', p.get('note'))):
        if v: s[k] = v
    return s


def order_walk(members):
    cy = (sum(m['ll'][0] for m in members) / len(members), sum(m['ll'][1] for m in members) / len(members))
    start = max(members, key=lambda m: hav(m['ll'], cy))
    order, rest = [start], [m for m in members if m is not start]
    while rest:
        n = min(rest, key=lambda m: hav(order[-1]['ll'], m['ll'])); order.append(n); rest.remove(n)
    improved = True
    while improved:
        improved = False
        for i in range(1, len(order) - 1):
            for k in range(i + 1, len(order)):
                a, b, c = order[i - 1], order[i], order[k]
                d = order[k + 1] if k + 1 < len(order) else None
                old = hav(a['ll'], b['ll']) + (hav(c['ll'], d['ll']) if d else 0)
                new = hav(a['ll'], c['ll']) + (hav(b['ll'], d['ll']) if d else 0)
                if new < old - 1:
                    order[i:k + 1] = order[i:k + 1][::-1]; improved = True
    return order


def describe(r):
    st = r['stops']
    r['dist'] = round(sum(hav(st[i]['ll'], st[i + 1]['ll']) for i in range(len(st) - 1)) * 1.3)
    r['score'] = sum(sum(W.get(g, 0) for g in s['g']) for s in st)
    streets = collections.Counter(
        re.sub(r'^[\d\-;A-Za-z]*\d[\w\-;]*\s+', '', s['a']).replace(' Street', ' St').replace(' Avenue', ' Ave').replace(' Boulevard', ' Blvd')
        for s in st if re.match(r'^\d', s['a']))
    top = [s for s, _ in streets.most_common(2) if s]
    r['name'] = ' & '.join(top) if top else r['city']
    cy = (sum(s['ll'][0] for s in st) / len(st), sum(s['ll'][1] for s in st) / len(st))
    hs = HOODS.get(r['city'])
    r['hood'] = min(hs, key=lambda h: hav(cy, (h[1], h[2])))[0] if hs else r['city']
    return r


MAIN = {'taken', 'hacked', 'down', 'no_website', 'social', 'pdf', 'img', 'nomenu', 'nomob'}   # worth a visit on their own


DEAD = {'taken', 'down', 'no_website', 'social'}          # problems that could also just mean the place has closed
SHARED = re.compile(r'(facebook|instagram|yelp|google|linktr|square\.site|toasttab|doordash|ubereats|grubhub|order\.online|wixsite|weebly)', re.I)


def host(u):
    return urllib.parse.urlparse(u or '').netloc.lower().replace('www.', '')


def main(rows_path, prev_path, out_path, checks_path, open_path=None):
    try: opens = json.load(open(open_path, encoding='utf-8')) if open_path else {}
    except (OSError, ValueError): opens = {}
    not_fit = {}
    try:
        for line in open(__file__.rsplit('/', 1)[0] + '/not_fit.txt', encoding='utf-8'):
            p = line.rstrip('\n').split('|')
            if len(p) >= 2 and not line.startswith('#'): not_fit[p[0]] = p[-1]
    except OSError: pass
    skipped = collections.Counter()
    checks = json.load(open(checks_path, encoding='utf-8'))
    unsure, fine = [], 0
    rows = []
    for line in open(rows_path, encoding='utf-8'):
        p = line.rstrip('\n').split('|')
        if len(p) in (8, 9): rows.append(p)
    try:
        prev = json.load(open(prev_path, encoding='utf-8'))
    except (OSError, ValueError):
        prev = {'routes': [], 'scattered': []}
    known = {s['id']: tuple(s['ll']) for r in prev['routes'] for s in r['stops']}
    known.update({s['id']: tuple(s['ll']) for s in prev['scattered'] + prev.get('unsure', [])})
    coords = geocode(rows, known)

    hosts = collections.Counter(host(r[8]) for r in rows if len(r) > 8 and r[8].strip() and not SHARED.search(r[8]))
    current, seen = {}, set()
    for r in rows:
        if r[0] not in coords: continue
        ll = tuple(coords[r[0]])
        if not (37.4 < ll[0] < 38.1 and -122.7 < ll[1] < -122.0): continue
        dup = (r[1].lower(), r[3].lower())
        if dup in seen: continue
        seen.add(dup)
        web = r[8].strip() if len(r) > 8 else ''
        if web and not re.match(r'https?://', web, re.I): web = 'https://' + web
        c = checks.get(r[0]) or dict(v='unsure', g=[], why='not checked yet')
        gaps, why, o, note = c['g'], plain(c.get('why', '')), opens.get(r[0]) or {}, None
        if c['v'] == 'ok' and not MAIN & set(gaps):
            fine += 1; continue
        if r[0] in not_fit or (web and hosts[host(web)] >= 3):
            skipped['not a fit (chain, corporate or club)'] += 1; continue
        sure = c['v'] == 'ok'
        only_dead = not (MAIN - DEAD) & set(gaps)
        if sure and o.get('st') == 'closed':
            if only_dead:
                skipped['closed for good (city register)'] += 1; continue
            sure, gaps = False, []
            why = 'the city register shows this business ended here' + (f" on {o['end']}" if o.get('end') else '') + (f"; {o['now']} is registered there now" if o.get('now') else '')
        elif sure and only_dead and o.get('st') != 'open':
            sure, gaps = False, []
            why = why + '; could not confirm the place itself is still open'
        elif sure and o.get('st') == 'open':
            note = 'on the city business register as open' + (f", checked {o['at']}" if o.get('at') else '')
        (current.__setitem__ if sure else lambda k, p: unsure.append(p))(r[0], dict(id=r[0], name=r[1], kind=r[2].replace('_', ' '), addr=r[3], city=r[4], gaps=gaps if sure else [], st=r[6], ll=ll, w=sum(W.get(g, 0) for g in gaps), web=web,
            why=why, menu=c.get('menu') if sure and {'pdf', 'img'} & set(gaps) else None, at=c.get('at'), note=note))

    # 1. Existing routes: same numbers and order; refresh each stop's details, drop the ones no longer current.
    routes, placed = [], set()
    for r in prev['routes']:
        stops = [stop(current[s['id']]) for s in r['stops'] if s['id'] in current]
        if len(stops) < 4: continue          # too thin for a walk; its stops are clustered again below
        placed.update(s['id'] for s in stops)
        routes.append(describe(dict(no=r['no'], city=r['city'], stops=stops)))
    # 2. Everything not on a route yet is clustered into new walks.
    groups = collections.defaultdict(list)
    for p in current.values():
        if p['id'] not in placed: groups[CITY_GROUP.get(p['city'], p['city'])].append(p)
    next_no = max([r['no'] for r in routes] + [0]) + 1
    new_routes, left = [], []
    for city, ps in groups.items():
        un = set(range(len(ps)))
        while un:
            dens = {i: sum(1 for j in un if hav(ps[i]['ll'], ps[j]['ll']) < 400) for i in un}
            s = max(un, key=lambda i: (dens[i], ps[i]['w']))
            near = sorted((j for j in un if hav(ps[s]['ll'], ps[j]['ll']) < 750), key=lambda j: hav(ps[s]['ll'], ps[j]['ll']))[:14]
            if len(near) < 5:
                left.extend(ps[j] for j in un); break
            for j in near: un.discard(j)
            new_routes.append(describe(dict(city=city, stops=[stop(m) for m in order_walk([ps[j] for j in near])])))
    new_routes.sort(key=lambda r: (CITY_ORDER.get(r['city'], 9), -r['score']))
    for r in new_routes:
        r['no'] = next_no; next_no += 1
    routes += new_routes
    out = dict(routes=routes, scattered=[stop(m) for m in sorted(left, key=lambda m: (m['city'], -m['w']))],
               unsure=[stop(m) for m in sorted(unsure, key=lambda m: (m['city'], m['name']))])
    json.dump(out, open(out_path, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    old_ids = set(known)
    print(f"{len(routes)} routes ({len(new_routes)} new), {sum(len(r['stops']) for r in routes)} stops, "
          f"{len(out['scattered'])} scattered, {len(out['unsure'])} unsure, {fine} left out because their site is fine, {dict(skipped)} also left out; {len([i for i in current if i not in old_ids])} places new since last build, "
          f"{len([i for i in old_ids if i not in current])} dropped; {len(rows) - len(coords.keys() & {r[0] for r in rows})} without coordinates")


if __name__ == '__main__':
    main(*sys.argv[1:6])
