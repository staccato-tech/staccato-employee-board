#!/usr/bin/env python3
"""Set each employee's Microsoft 365 profile photo (Outlook, Teams, SharePoint)
to their Employee Board headshot.

    uv run python scripts/sync_m365_photos.py                         # preview everyone
    uv run python scripts/sync_m365_photos.py --names "Buck Pierson, Theresa Bauer"
    uv run python scripts/sync_m365_photos.py --write                 # update Microsoft 365

Needs an Entra app registration with the Microsoft Graph *application* permission
User.ReadWrite.All (admin consented) and these lines in .env:

    M365_TENANT_ID=f054700a-6418-42df-9bb4-9322ef36ccc4
    M365_CLIENT_ID=<application (client) ID>
    M365_CLIENT_SECRET=<client secret value>

How it works
  * Only accounts in staccato2011.com, staccatovegas.com and staccatoranch.com are
    used. Employees are matched by display name, then first + last name, then
    firstname.lastname@ one of those domains. Nicknames go in data/m365_aliases.json ("Board Name": "user@domain").
    Disabled accounts are ignored. Anyone unmatched or matching more than one
    account is listed and skipped.
  * The photo comes from assets/photos/ if it's on this Mac, otherwise from the
    Azure photo archive. It's cropped square and sized to 648x648 JPEG.
  * Photos already sent are remembered in .m365_photo_state.json (not committed),
    so re-runs only send new or changed photos. --force re-sends everything.
  * Preview is the default. Nothing changes in Microsoft 365 without --write.
"""
import argparse, hashlib, io, json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EMP = ROOT / 'data/employees.json'
CONFIG = ROOT / 'data/config.json'
ALIASES = ROOT / 'data/m365_aliases.json'
STATE = ROOT / '.m365_photo_state.json'
GRAPH = 'https://graph.microsoft.com/v1.0'
SIZE = 648
DOMAINS = ('staccato2011.com', 'staccatovegas.com', 'staccatoranch.com')   # accounts are firstname.lastname@ one of these


def norm(s):
    s = unicodedata.normalize('NFKD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z ]', '', re.sub(r'[-.]', ' ', s)).split()


def load_env():
    try:
        from dotenv import load_dotenv
        load_dotenv(ROOT / '.env')
    except ImportError:
        pass
    missing = [k for k in ('M365_TENANT_ID', 'M365_CLIENT_ID', 'M365_CLIENT_SECRET') if not os.getenv(k)]
    if missing:
        sys.exit('Missing in .env: ' + ', '.join(missing) + '  (see the top of this script)')


def http(method, url, token=None, data=None, headers=None, retries=4):
    headers = dict(headers or {})
    if token:
        headers['Authorization'] = f'Bearer {token}'
    for attempt in range(retries):
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read()
                return r.status, body
        except urllib.error.HTTPError as e:
            if e.code in (429, 503, 504) and attempt < retries - 1:
                time.sleep(int(e.headers.get('Retry-After', 2 ** attempt * 2)))
                continue
            return e.code, e.read()


def get_token():
    data = urllib.parse.urlencode({
        'client_id': os.environ['M365_CLIENT_ID'], 'client_secret': os.environ['M365_CLIENT_SECRET'],
        'scope': 'https://graph.microsoft.com/.default', 'grant_type': 'client_credentials'}).encode()
    status, body = http('POST', f"https://login.microsoftonline.com/{os.environ['M365_TENANT_ID']}/oauth2/v2.0/token",
                        data=data, headers={'Content-Type': 'application/x-www-form-urlencoded'})
    if status != 200:
        msg = json.loads(body or b'{}').get('error_description', '').split('\r')[0]
        sys.exit(f'Could not sign in to Microsoft 365 ({status}): {msg}')
    return json.loads(body)['access_token']


def list_users(token):
    url = f"{GRAPH}/users?$select=id,displayName,givenName,surname,mail,userPrincipalName,accountEnabled&$top=999"
    users = []
    while url:
        status, body = http('GET', url, token)
        if status != 200:
            sys.exit(f'Could not list Microsoft 365 users ({status}). Check that the app has User.ReadWrite.All with admin consent.')
        page = json.loads(body)
        users += [u for u in page['value'] if u.get('accountEnabled')
                  and any((u.get(k) or '').lower().endswith('@' + d) for k in ('userPrincipalName', 'mail') for d in DOMAINS)]
        url = page.get('@odata.nextLink')
    return users


def match(employees, users, aliases):
    by_upn = {}
    for u in users:
        for k in (u.get('userPrincipalName'), u.get('mail')):
            if k:
                by_upn[k.lower()] = u
    by_display, by_first_last = {}, {}
    for u in users:
        by_display.setdefault(' '.join(norm(u.get('displayName'))), []).append(u)
        if u.get('givenName') and u.get('surname'):
            by_first_last.setdefault(' '.join(norm(u['givenName']) + norm(u['surname'])), []).append(u)
    out = []
    for e in employees:
        if e['name'] in aliases:
            u = by_upn.get(aliases[e['name']].lower())
            out.append((e, [u] if u else [])); continue
        key = ' '.join(norm(e['name']))
        cands = by_display.get(key) or by_first_last.get(key) or []
        if not cands:   # firstname.lastname@ one of the Staccato domains
            parts = norm(e['name'])
            if len(parts) >= 2:
                locals_ = {parts[0] + '.' + parts[-1], parts[0] + '.' + ''.join(parts[1:])}
                cands = [u for u in users
                         if any((u.get(k) or '').lower().split('@')[0].replace('-', '').replace("'", '') in locals_
                                for k in ('userPrincipalName', 'mail'))]
        if not cands:   # "Ricky Shanline" vs "Richard Shanline": same last name, same first initial, only one
            parts = norm(e['name'])
            if len(parts) >= 2:
                cands = [u for u in users if norm(u.get('surname'))[-1:] == parts[-1:]
                         and norm(u.get('givenName'))[:1] and norm(u.get('givenName'))[0][:1] == parts[0][:1]]
                if len(cands) != 1:
                    cands = []
        out.append((e, cands))
    return out


def photo_bytes(photo, config):
    local = ROOT / photo
    if local.exists():
        raw = local.read_bytes()
    else:
        base = (config.get('photoWebUrl') or '').rstrip('/')
        if not base:
            raise RuntimeError('not on this Mac and no photoWebUrl in data/config.json')
        url = f"{base}/{urllib.parse.quote(photo)}"
        status, raw = http('GET', url)
        if status != 200:
            raise RuntimeError(f'could not download {url} ({status})')
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert('RGB')
    w, h = im.size
    side = min(w, h)
    top = 0 if h > w else (h - side) // 2          # tall photos: keep the top (the face)
    im = im.crop(((w - side) // 2, top, (w - side) // 2 + side, top + side)).resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=88, optimize=True)
    return buf.getvalue()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--write', action='store_true', help='update Microsoft 365 (default is a preview)')
    ap.add_argument('--names', help='comma-separated board names to limit to')
    ap.add_argument('--force', action='store_true', help='re-send photos even if unchanged since the last run')
    o = ap.parse_args()

    load_env()
    employees = [e for e in json.loads(EMP.read_text()) if e.get('photo')]
    if o.names:
        want = {n.strip().lower() for n in o.names.split(',') if n.strip()}
        employees = [e for e in employees if e['name'].lower() in want]
        missing = want - {e['name'].lower() for e in employees}
        if missing:
            print('Not on the board or no photo: ' + ', '.join(sorted(missing)))
    aliases = {k: v for k, v in json.loads(ALIASES.read_text()).items() if not k.startswith('_')} if ALIASES.exists() else {}
    config = json.loads(CONFIG.read_text()) if CONFIG.exists() else {}
    state = json.loads(STATE.read_text()) if STATE.exists() else {}

    token = get_token()
    users = list_users(token)
    results = match(employees, users, aliases)

    todo, skipped = [], []
    for e, cands in results:
        if len(cands) == 1:
            todo.append((e, cands[0]))
        else:
            skipped.append((e, cands))

    print(f'{len(employees)} employees with photos, {len(users)} active Microsoft 365 accounts')
    print(f'{len(todo)} matched, {len(skipped)} skipped\n')
    for e, u in sorted(todo, key=lambda t: t[0]['name']):
        same = e['name'].lower() == (u.get('displayName') or '').lower()
        print(f"  {e['name']:28} -> {u.get('userPrincipalName')}{'' if same else '   (' + u.get('displayName', '') + ')'}")
    if skipped:
        print('\nSkipped (add "Board Name": "user@domain" to data/m365_aliases.json to fix):')
        for e, cands in sorted(skipped, key=lambda t: t[0]['name']):
            why = 'no account found' if not cands else 'several accounts: ' + ', '.join(c.get('userPrincipalName', '') for c in cands)
            print(f"  {e['name']:28} {why}")
    if not o.write:
        print('\nPreview only. Check the matches above, then run again with --write.'); return

    sent = unchanged = failed = 0
    print()
    for e, u in todo:
        try:
            data = photo_bytes(e['photo'], config)
        except Exception as ex:
            print(f"  ! {e['name']}: {ex}"); failed += 1; continue
        digest = hashlib.sha256(data).hexdigest()
        if not o.force and state.get(u['id']) == digest:
            unchanged += 1; continue
        status, body = http('PUT', f"{GRAPH}/users/{u['id']}/photo/$value", token, data, {'Content-Type': 'image/jpeg'})
        if status in (200, 201, 204):
            state[u['id']] = digest; sent += 1
            print(f"  updated {e['name']}")
        else:
            err = json.loads(body or b'{}').get('error', {}).get('message', '')[:120]
            print(f"  ! {e['name']}: {status} {err}"); failed += 1
        STATE.write_text(json.dumps(state, indent=1))
        time.sleep(0.3)
    print(f'\nUpdated {sent}, unchanged {unchanged}, failed {failed}. '
          'Teams and Outlook can take a few hours to show new photos.')


if __name__ == '__main__':
    main()
