#!/usr/bin/env python3
"""Regenerate server/data/gsc-keep.json: the URLs that already earn Google
Search impressions, so the sitemaps can keep listing them while leaving out
thin pages nobody searches for (the pages stay live and indexable; they are
only not advertised -- onpage-minimum, 29/11/2026).

The sitemaps read the file; they never call Search Console at request time.
Run every month or so, then review the diff:

    GSC_KEY=/path/to/service-account.json python3 scripts/seo/gsc-keep.py [--days 90]

GSC_KEY defaults to the first ../../config/ninosaur-*.json beside the repo.
"""
import argparse, datetime, glob, json, os, re, sys
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'server', 'data', 'gsc-keep.json')
SITE = 'sc-domain:simplepixelart.com'
LOCALES = ('es', 'id', 'ja', 'ko', 'pl', 'pt', 'ru', 'zh')

ap = argparse.ArgumentParser()
ap.add_argument('--days', type=int, default=90)
args = ap.parse_args()

key = os.environ.get('GSC_KEY') or next(iter(sorted(glob.glob(os.path.join(ROOT, '..', '..', 'config', 'ninosaur-*.json')))), None)
if not key:
    sys.exit('Set GSC_KEY to a service account JSON with Search Console access.')
creds = service_account.Credentials.from_service_account_file(
    key, scopes=['https://www.googleapis.com/auth/webmasters.readonly'])
s = AuthorizedSession(creds)

# Search Console lags ~3 days.
end = datetime.date.today() - datetime.timedelta(days=3)
start = end - datetime.timedelta(days=args.days - 1)
url = f'https://www.googleapis.com/webmasters/v3/sites/{SITE.replace(":", "%3A")}/searchAnalytics/query'
pages, row = set(), 0
while True:
    r = s.post(url, json={'startDate': str(start), 'endDate': str(end), 'dimensions': ['page'],
                          'rowLimit': 25000, 'startRow': row}).json()
    if 'error' in r:
        sys.exit(r['error'].get('message'))
    rows = r.get('rows', [])
    pages |= {x['keys'][0] for x in rows if x['impressions'] > 0}
    if len(rows) < 25000:
        break
    row += 25000

tags = {c: set() for c in LOCALES}   # /<locale>/arts/<tag>, tags and sizes alike
palettes, arts = set(), set()
for u in pages:
    p = re.sub(r'^https?://[^/]+', '', u).split('?')[0].split('#')[0]
    m = re.match(rf'^/({"|".join(LOCALES)})(/.*)$', p)
    loc, p = (m.group(1), m.group(2)) if m else (None, p)
    if (mm := re.match(r'^/arts/([^/]+)$', p)) and loc:
        tags[loc].add(mm.group(1))
    elif mm := re.match(r'^/palettes/([^/]+)$', p):
        palettes.add(mm.group(1))
    elif mm := re.match(r'^/art/([^/]+)$', p):
        arts.add(mm.group(1))

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w') as f:
    json.dump({
        'source': f'Google Search Console, pages with >= 1 impression, {start}..{end}',
        'localeArts': {c: sorted(v) for c, v in tags.items()},
        'palettes': sorted(palettes),
        'arts': sorted(arts),
    }, f, indent=0, ensure_ascii=False)
    f.write('\n')
print(f'{OUT}: {sum(len(v) for v in tags.values())} translated tag/size, '
      f'{len(palettes)} palettes, {len(arts)} art ({start}..{end})')
