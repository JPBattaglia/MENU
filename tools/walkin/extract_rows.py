#!/usr/bin/env python3
"""Collects the prospect rows that this Claude session's D1 queries returned (README.md, step 2) into ROWS.txt.

The Cloudflare D1 connector returns query results into the session, not to a file. Claude Code keeps the
session transcript as JSON lines under ~/.claude/projects/; this reads the newest transcript, finds every
D1 result whose single column `t` holds "id|name|kind|address|city|[gaps]|st|score|website" lines, and writes them out
(one per prospect, later results win).

  python3 extract_rows.py ROWS.txt
"""
import glob, json, os, sys

files = sorted(glob.glob(os.path.expanduser('~/.claude/projects/**/*.jsonl'), recursive=True), key=os.path.getmtime)
if not files:
    sys.exit('No session transcript found under ~/.claude/projects')
rows = {}


def walk(x):
    if isinstance(x, dict):
        for v in x.values(): walk(v)
    elif isinstance(x, list):
        for v in x: walk(v)
    elif isinstance(x, str) and '"results":[{"t":"' in x:
        try:
            for line in json.loads(x)[0]['results'][0]['t'].split('\n'):
                p = line.split('|')
                if len(p) in (8, 9): rows[p[0]] = line
        except (ValueError, KeyError, IndexError, TypeError):
            pass


for line in open(files[-1], encoding='utf-8'):
    if '"t\\":\\"' in line or '"t":"' in line:
        try:
            walk(json.loads(line))
        except ValueError:
            pass
open(sys.argv[1], 'w', encoding='utf-8').write('\n'.join(rows.values()) + '\n')
print(f'{len(rows)} prospect rows from {os.path.basename(files[-1])}')
