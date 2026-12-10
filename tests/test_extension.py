"""Exercise the unpacked extension in Chromium with all CRS requests mocked."""
import argparse
from html import escape
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / 'extension'
PLANNER = 'https://mhikeee.github.io/crs-planner/'
TERM = 'Second Semester AY 2026-2027'
HOME = '/student/preenlistment'
QUEUE = [
    {'code': '15524', 'course': 'PI 100', 'label': 'PI 100 THU-2'},
    {'code': '42619', 'course': 'Philo 1', 'label': 'Philo 1 WFX-1'},
]


def facade():
    script = (ROOT / 'docs/site-ui.js').read_text(encoding='utf-8')
    export = script[script.index('function desktopExport('):script.index('\nfunction table(')]
    data = json.dumps(dict(term=TERM, term_code='120262', queue=QUEUE))
    return ('<main></main><script>'
            'function element(t,s,c){const e=document.createElement(t);if(s!==undefined)e.textContent=s;if(c)e.className=c;return e;}'
            'function external(s,h){const e=element("a",s);e.href=h;return e;}'
            + export + f'document.querySelector("main").append(desktopExport({data}));</script>')


def exercise(ctx, mode):
    wanted = [row['code'] for row in QUEUE]
    codes = ['42619'] if mode == 'present' else ([str(n) for n in range(70000,70019)] if mode == 'full' else [])
    initial = codes.copy()
    adds, shows, searches, unexpected = [], [], [], []
    header = 'First Semester AY 2026-2027' if mode == 'wrong-term' else TERM

    def html_home():
        empty = 'Unreadable fixture' if mode == 'unreadable' else 'No preenlisted classes'
        wishes = ''.join(f'<tr><td>{i+1}</td><td>{code}</td></tr>' for i,code in enumerate(codes))
        sidebar = '<form><input type="search" aria-label="Search Modules"><button>Search</button></form>' if mode == 'legacy' else ''
        switch = '<a href="#rgep">Switch to RGEP and PE Search</a>' if mode in ('legacy','switch-only','button-search') else ''
        search = ('<input type="button" value="Search" onclick="this.form.requestSubmit()">' if mode == 'button-search'
                  else '' if mode == 'missing-search' else '<input type="submit" value="Search">')
        search_dest = '/student/registration' if mode == 'foreign-search' else f'{HOME}/search'
        return f'''{sidebar}<h1>Preenlistment for {header}</h1>
          <h2>Search for a class</h2><form action="{search_dest}">
          <input type="text" name="subject">{search}{switch}</form>
          <h2>Adviser Remarks</h2><p>None.</p>
          <h2>My Desired Classes</h2><table><tr><th>Rank</th><th>Class<br>Code</th></tr>
          {wishes or f'<tr><td colspan="2">{empty}</td></tr>'}</table>
          <form method="POST" action="{HOME}/save"><button>Save Rankings</button></form>'''

    def class_html(row):
        target = f'{HOME}/add/{row["code"]}'
        control = f'<a href="{target}">Add to my<br>desired classes</a>'
        if row['code'] == '42619':
            control = f'<form method="POST" action="{target}"><button>Add to my desired classes</button></form>'
        return f'''<h2>Search results</h2><table><tr><td>{row["code"]}</td>
          <td><strong>{escape(row["label"])}</strong><br>Prerequisites may apply</td><td>{control}</td></tr></table>'''

    def fixture(route):
        req = route.request
        u = urlsplit(req.url)
        qs = parse_qs(u.query)
        html = ''
        if req.url == PLANNER:
            html = facade()
        elif u.path == '/favicon.ico':
            return route.fulfill(status=204)
        elif u.hostname != 'crs.upd.edu.ph':
            unexpected.append(req.url)
            return route.abort()
        elif u.path == '/':
            html = f'<form><label>Password <input type=password></label></form><a href="{HOME}">Preenlistment</a>'
        elif u.path == HOME:
            html = html_home()
        elif u.path == HOME + '/search':
            searches.extend(qs.get('subject', []))
            if searches[-1] == 'Philo 1':
                html = f'''<h2>Search results</h2><table>
                  <tr><td>Philo 10</td><td><a href="{HOME}/show?id=10">Show classes</a></td></tr>
                  <tr><td>Philo 1</td><td><a href="{HOME}/show?id=1">Show classes</a></td></tr></table>'''
            else:
                html = class_html(QUEUE[0])
        elif u.path == HOME + '/show':
            shows.extend(qs.get('id', []))
            html = class_html(QUEUE[1])
        elif u.path.startswith(HOME + '/add/'):
            code = u.path.rsplit('/',1)[1]
            adds.append((req.method,code))
            if mode != 'unconfirmed':
                codes.append(code)
            html = f'<script>location.replace({json.dumps(HOME)})</script>'
        else:
            unexpected.append(req.url)
            return route.abort()
        route.fulfill(status=200,content_type='text/html; charset=utf-8',body='<!doctype html>' + html)

    ctx.route('**/*',fixture)
    page = ctx.new_page()
    page.goto(PLANNER)
    try:
        with ctx.expect_page(timeout=8000) as opened:
            page.get_by_role('button',name='Open CRS Assistant').click()
        tab = opened.value
    except Exception as error:
        raise AssertionError((page.locator('main').inner_text(), [w.url for w in ctx.service_workers])) from error
    # Browser-created tab navigation can begin before Playwright attaches to it.
    # Navigate again once routing is attached; DNS in this context is blocked.
    tab.goto('https://crs.upd.edu.ph/',wait_until='domcontentloaded')
    tab.get_by_role('link',name='Preenlistment').click()
    start = tab.get_by_role('button',name='Auto-add ranked wishes')
    expect(start).to_be_enabled()
    # A scripted click in the website cannot start an enrollment.
    start.evaluate('(el) => el.click()')
    assert not adds and not searches
    tab.on('dialog',lambda dialog: dialog.accept())
    start.click()
    status = tab.locator('#crs-pa-status')
    if mode in ('success','present','legacy','switch-only','button-search'):
        try:
            expect(status).to_contain_text('Finished.',timeout=18_000)
        except AssertionError as error:
            raise AssertionError((tab.url, adds, searches, shows, unexpected, tab.locator('body').inner_text(timeout=1000)[-1000:])) from error
        assert codes == initial + [c for c in wanted if c not in initial], codes
        assert adds == [('GET','15524')] + ([('POST','42619')] if mode!='present' else []), adds
        assert shows == (['1'] if mode!='present' else []), shows
    elif mode == 'unconfirmed':
        expect(status).to_contain_text('not confirmed and was not retried',timeout=18_000)
        assert adds == [('GET','15524')] and codes == initial, (adds,codes)
    else:
        expect(status).to_contain_text({'full':'limit of 20', 'wrong-term':'different term',
            'unreadable':'readable desired class list',
            'missing-search':'The selected term is open',
            'foreign-search':'did not point to the verified Preenlistment module'}[mode])
        assert not adds and not searches and codes == initial
    assert not unexpected, unexpected
    tab.close()
    page.close()
    ctx.unroute('**/*',fixture)
    print('PASS',mode,flush=True)


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('--headed',action='store_true')
    cli.add_argument('--extension',type=Path,default=EXT)
    cases = ('success','legacy','switch-only','button-search','present','full','wrong-term',
             'unreadable','missing-search','foreign-search','unconfirmed')
    cli.add_argument('--case',choices=cases)
    options=cli.parse_args()
    ext=options.extension.resolve(strict=True)
    with sync_playwright() as p, TemporaryDirectory(prefix='crs-extension-test-',ignore_cleanup_errors=True) as profile:
        browser=p.chromium.launch_persistent_context(profile, channel='chromium', headless=not options.headed,
            args=[f'--disable-extensions-except={ext}',f'--load-extension={ext}',
                  '--host-resolver-rules=MAP crs.upd.edu.ph ~NOTFOUND, MAP www.crs.upd.edu.ph ~NOTFOUND, MAP mhikeee.github.io ~NOTFOUND'])
        try:
            for case in ([options.case] if options.case else cases):
                exercise(browser,case)
        finally:
            browser.close()
    print('PASS: planner handoff, login kept separate, exact ranked Add and readback; no Save Rankings.',flush=True)


if __name__ == '__main__':
    main()
