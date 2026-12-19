"""Push the freshly generated statement to the Railway access API.

Runs in GitHub Actions (needs repo secret RAILWAY_ADMIN_TOKEN) or locally:
  python push_data.py            # reads RAILWAY_ADMIN_TOKEN from env
The statement is stored server-side and served only to activated devices;
data.json is no longer published on the public site.
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'data.json'


def main():
    token = os.environ.get('RAILWAY_ADMIN_TOKEN', '').strip()
    if not token:
        print('RAILWAY_ADMIN_TOKEN is not set; skipping push (statement stays on Railway as-is)')
        return
    base = ''
    try:
        api = json.loads((ROOT / 'api.json').read_text(encoding='utf-8'))
        base = (api.get('base') or '').rstrip('/')
    except Exception as exc:
        raise SystemExit('cannot read api.json: %s' % exc)
    if not base:
        raise SystemExit('api.json has empty base; skipping push')

    payload = json.dumps({
        'token': token,
        'data': json.loads(SRC.read_text(encoding='utf-8')),
    }).encode('utf-8')

    req = urllib.request.Request(
        base + '/api/admin/data', data=payload,
        headers={'Content-Type': 'application/json'}, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = json.loads(resp.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', 'replace')
        raise SystemExit('push failed: HTTP %s %s' % (e.code, detail[:300]))
    print('pushed statement to %s -> %s' % (base, body))


if __name__ == '__main__':
    main()
