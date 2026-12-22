"""Build a self-contained static deployment bundle for the PWA.

Creates ios_cloud/dist with only public assets (no generators, keystore or
reports). Source files are never modified. Deployment hosts can serve dist/
as-is; _headers/_redirects/vercel.json cover the common static platforms.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'
ASSETS = [
    'index.html', 'app.js', 'sw.js', 'manifest.json', 'icon.svg',
    'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
    'codes.json', 'api.json', 'data.json', 'update.html', 'diag.html',
    '.well-known/apple-app-site-association',
    '.well-known/assetlinks.json',
]
HEADERS = """# Netlify / Cloudflare Pages: extensionless AASA must be JSON.
/.well-known/apple-app-site-association
  Content-Type: application/json
  Cache-Control: public, max-age=3600
/.well-known/assetlinks.json
  Content-Type: application/json
  Cache-Control: public, max-age=3600
/data.json
  Content-Type: application/json
  Cache-Control: no-store
/sw.js
  Content-Type: application/javascript
  Cache-Control: no-cache
/*
  X-Content-Type-Options: nosniff
"""
REDIRECTS = """/statement     /index.html  200
/statement/*  /index.html  200
"""
VERCEL = {
    'headers': [
        {'source': '/.well-known/apple-app-site-association',
         'headers': [{'key': 'Content-Type', 'value': 'application/json'}]},
        {'source': '/.well-known/assetlinks.json',
         'headers': [{'key': 'Content-Type', 'value': 'application/json'}]},
        {'source': '/data.json',
         'headers': [{'key': 'Cache-Control', 'value': 'no-store'}]},
        {'source': '/sw.js',
         'headers': [{'key': 'Cache-Control', 'value': 'no-cache'}]},
    ],
    'rewrites': [
        {'source': '/statement', 'destination': '/index.html'},
        {'source': '/statement/:path*', 'destination': '/index.html'},
    ],
}
NOTES = """Static PWA deployment bundle.

Serve dist/ over HTTPS from the domain root. Required checks after deploy:
  - /data.json returns application/json and ends with today's date;
  - /.well-known/apple-app-site-association returns application/json, no redirects;
  - /.well-known/assetlinks.json returns application/json;
  - /manifest.json and /sw.js are reachable and the site is installable.

BEFORE enabling Universal Links, replace TEAMID in
.well-known/apple-app-site-association with a real Apple Team ID, and verify
the SHA-256 fingerprint in assetlinks.json matches the signing keystore.
The bundle deliberately contains no keystore, generators, reports or sources.

GitHub Pages (.github/workflows/deploy-pages.yml):
  - .nojekyll keeps .well-known paths and the workflow rebuilds data daily;
  - GitHub Pages does not honour _headers or vercel.json. Universal Links need
    the extensionless AASA served as application/json: check the deployed MIME
    and, if needed, serve it through a host/proxy with custom response headers;
  - a normal project repository serves the PWA from a subpath, while AASA must
    live at the domain root. Use a user Pages repository or a custom domain
    before enabling Universal Links.
"""


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(65536), b''):
            h.update(block)
    return h.hexdigest()


def check_sources():
    missing = [name for name in ASSETS if not (ROOT / name).is_file()]
    if missing:
        raise SystemExit('FAIL: missing assets: %s' % ', '.join(missing))
    for name in ('manifest.json', 'data.json', 'codes.json', 'api.json',
                 '.well-known/apple-app-site-association',
                 '.well-known/assetlinks.json'):
        try:
            json.loads((ROOT / name).read_text(encoding='utf-8'))
        except ValueError as exc:
            raise SystemExit('FAIL: invalid JSON in %s: %s' % (name, exc))
    try:
        subprocess.run([sys.executable, str(ROOT / 'validate_data.py')],
                       check=True, capture_output=True, text=True)
    except subprocess.CalledProcessError as exc:
        raise SystemExit('FAIL: data.json is stale or inconsistent:\n%s' % exc.stdout)


def build():
    check_sources()
    if DIST.exists():
        if not DIST.is_dir() or DIST.is_symlink():
            raise SystemExit('FAIL: %s exists and is not a plain directory' % DIST)
        shutil.rmtree(DIST)
    DIST.mkdir()
    for name in ASSETS:
        target = DIST / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / name, target)

    (DIST / '_headers').write_text(HEADERS, encoding='utf-8')
    (DIST / '_redirects').write_text(REDIRECTS, encoding='utf-8')
    (DIST / 'vercel.json').write_text(
        json.dumps(VERCEL, indent=2) + '\n', encoding='utf-8')
    (DIST / '.nojekyll').write_text('', encoding='utf-8')
    (DIST / 'DEPLOY_NOTES.txt').write_text(NOTES, encoding='utf-8')

    # "Clean path" copy: /launch/ — a URL that no stale service worker has in
    # its cache. Clients stuck on an old SW get a guaranteed-fresh app here.
    launch = DIST / 'launch'
    launch.mkdir()
    for name in ASSETS:
        target = launch / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / name, target)
    (launch / '.nojekyll').write_text('', encoding='utf-8')
    (launch / 'LAUNCH_NOTES.txt').write_text(
        'Always-fresh copy of the app served from its own path; the main\n'
        'service worker never cached this location, so every request here\n'
        'bypasses any stale cache. update.html redirects stuck clients here.\n',
        encoding='utf-8')

    files = sorted(p for p in DIST.rglob('*') if p.is_file())
    lines = ['# sha256 of deployment bundle, built %s' % date.today().isoformat()]
    for path in files:
        rel = path.relative_to(DIST).as_posix()
        lines.append('%s  %s  %d' % (sha256(path), rel, path.stat().st_size))
    (DIST / 'SHA256SUMS.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')

    print('built %s (%d files)' % (DIST, len(files) + 1))
    for rel in ASSETS:
        print('  + ' + rel)
    print('  + _headers, _redirects, vercel.json, .nojekyll, DEPLOY_NOTES.txt, SHA256SUMS.txt')


if __name__ == '__main__':
    build()
