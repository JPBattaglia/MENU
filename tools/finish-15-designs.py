"""One-time step, run by the owner (Dec 30, 2026): updates the preview tests from 12 to 15 menu designs and the how-to
video date, then removes itself and commits. Changes design names, counts and the date only. Nothing is written unless
every change finds its place; anything missing is listed all at once."""
import re, subprocess, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
out = {}
missing = []


def load(p):
    return out.get(p) or (ROOT / p).read_text(encoding="utf-8")


def need(ok, what):
    if not ok:
        missing.append(what)
    return bool(ok)


# 1. The preview tests.
T = "booking-api/public-preview.test.mjs"
s = load(T)


def swap(a, b, times=None):
    global s
    n = s.count(a)
    if need(n and (times is None or n == times), a[:70]):
        s = s.replace(a, b)


swap("Design 1 of 12: Original", "Design 1 of 15: Original")
swap("one read, twelve designs", "one read, fifteen designs")
swap("assert.equal(MENU_DESIGNS.length, 12);", "assert.equal(MENU_DESIGNS.length, 15);", 1)
swap("} of 12: ${d.label}`", "} of 15: ${d.label}`", 1)
swap("assert.equal(seen.size, 12, 'twelve different looks');", "assert.equal(seen.size, 15, 'fifteen different looks');", 1)
a = "  const modern = await (await f.get(`/api/menu-preview/view/${token}/modern`)).text();"
b = "  assert.equal((await f.get(`/api/menu-preview/view/${token}/nosuch`)).status, 410);"
if need(s.count(a) == 1 and s.count(b) == 1 and s.index(a) < s.index(b), "the design looks test"):
    s = s[:s.index(a)] + r"""  const diner = await (await f.get(`/api/menu-preview/view/${token}/diner`)).text();
  assert.match(diner, /repeating-conic-gradient/, 'Diner has its checkered edge');
  // The website designs bring their own typefaces and header shapes (Dec 30, 2026).
  for (const [key, look] of [['taproom', /font-family: "Alfa Slab One"/], ['pop', /font-family: "Fredoka"/], ['sitenight', /font-family: "Bebas Neue"/], ['sitefine', /font-family: "Cormorant Garamond"/]]) {
    const html = await (await f.get(`/api/menu-preview/view/${token}/${key}`)).text();
    assert.match(html, look, `${key} has its own type`); assert.match(html, /https:\/\/menu-made\.com\/assets\/fonts\/[a-z0-9-]+\.woff2/, key);
  }
  // Designs no longer offered still open on this preview, and lead back to the list.
  for (const [key, look] of [['modern', /header \{ text-align: left;/], ['noren', /repeating-linear-gradient\(90deg, transparent/], ['corner', /circle at 50% 0/], ['gazette', /column-rule/]]) {
    const html = await (await f.get(`/api/menu-preview/view/${token}/${key}`)).text();
    assert.match(html, look, `${key} keeps its look`); assert.match(html, /<strong>Your design: /); assert.ok(html.includes(`/api/menu-preview/view/${token}/yours">Generate menu`), key);
  }
""" + s[s.index(b):]
swap("MENU_DESIGNS.find((d) => d.key === key).style", "designByKey(key).style")
swap("MENU_DESIGNS.find((d) => d.key === 'chalkboard').style", "designByKey('chalkboard').style")
# Its own import under its own name, so it fits however the file loads the designs today.
m = re.search(r"^import ", s, re.M)
if need(m, "the first import line"):
    s = s[:m.start()] + "import { menuDesignFor as designByKey } from './src/producers/menu-qr/menu-designs.js';\n" + s[m.start():]
swap("assert.equal(state.designs.length, 12);", "assert.equal(state.designs.length, 15);", 1)
swap("['yours', 'classic', 'gazette', 'yours'], 'Original leads, then Classic'", "['yours', 'trattoria', 'diner', 'yours'], 'Original leads, then Trattoria'", 1)
a, b = "test('Customize: items and prices edited", "test('the line under the name is on every format"
if need(s.count(a) == 1 and s.count(b) == 1 and s.index(a) < s.index(b), "the Customize tests"):
    i, j = s.index(a), s.index(b)
    s = s[:i] + s[i:j].replace("classic.html", "trattoria.html").replace("'classic'", "'trattoria'").replace("'modern'", "'taproom'") + s[j:]
out[T] = s

# 2. The how-to video date, the same on the three pages and in the app.
for p in ("online-menu.html", "website-design.html", "holiday-menu.html"):
    text, n = re.subn(r"(-generator(?:-poster)?\.(?:mp4|jpg)\?v=)20261229", r"\g<1>20261230", load(p))
    need(n, f"the video date in {p}")
    out[p] = text
p = "booking-api/src/store-app/hybrid.js"
text = load(p)
need(text.count('HOWTO_VIDEO_VERSION = "20261229"') == 1, "the video date in the app")
out[p] = text.replace('HOWTO_VIDEO_VERSION = "20261229"', 'HOWTO_VIDEO_VERSION = "20261230"')

if missing:
    sys.exit("Stopped, nothing was changed. Could not find:\n  " + "\n  ".join(missing))

for p, text in out.items():
    (ROOT / p).write_text(text, encoding="utf-8")
pathlib.Path(__file__).unlink()
subprocess.run(["git", "add", "-A"], cwd=ROOT, check=True)
subprocess.run(["git", "commit", "-qm", "Preview tests: 15 menu designs; new how-to video date"], cwd=ROOT, check=True)
print("Changes made. Sending them to GitHub...")
subprocess.run(["git", "push", "-q", "origin", "HEAD:claude/menu-designs-15"], cwd=ROOT, check=True)
print("ALL DONE. Go back to Claude and say: done")
