#!/usr/bin/env python3
"""Is each San Francisco or Berkeley place still a registered, open business?  (owner, Dec 16, 2026: "make sure these are viable prospects")

  python3 open_check.py ROWS.txt OPEN.json

Looks each street address up in the city's public register of business locations (San Francisco: data.sf.gov, dataset g8m3-pdis; Berkeley: data.cityofberkeley.info, rwnf-bu3w, active licences only) and
compares names. Result per id: st = open (a matching business is registered there with no end date), closed (every matching
registration there has ended; `end` is the date, `now` the business registered there since), or unknown (no matching name,
no street number, or not in San Francisco). Only "closed" removes a place; "unknown" claims nothing.
"""
import datetime, difflib, json, re, sys, time, unicodedata, urllib.parse, urllib.request

GENERIC = set('the and of a an at by sf san francisco restaurant restaurants cafe caffe coffee bar grill kitchen house shop co company inc llc bistro lounge pub bakery pizza pizzeria sushi tea room deli market food foods cuisine'.split())


def norm(t):
    t = unicodedata.normalize('NFKD', t or '').encode('ascii', 'ignore').decode().lower().replace('&', ' and ')
    return re.sub(r"[^a-z0-9 ]", '', t.replace("'", ''))


def same(a, b):
    a, b = norm(a), norm(b)
    sa, sb = a.replace(' ', ''), b.replace(' ', '')
    if not sa or not sb: return False
    if len(min(sa, sb, key=len)) >= 5 and (sa in sb or sb in sa): return True
    ta, tb = [w for w in a.split() if w not in GENERIC], [w for w in b.split() if w not in GENERIC]
    if ta and tb and (set(ta) <= set(tb) or set(tb) <= set(ta)) and len(''.join(min(ta, tb, key=len))) >= 3: return True
    return difflib.SequenceMatcher(None, sa, sb).ratio() >= 0.8


def get(u):
    for k in range(4):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'MenuMadeRoutes/1.0 (+https://menu-made.com)'}), timeout=40))
        except Exception as e: time.sleep(2 + 3 * k)
    return None


def lookup(name, addr, city='San Francisco'):
    m = re.match(r'\s*(\d+)\s*[A-Za-z]?(?:\s*[-;,/]\s*\d+\w*)?\s+(?:[NSEW]\.?\s+)?([A-Za-z0-9\']+)', addr or '')
    if not m: return dict(st='unknown', why='no street number')
    num, street = m.group(1), m.group(2).upper().replace("'", "''")
    if city == 'Berkeley':   # Berkeley publishes only licences that are active now
        d = get('https://data.cityofberkeley.info/resource/rwnf-bu3w.json?$limit=200&$where=' + urllib.parse.quote(f"b1_address1 like '{num}%' and b1_address1 like '% {street}%'"))
        if d is None: return dict(st='unknown', why='register did not answer')
        here = [x for x in d if re.match(rf'{num}[A-Za-z]?\s', x.get('b1_address1', '') + ' ')]
        mine = [x for x in here if same(name, x.get('dba', '')) or same(name, x.get('b1_business_name', ''))]
        if mine: return dict(st='open', as_=mine[0].get('dba') or mine[0].get('b1_business_name'))
        food = [x for x in here if re.search(r'^7225|^7224|^3118|^4452', x.get('naics', '')) or re.search(r'RESTAURANT|CAFE|BAR|BAKERY|FOOD', x.get('busdesc', ''))]
        return dict(st='unknown', why='name not in the register at this address', n=len(here))
    q = f"upper(full_business_address) like '{num}%' and upper(full_business_address) like '% {street}%' and upper(city) like 'SAN FRAN%'"
    d = get('https://data.sf.gov/resource/g8m3-pdis.json?$limit=400&$where=' + urllib.parse.quote(q))
    if d is None: return dict(st='unknown', why='register did not answer')
    here = [x for x in d if re.match(rf'{num}[A-Za-z]?(\s*-\s*\d+)?\s', x.get('full_business_address', '') + ' ')]
    mine = [x for x in here if same(name, x.get('dba_name', '')) or same(name, x.get('ownership_name', ''))]
    live = lambda x: not x.get('location_end_date') and not x.get('dba_end_date') and not x.get('administratively_closed')
    if any(live(x) for x in mine): return dict(st='open', as_=next(x['dba_name'] for x in mine if live(x)))
    if not mine: return dict(st='unknown', why='name not in the register at this address', n=len(here))
    end = max((x.get('location_end_date') or x.get('dba_end_date') or '')[:10] for x in mine)
    after = sorted((x for x in here if live(x) and x not in mine and (x.get('location_start_date') or '')[:10] >= end[:4]), key=lambda x: x.get('location_start_date') or '')
    return dict(st='closed', end=end, now=after[-1]['dba_name'] if after else None)


if __name__ == '__main__':
    try: out = json.load(open(sys.argv[2]))
    except (OSError, ValueError): out = {}
    today = datetime.date.today().isoformat()
    for line in open(sys.argv[1], encoding='utf-8'):
        p = line.rstrip('\n').split('|')
        if len(p) < 8 or p[4] not in ('San Francisco', 'Berkeley'): continue
        o = out.get(p[0])
        if o and o.get('n_') == p[1] and (datetime.date.today() - datetime.date.fromisoformat(o['at'])).days < (60 if o['st'] == 'open' else 13): continue
        out[p[0]] = {**lookup(p[1], p[3], p[4]), 'at': today, 'n_': p[1]}
    json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False, separators=(',', ':'))
    import collections; print(collections.Counter(o['st'] for o in out.values()))
