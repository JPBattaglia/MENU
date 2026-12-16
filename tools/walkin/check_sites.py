#!/usr/bin/env python3
"""Accurate website checks for the Walk-in Routes page (owner, Dec 15, 2026: "many of the websites are different than
what it says ... please make sure these are more accurate").

  python3 check_sites.py ROWS.txt CHECKS.json [--max-age DAYS] [--limit N] [--shots DIR]

The weekly finder reads pages without a browser, so it calls a site "down" when the site only refused the request, and
"no menu" or "menu is photos" when a menu needs a script to show. This opens each place's website in a real phone-sized
browser, follows its menu links and writes one result per place to CHECKS.json ({id: {w, at, g, v, why, menu}}).

  v = "ok"       the problems in g were seen in the browser (g can be empty: nothing to fix)
  v = "unsure"   the site refused us, timed out or was unclear: never state a problem, ask JP to open the site first

A problem is only listed when it was really seen. Results are kept, so a later run checks only new places, changed
addresses and results older than --max-age days (unsure ones are retried each run).
"""
import argparse, asyncio, datetime, json, os, re, sys, tempfile, urllib.parse
from PIL import Image
from playwright.async_api import async_playwright

SOCIAL = re.compile(r'(^|\.)(facebook|instagram|yelp|linktr|tiktok|twitter|x)\.(com|ee)$')
ORDER = re.compile(r'(toasttab|order\.online|doordash|ubereats|grubhub|chownow|square\.site|squareup|clover\.com|popmenu|'
                   r'singleplatform|menufy|beyondmenu|slicelife|olo\.com|menustar|allmenus|bentobox|getbento|spoton|'
                   r'owner\.com|gloriafood|menupages|seamless|caviar|snackpass|joe\.coffee|untappd|tockify|resy|opentable)', re.I)
MENU_URL = re.compile(r'(menu|carta|/food|/drink|/eat|/dinner|/lunch|/brunch|/breakfast|/beer|/cocktail|/wine|on-?tap|/taps)', re.I)
MENU_TXT = re.compile(r'\b(menus?|food|drinks?|eats?|dinner|lunch|brunch|breakfast|cocktails|beers?|on tap|taps|order|carta|what we serve|offerings)\b', re.I)
TOGGLE = re.compile(r'^(?:(?:open|close|toggle|show|hide|skip|to|main|mobile|site|primary|header|hamburger|the|icon|button|nav|navigation|menu|bars)\b[\s,/&()-]*)+$', re.I)
PRICE = re.compile(r'\$\s?\d{1,3}(?:\.\d{2})?\b|(?<![\d.,/:-])\d{1,3}\.\d{2}(?![\d%])')
LONE = re.compile(r'^\s*\d{1,2}(?:\s?[/|]\s?\d{1,3})?\s*$')
END = re.compile(r'(?<=[a-z)]) +\d{1,2}$')
PARKED = re.compile(r'(domain name\s+\S+\s+is for sale|domain (name )?(is |may be )?(for sale|parked|has expired)|buy this domain|this domain is for sale|parked (free|domain)|'
                    r'website (is )?(no longer available|expired|unavailable)|site (can.t be found|not found)|account (has been )?suspended|'
                    r'this (store|shop|site|website) (is (currently )?unavailable|does not exist)|there isn.t a github pages|isn.t connected to a site|place bid|get this domain|dropcatch|page cannot be displayed|default server vhost|registration has expired|is for sale!|\bbuy now\b.{0,200}make offer|contact your hosting provider|'
                    r'godaddy\.com.{0,80}(parked|for sale)|hugedomains|sedoparking)', re.I)
SOON = re.compile(r'(opening soon|coming soon|under construction|maintenance mode|under maintenance|launching soon)', re.I)
GONE = re.compile(r'(permanently closed|help .{3,40} (reopen|rebuild)|closed permanently|have closed our doors|has closed\b(?! for| early| on)|(?:we.re|we are) not open yet|will be closing|we (are|have) closed (for good|after)|last day of (business|service)|location is no longer available|closing due to)', re.I)
NOT_FOOD_PDF = re.compile(r'(cater|allerg|press|post\d|article|review|privat|event|gift|application|employ|job|policy|accessib|wholesale|banquet)', re.I)
DISH = re.compile(r'\b(menu|starters?|appetizers?|salads?|soups?|sandwich(?:es)?|burgers?|chicken|beef|pork|lamb|shrimp|salmon|tuna|tofu|egg|eggs|bacon|cheese|rice|noodles?|ramen|curry|fries|bread|toast|bagels?|cake|cookies?|cream|chocolate|vanilla|strawberry|mango|lemon|lemonade|orange|coffee|espresso|latte|mocha|cappuccino|americano|tea|matcha|juice|soda|coke|beer|lager|ipa|ale|draft|wine|rose|pinot|chardonnay|cabernet|sparkling|vodka|gin|rum|tequila|whiskey|bourbon|cocktails?|onions?|garlic|tomato(?:es)?|mushrooms?|avocado|lettuce|spinach|potato(?:es)?|basil|sauce|spicy|grilled|fried|roasted|dumplings?|rolls?|buns?|pizza|pasta|pepperoni|sausage|mozzarella|desserts?|sides|drinks|beverages|breakfast|lunch|dinner|entrees?|plates|bowls?|specials?)\b', re.I)
NAMED = re.compile(r'(?<![a-z])menus?(?![a-z])', re.I)
CHALLENGE = re.compile(r'(just a moment|verify(ing)? (that )?you are (a )?human|attention required|access denied|checking your browser|captcha|'
                       r'request (was )?blocked|are you a robot|pardon our interruption|security check)', re.I)

SPAM = re.compile(r'(\bslot\b.{0,30}\b(gacor|online|777|88|maxwin)|\bjudi\b|togel|\bgacor\b|maxwin|\bsitus\b|\bdaftar\b|casino (online|bonus|sites)|online casino|casino play|betting site|'
                  r'bandar (slot|togel|judi|bola)|\bpoker online|\bviagra\b|\bcialis\b|escort(s| service)|payday loan|replica watches|pin-?up (bet|casino)|1xbet|mostbet)', re.I)
FOODISH = re.compile(r'\b(menu|food|kitchen|restaurant|caf[e\u00e9]|coffee|espresso|tea|bar|pub|beer|wine|cocktail|brunch|lunch|dinner|bakery|bake|pastr|pizza|burger|sandwich|taco|burrito|sushi|ramen|noodle|'
                     r'noodles|pho|dim sum|curry|grill|bbq|deli|dessert|ice cream|boba|eat|eats|dine|dining|cuisine|chef|catering|takeout|delivery|reservations?|happy hour|taproom|brewery|brewing|juice|donuts?|bagels?)\b', re.I)
MENU_HEAD = re.compile(r'^\s*(the |our |full |food |drink |dinner |lunch )*menus?\s*$', re.I | re.M)

JS = r"""() => {
  const vis = document.body ? document.body.innerText : '';
  const links = [...document.querySelectorAll('a[href]')].map(a => [typeof a.href === 'string' ? a.href : (a.href && a.href.baseVal) || '', (a.innerText || a.textContent || a.getAttribute('aria-label') || '').trim().replace(/\s+/g,' ').slice(0,80)]);
  const btns = [...document.querySelectorAll('button,[role=button],[role=tab],summary')].map(b => (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\s+/g,' ').slice(0,60)).filter(Boolean);
  const imgs = [...document.querySelectorAll('img')].map(i => { const r = i.getBoundingClientRect(); return [i.currentSrc || i.src || '', i.alt || '', i.naturalWidth, i.naturalHeight, Math.round(r.width), Math.round(r.height)]; });
  const emb = [...document.querySelectorAll('iframe,embed,object')].map(e => e.src || e.data || '');
  return {vis, links, btns, imgs, emb, title: document.title, vp: !!document.querySelector('meta[name=viewport]'), sw: document.documentElement.scrollWidth, iw: window.innerWidth};
}"""


def host(u):
    try: return (urllib.parse.urlparse(u).hostname or '').lower()
    except ValueError: return ''


def is_order(u):
    return bool(ORDER.search(host(u))) and not re.search(r'gift|/careers|/jobs', u, re.I)


def prices(t):
    n = len(PRICE.findall(t))
    ls = t.split('\n')
    return n + sum(1 for l in ls if LONE.match(l)) + sum(1 for l in ls if len(l) < 110 and END.search(l))


def item_lines(t, nav):
    return [l for l in (x.strip() for x in t.split('\n')) if 4 <= len(l) <= 160 and l not in nav and re.search(r'[A-Za-z]{3}', l)]


class Checker:
    def __init__(self, ctx, shots):
        self.ctx, self.shots, self.pic = ctx, shots, {}

    async def open(self, url):
        page = await self.ctx.new_page()
        res = dict(url=url, status=None, err=None)
        try:
            r = await page.goto(url, wait_until='domcontentloaded', timeout=30000)
            res['status'] = r.status if r else None
            res['ctype'] = (r.headers.get('content-type') or '') if r else ''
            try: await page.wait_for_load_state('networkidle', timeout=6000)
            except Exception: pass
            try:
                await page.evaluate("async()=>{for(let y=0;y<Math.min(document.body.scrollHeight,9000);y+=900){scrollTo(0,y);await new Promise(r=>setTimeout(r,90))}scrollTo(0,0)}")
            except Exception: pass
            await page.wait_for_timeout(700)
            d = await page.evaluate(JS)
            if len(d['vis'].strip()) < 160:
                await page.wait_for_timeout(6000); d = await page.evaluate(JS)
            ft = []
            for f in page.frames[1:12]:
                try: ft.append(await asyncio.wait_for(f.evaluate("()=>document.body?document.body.innerText:''"), 4))
                except Exception: pass
            d['ftext'] = '\n'.join(x for x in ft if x and len(x) > 40)
            res.update(d); res['final'] = page.url
        except Exception as e:
            m = str(e); res['err'] = m.split('\n')[0][:160]
            if 'Download is starting' in m: res['err'] = None; res['download'] = True
        return page, res

    async def shot(self, page, sid, tag):
        if not self.shots: return
        try: await page.screenshot(path=os.path.join(self.shots, re.sub(r'\W', '_', sid) + '_' + tag + '.jpg'), type='jpeg', quality=45, timeout=8000)
        except Exception: pass

    async def is_menu_photo(self, page, imgs):
        """Reads the biggest pictures with tesseract: a photo of a menu has many words and prices, a food photo doesn't."""
        srcs = sorted({i[0]: i for i in imgs if i[0].startswith('http')}.values(), key=lambda i: (not NAMED.search(i[0] + ' ' + i[1]), -i[4] * i[5]))[:4]
        for i in srcs:
            f = None
            try:
                b = await (await self.ctx.request.get(i[0], timeout=15000)).body()
                fd, f = tempfile.mkstemp(); os.write(fd, b); os.close(fd)
                im = Image.open(f).convert('L'); im.thumbnail((1800, 1800)); 
                if im.width < 900: im = im.resize((im.width * 2, im.height * 2))
                im.save(f + '.png')
                pr = await asyncio.create_subprocess_exec('tesseract', f + '.png', '-', '--psm', '11', stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, env={**os.environ, 'OMP_THREAD_LIMIT': '1'})
                t = (await asyncio.wait_for(pr.communicate(), 40))[0].decode('utf-8', 'ignore')
                w = re.findall(r'[A-Za-z]{4,}', t); n = prices(t)
                f_w = {x.lower() for x in DISH.findall(t)}
                if re.search(r'(say goodbye|final day of business|holiday hours|winter break)', t, re.I) or len(set(re.findall(r'(sun|mon|tues|wednes|thurs|fri|satur)day', t, re.I))) >= 5: continue
                if (len(w) >= 40 and len(f_w) >= 4) or (len(w) >= 12 and n >= 4 and len(f_w) >= 2): self.pic[page] = i[0]; return i[0]
            except Exception: pass
            finally:
                for x in (f, (f or '') + '.png'):
                    if x and os.path.exists(x): os.remove(x)
        return None

    async def nxdomain(self, h):
        """True only when public DNS says the name does not exist (or has no address)."""
        for base in ('https://dns.google/resolve?name=%s&type=A', 'https://cloudflare-dns.com/dns-query?name=%s&type=A'):
            try:
                r = await self.ctx.request.get(base % h, headers={'accept': 'application/dns-json'}, timeout=12000)
                if r.ok:
                    j = json.loads(await r.text())
                    if j.get('Status') == 3: return True
                    if j.get('Status') == 0: return not j.get('Answer')
            except Exception: pass
        return None

    async def check(self, s):
        sid, web = s['id'], s.get('w') or ''
        if not web: return dict(v='ok', g=['no_website'], why='no website listed for this place')
        if SOCIAL.search(host(web)): return dict(v='ok', g=['social'], why='only a social page is listed', final=web)
        first = re.sub(r'^http://', 'https://', web)
        page, r = await self.open(first)
        if r['err'] or (r['status'] or 0) >= 400:
            await page.close(); await asyncio.sleep(2)
            page, r = await self.open(first)
        if (r['status'] or 0) in (404, 410):          # an old deep link: try the front page before calling it dead
            p = urllib.parse.urlparse(first)
            if p.path not in ('', '/'):
                await page.close(); page, r = await self.open(f'https://{p.netloc}/')
        try:
            return await self.judge(s, page, r, web)
        finally:
            try: await page.close()
            except Exception: pass

    async def judge(self, s, page, r, web):
        sid = s['id']
        if r['err']:
            h = host(web)
            if not re.search(r'CERT|SSL', r['err']):
                gone = await self.nxdomain(h)
                if gone and h.startswith('www.'): gone = await self.nxdomain(h[4:])
                elif gone: gone = await self.nxdomain('www.' + h)
                if gone: return dict(v='ok', g=['down'], why='the web address no longer exists')
            return dict(v='unsure', g=[], why='could not open: ' + r['err'][:90])
        st, vis = r['status'] or 0, (r.get('vis') or '') + '\n' + (r.get('ftext') or '')
        await self.shot(page, sid, 'home')
        if 'only accepts HTTPS CONNECT' in vis: return dict(v='unsure', g=[], why='the site only answers on an old-style address')
        head = (r.get('title') or '') + ' ' + vis[:1500]
        if CHALLENGE.search(head) and len(vis) < 1500: return dict(v='unsure', g=[], why='the site blocks automated visits')
        if st in (401, 403, 407, 408, 425, 429, 503): return dict(v='unsure', g=[], why=f'the site refused the check ({st})')
        if st in (404, 410): return dict(v='ok', g=['down'], why=f'page not found ({st})')
        if st >= 500: return dict(v='ok', g=['down'], why=f'server error ({st}), twice')
        if re.search(r'domain name\s+\S+\s+is for sale', vis, re.I) or PARKED.search(head) and len(vis) < 2500: return dict(v='ok', g=['down'], why='parked, expired or placeholder page')
        # The address still works but belongs to someone else now (lapsed domains get bought by gambling and blog networks).
        words = [w for w in re.findall(r"[a-z\u00c0-\u024f0-9]{4,}", s['n'].lower()) if not FOODISH.search(w) and w not in ('the', 'house', 'shop', 'company', 'francisco', 'oakland', 'berkeley')]
        low = (head + vis).lower()
        hits = sum(bool(re.search(r'\b' + re.escape(w), low)) for w in words)
        squash = lambda t: re.sub(r'\W', '', t.lower())
        named_here = (words and hits * 2 >= len(words)) or squash(s['n']) in squash(low)
        street = re.sub(r'^[\d\-;A-Za-z]*\d\S*\s+', '', s.get('a', '')).split(' ')[0].lower()
        local = s['c'].lower() in low or (len(street) > 3 and street in low)
        spam = len(SPAM.findall(head + vis))
        hacked = bool(spam and not re.search(r'\bdaftar\b', vis, re.I) and (named_here or local) and FOODISH.search(vis) and spam < 12)
        if spam and not hacked and (spam >= 2 or not named_here): return dict(v='ok', g=['taken'], why='the address now shows a gambling or spam site', final=r['final'])
        if GONE.search(vis): return dict(v='unsure', g=[], why='the site says this place is closing or closed', final=r['final'])
        if not named_here and not local and len(vis) > 300:
            if not FOODISH.search(vis): return dict(v='ok', g=['taken'], why='the address now shows an unrelated site', final=r['final'])
            return dict(v='unsure', g=[], why='the site does not mention this business', final=r['final'])
        if len(vis.strip()) < 25 and not r['imgs']: return dict(v='unsure', g=[], why='the page came up blank')
        if SOCIAL.search(host(r['final'])): return dict(v='ok', g=['social'], why='the address leads to a social page', final=r['final'])

        pic = None; g = ['hacked'] if hacked else []
        tel = any(h.startswith('tel:') for h, _ in r['links'])
        if not r['vp'] and r['sw'] > r['iw'] * 1.25: g.append('nomob')
        elif not r['vp'] and r['iw'] > 700: g.append('nomob')
        nav = {t for _, t in r['links'] if t} | set(r['btns'])

        home_prices = prices(vis)
        base, seen, cand, pdfs, orders = host(r['final']).replace('www.', ''), {r['final'].split('#')[0].rstrip('/')}, [], [], []
        for h, t in r['links']:
            if not h.startswith('http'): continue
            u = h.split('#')[0].rstrip('/')
            is_menu = bool(MENU_URL.search(urllib.parse.urlparse(h).path)) or bool(MENU_TXT.search(t) and not TOGGLE.match(t)) or t.lower() in ('menu', 'menus', 'our menu', 'the menu')
            if re.search(r'\.pdf($|\?)', h, re.I):
                if (is_menu or MENU_TXT.search(h)) and not NOT_FOOD_PDF.search(h.split('/')[-1] + ' ' + t): pdfs.append(h)
                continue
            if is_order(h): orders.append(h)
            if not is_menu or u in seen: continue
            same = host(h).replace('www.', '') == base or host(h).endswith('.' + base)
            if not same and not is_order(h) and 'menu' not in (h + t).lower(): continue
            seen.add(u)
            rank = (0 if re.search(r'\bmenus?\b', t + ' ' + h, re.I) else 1) + (0 if same else 1)
            cand.append((rank, h, t))
        cand.sort(key=lambda c: c[0])
        anchor_menu = any(h.split('#')[0].rstrip('/') == r['final'].split('#')[0].rstrip('/') and '#' in h and MENU_TXT.search(t or '') and not TOGGLE.match(t or '') for h, t in r['links'])

        good = 'the menu is typed on the site' if home_prices >= 6 else None
        photo = None; tried = 0; unclear = bool(anchor_menu); menu_url = r['final'] if good else None
        queue = [c[1] for c in cand[:5]]
        while queue and not good and tried < 6:
            u = queue.pop(0); tried += 1
            p2, m = await self.open(u)
            try:
                if m.get('download') or 'pdf' in (m.get('ctype') or ''): pdfs.append(u); continue
                if m['err'] or (m['status'] or 0) >= 400: unclear = True; continue
                if SOCIAL.search(host(m['final'])): unclear = True; continue
                tel = tel or any(h.startswith('tel:') for h, _ in m['links'])
                t2 = (m.get('vis') or '') + '\n' + (m.get('ftext') or '')
                if CHALLENGE.search(t2[:1200]) and len(t2) < 1500: unclear = True; continue
                n, items = prices(t2), item_lines(t2, nav)
                body = sum(len(x) for x in items)
                is_m = bool(MENU_URL.search(m['final'])) or 'menu' in (m.get('title') or '').lower()
                if n >= 5 or (is_m and len(items) >= 14 and body >= 350) or (is_m and body >= 900):
                    good = 'the menu is typed on the site'; menu_url = m['final']; await self.shot(p2, sid, 'menu'); continue
                sub = [h for h, t in m['links'] if re.search(r'\.pdf($|\?)', h, re.I)] + [e for e in m['emb'] if re.search(r'\.pdf|docs\.google|issuu|flipbook', e, re.I)]
                if sub and is_m: pdfs.append(sub[0])
                if any(is_order(e) for e in m['emb']): orders.append(m['final'])
                big = [i for i in m['imgs'] if i[4] >= 230 and i[5] >= 250 and i[3] >= 300]
                named = [i for i in big if re.search(r'menu', i[0].split('/')[-1] + ' ' + i[1], re.I)]
                if is_m and n < 5 and big and await self.is_menu_photo(p2, big):
                    photo = photo or m['final']; pic = self.pic.pop(p2, None) or pic; await self.shot(p2, sid, 'img')
                elif is_m:
                    for h, t in m['links']:
                        u2 = h.split('#')[0].rstrip('/')
                        if h.startswith('http') and u2 not in seen and (MENU_URL.search(urllib.parse.urlparse(h).path) or re.search(r'\bmenus?\b|dinner|lunch|brunch|drinks|food', t, re.I)) \
                                and (host(h).replace('www.', '') == base or is_order(h)) and not re.search(r'\.(jpe?g|png|webp)($|\?)', h, re.I):
                            seen.add(u2); queue.append(h)
                        elif re.search(r'\.(jpe?g|png|webp)($|\?)', h, re.I) and 'menu' in (h + t).lower() and await self.is_menu_photo(p2, [[h, t, 0, 0, 900, 900]]): photo = photo or m['final']; pic = self.pic.pop(p2, None) or pic
                    unclear = True
                    await self.shot(p2, sid, 'unclear')
            finally:
                try: await p2.close()
                except Exception: pass
        if not cand and not good and not orders and not pdfs:
            more = []
            for h, t in r['links']:
                u = h.split('#')[0].rstrip('/')
                if h.startswith('http') and u not in seen and host(h).replace('www.', '') == base and not re.search(r'\.(jpe?g|png|webp|gif|pdf)($|\?)|/(cart|account|login|privacy|terms|policies|blog|news|careers|jobs|press)', h, re.I):
                    seen.add(u); more.append((0 if re.search(r'location|visit|shop|cafe|restaurant|bakery|offer|service|collection|product|san-?francisco|oakland|berkeley', h + t, re.I) else 1, h))
            for _, u in sorted(more, key=lambda x: x[0])[:5]:
                p2, m = await self.open(u)
                try:
                    if m['err'] or (m['status'] or 0) >= 400: continue
                    t2 = (m.get('vis') or '') + '\n' + (m.get('ftext') or '')
                    if prices(t2) >= 6: good = 'the menu is typed on the site'; menu_url = m['final']; break
                    o = [h for h, t in m['links'] if is_order(h)]
                    f = [h for h, t in m['links'] if re.search(r'\.pdf($|\?)', h, re.I) and MENU_TXT.search(h + ' ' + t) and not NOT_FOOD_PDF.search(h.split('/')[-1] + ' ' + t)]
                    if o: orders.append(o[0])
                    if f: pdfs.append(f[0])
                    if o or f: break
                    if any(re.search(r'\bmenus?\b', t, re.I) and not TOGGLE.match(t) for _, t in m['links']): unclear = True; break
                finally:
                    try: await p2.close()
                    except Exception: pass
        if not cand and not good:
            items = item_lines(vis, nav)
            if home_prices >= 4 or any(re.search(r'\bmenus?\b', b, re.I) and not TOGGLE.match(b) for b in r['btns']): unclear = True
            wide = [i for i in r['imgs'] if i[4] >= 230 and (i[5] >= 250 or (i[5] >= 150 and NAMED.search(i[0] + ' ' + i[1])))]
            if home_prices < 3 and wide and await self.is_menu_photo(page, wide): photo = r['final']; pic = self.pic.pop(page, None); await self.shot(page, sid, 'img')
            if any(re.search(r'\.pdf|docs\.google|issuu|flipbook', e, re.I) for e in r['emb']): unclear = True

        why = good; extra = {'pic': pic} if pic and not good and not pdfs else {}
        if not good:
            if pdfs: g.append('pdf'); menu_url = pdfs[0]; why = 'the only menu found is a PDF'
            elif photo: g.append('img'); menu_url = photo; why = 'the menu page is pictures of the menu'
            elif orders: menu_url = orders[0]; why = 'the menu is on an ordering or listing site'
            elif unclear or cand: return dict(v='unsure', g=[], why='a menu link is there but the menu could not be read', tel=tel, final=r['final'], menu=(cand[0][1] if cand else None), part=g)
            else: g.append('nomenu'); why = 'no menu or menu link found on the site'
        if 'nomenu' in g:
            if any(re.search(r'\border\b|\bflavou?rs\b|\bour (food|drinks)\b', t, re.I) and not re.search(r'gift|track|my order|order status', t, re.I) for t in [t for _, t in r['links']] + r['btns']):
                return dict(v='unsure', g=[], why='there is an order button, so the menu may be behind it', final=r['final'])
            if re.search(r'(select|choose) (a|your) location', vis, re.I): return dict(v='unsure', g=[], why='the site asks for a location first', final=r['final'])
            if not FOODISH.search(vis) and not local: return dict(v='unsure', g=[], why='the site may belong to someone else now', final=r['final'])
            if len(vis.strip()) < 120: return dict(v='unsure', g=[], why='the page has almost no text to read', final=r['final'])
            if SOON.search(vis) and len(vis) < 900: why = 'the site only says it is coming soon or being worked on'
        if not tel: g.append('tel')
        if hacked: why = 'this is their site, but spam text (casino or pills) has been planted in it'
        return dict(v='ok', g=g, why=why, final=r['final'], menu=menu_url, **extra)


def with_scheme(w):
    w = (w or '').strip()
    return w if not w or re.match(r'https?://', w, re.I) else 'https://' + w


def load(path):
    """ROWS.txt (id|name|kind|address|city|[gaps]|status|score|website) or a routes.json."""
    if path.endswith('.json'):
        d = json.load(open(path, encoding='utf-8'))
        return [s for r in d['routes'] for s in r['stops']] + d['scattered'] + d.get('unsure', [])
    out = []
    for line in open(path, encoding='utf-8'):
        p = line.rstrip('\n').split('|')
        if len(p) in (8, 9): out.append(dict(id=p[0], n=p[1], a=p[3], c=p[4], w=with_scheme(p[8] if len(p) > 8 else '')))
    return out


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('routes'); ap.add_argument('checks')
    ap.add_argument('--max-age', type=int, default=45); ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--shots'); ap.add_argument('--jobs', type=int, default=5); ap.add_argument('--only'); ap.add_argument('--retry', action='store_true', help='also retry results marked unsure today')
    ap.add_argument('--minutes', type=float, default=0, help='stop after this long; run again to carry on')
    a = ap.parse_args()
    places = load(a.routes)
    try: checks = json.load(open(a.checks, encoding='utf-8'))
    except (OSError, ValueError): checks = {}
    today = datetime.date.today()

    def due(s):
        c = checks.get(s['id'])
        if not c or c.get('w', '') != (s.get('w') or '') or (c['v'] == 'unsure' and not c.get('hand') and (a.retry or c['at'] != today.isoformat())): return True
        return (today - datetime.date.fromisoformat(c['at'])).days > (a.max_age if c.get('hand') or not set(c['g']) - {'tel', 'http'} else 13)   # problems are looked at again every two weeks
    todo = [s for s in places if due(s)]
    if a.only: todo = [s for s in places if re.search(a.only, s['n'])]
    if a.limit: todo = todo[:a.limit]
    if a.shots: os.makedirs(a.shots, exist_ok=True)
    print(f'{len(places)} places, {len(todo)} to check', flush=True)
    start, done = asyncio.get_event_loop().time(), 0

    def save(): json.dump(checks, open(a.checks, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

    async def batch(chunk):              # a fresh browser per batch: one that runs for hundreds of sites stalls
        nonlocal done
        async with async_playwright() as p:
            exe = '/opt/pw-browsers/chromium'
            browser = await p.chromium.launch(**(dict(proxy={'server': proxy}) if proxy else {}), **({'executable_path': exe} if os.path.isfile(exe) else {}))
            q = asyncio.Queue(); [q.put_nowait(s) for s in chunk]

            async def worker():
                nonlocal done
                while not q.empty():
                    s = q.get_nowait()
                    ctx = await browser.new_context(**p.devices['Pixel 7'], locale='en-US', timezone_id='America/Los_Angeles', accept_downloads=False)
                    await ctx.route('**/*', lambda rt: rt.abort() if rt.request.resource_type in ('media', 'font') else rt.continue_())
                    try: c = await asyncio.wait_for(Checker(ctx, a.shots).check(s), 100)
                    except Exception as e: c = dict(v='unsure', g=[], why='check failed: ' + (str(e) or type(e).__name__)[:80])
                    try: await asyncio.wait_for(ctx.close(), 10)
                    except Exception: pass
                    c.update(w=s.get('w') or '', at=today.isoformat()); checks[s['id']] = c; done += 1
            await asyncio.gather(*[worker() for _ in range(a.jobs)])
            await asyncio.wait_for(browser.close(), 15)

    proxy = os.environ.get('HTTPS_PROXY')
    for i in range(0, len(todo), 80):
        if a.minutes and asyncio.get_event_loop().time() - start > a.minutes * 60: break
        try: await asyncio.wait_for(batch(todo[i:i + 80]), 420)
        except Exception as e: print('batch stopped:', type(e).__name__, flush=True)
        save(); print(f'{done}/{len(todo)}', flush=True)
    print(f'{sum(1 for s in places if s["id"] not in checks)} places still unchecked', flush=True)


if __name__ == '__main__':
    asyncio.run(main())
