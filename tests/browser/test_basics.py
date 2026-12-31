"""The everyday paths: single and bulk checks for Xtream and Stalker, channels, Base64, colour modes, Save to Mac and the human check.\nGroups: single, bulk, other, human. Uses mock-basic.js.

Run with tests/browser/run.sh, which builds the site and starts the servers these tests expect.
"""
import os,sys,re,time,json
from playwright.sync_api import sync_playwright, expect
A,B='http://localhost:3201','http://localhost:3202'; S='http://localhost:4001'  # A: human check off. B: human check on. S: the fake IPTV server.
only=sys.argv[1]
expect.set_options(timeout=7000)
# A real browser's name. The site refuses headless browsers and scripts by name (lib/bots.ts).
MAC='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
def check(n,f):
    try: r=f(); print('PASS',n,'::',r if r is not None else '')
    except Exception as e: print('FAIL',n,'::',str(e)[:900].replace('\n',' | '))
with sync_playwright() as p:
    br=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-proxy-server'])
    k=[0]
    def new(base=A,w=1280,h=900,ua=MAC,init=None,**kw):
        # Each page gets its own visitor address, so one test cannot use up another's rate limit.
        k[0]+=1
        c=br.new_context(viewport={'width':w,'height':h},extra_http_headers={'x-forwarded-for':f'10.{len(only)}.{ord(only[0])}.{k[0]}'},user_agent=ua,permissions=['clipboard-read','clipboard-write'],**kw)
        c.route('**/_vercel/**',lambda r:r.abort())
        pg=c.new_page(); pg.errs=[]
        # The Save to Mac link would leave the page in a test browser, so it is caught and kept in window.__link.
        pg.add_init_script("const o=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(!this.href.startsWith('cedicheck:'))return o.call(this);window.__link=this.href}")
        if init: pg.add_init_script(init)
        pg.on('pageerror',lambda e:pg.errs.append('pageerror '+str(e)[:200])); pg.on('console',lambda m:pg.errs.append(m.text[:200]) if m.type=='error' and '_vercel' not in (m.location or {}).get('url','') else None)
        if base: pg.goto(base); pg.wait_for_load_state('networkidle')
        return pg
    def api(): return br.new_context(user_agent=MAC).request
    def fill(pg,u='bob',pw='pw',srv=S):
        pg.get_by_label('Server URL').fill(srv); pg.get_by_label('Username').fill(u); pg.get_by_label('Password').fill(pw)
    def login(pg,u='bob',pw='pw',srv=S):
        fill(pg,u,pw,srv); pg.get_by_role('button',name='Check',exact=True).click()
    def bulk(pg,names):
        pg.get_by_role('button',name='Bulk',exact=True).click(); pg.locator('#lines').fill('\n'.join(f'{S}/get.php?username={n}&password={pw}' for n,pw in names)); pg.get_by_role('button',name='Check all').click()
    def paste(pg,label,text):
        pg.evaluate('t=>navigator.clipboard.writeText(t)',text); pg.get_by_label(label).click(); pg.keyboard.press('Control+V'); pg.wait_for_timeout(300)
    def vals(pg,*labels): return [pg.get_by_label(l).input_value() for l in labels]
    if only=='single':
        def load():
            pg=new(); assert pg.title()=='CediCheck'; t=pg.content().lower(); assert 'kidpoleon' not in t and 'zone new' not in t
            assert [a.get_attribute('href') for a in pg.locator('footer a').all()]==['https://github.com/iptv-org/awesome-iptv','https://github.com/10cedi/10cedi-verify']; assert not pg.errs,pg.errs
        check('page loads, name, footer links, no console errors',load)
        def empty():
            pg=new(); pg.get_by_role('button',name='Check',exact=True).click(); expect(pg.get_by_text('Username is required.')).to_be_visible(); expect(pg.get_by_text('Password is required.')).to_be_visible()
        check('empty form shows errors',empty)
        def ok():
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); expect(pg.locator('.giant')).to_have_text('45'); expect(pg.get_by_text('1 of 2')).to_be_visible()
            pg.get_by_role('button',name='News',exact=True).click(); expect(pg.get_by_text('3000 in News')).to_be_visible(); n=pg.locator('.channel').count(); assert n<100,n
            pg.get_by_label('Search channels').fill('chan 2999'); expect(pg.get_by_text('1 in News')).to_be_visible()
            h=pg.locator('a[title="Play in IINA"]').first.get_attribute('href'); assert 'live%2Fbob%2Fpw%2F2999.ts' in h,h
            pg.get_by_role('button',name='Copy result').click(); expect(pg.locator('.toast')).to_contain_text('Copied'); assert 'bob' in pg.evaluate('navigator.clipboard.readText()')
            pg.screenshot(path='single.png',full_page=True)
            pg.reload(); expect(pg.get_by_label('Username')).to_have_value('bob'); pg.get_by_role('button',name='Reset').click(); expect(pg.get_by_label('Username')).to_have_value(''); return pg.errs or ''
        check('working login, channels, search, play link, copy, saved, reset',ok)
        def bad():
            pg=new(); login(pg,pw='no'); expect(pg.get_by_text('Wrong username or password.')).to_be_visible()
        check('wrong password',bad)
        def old():
            pg=new(); login(pg,'old'); expect(pg.get_by_text('This account expired on')).to_be_visible()
        check('expired login',old)
        def fe():
            pg=new(); login(pg,'forever'); expect(pg.locator('.headline')).to_have_text('No expiry date')
        check('login that never expires',fe)
        def down():
            pg=new(); pg.get_by_label('Server URL').fill('http://localhost:4999'); pg.get_by_label('Username').fill('a'); pg.get_by_label('Password').fill('b'); pg.get_by_role('button',name='Check',exact=True).click(); expect(pg.get_by_text('ECONNREFUSED')).to_be_visible()
        check('server that is down',down)
        def st(mac):
            pg=new(); pg.get_by_role('button',name='Stalker (MAC)').click(); pg.get_by_label('Portal URL').fill(S); pg.get_by_label('MAC').fill(mac); pg.get_by_role('button',name='Check',exact=True).click(); return pg
        def s1():
            pg=st('00:1A:79:AA:BB:CC'); expect(pg.get_by_text('1 Jun 2027')).to_be_visible(); pg.get_by_role('button',name='Movies',exact=True).click(); expect(pg.get_by_text('Film B')).to_be_visible()
        check('Stalker login and channels',s1)
        def s2(): expect(st('000000000000').get_by_text('no expiry date and no channels')).to_be_visible()
        check('Stalker login that is empty fails',s2)
        def s3(): expect(st('zz').get_by_text('Invalid MAC address.')).to_be_visible()
        check('bad MAC is rejected',s3)
    if only=='bulk':
        def b1():
            pg=new(); bulk(pg,[('a','pw'),('b','no'),('old','pw'),('forever','pw')]); expect(pg.get_by_text('4 of 4',exact=True)).to_be_visible(); expect(pg.locator('.bulk .giant')).to_have_text('2')
            pg.get_by_role('button',name=re.compile('^Failed')).click(); expect(pg.locator('tbody tr')).to_have_count(2); pg.get_by_role('button',name=re.compile('^All')).click()
            pg.get_by_label('Days left, to').fill('90'); pg.get_by_label('No expiry').select_option('hide'); expect(pg.locator('tbody tr')).to_have_count(1); pg.get_by_label('Days left, to').fill(''); pg.get_by_label('No expiry').select_option('show'); pg.screenshot(path='bulk.png',full_page=True)
            pg.get_by_role('button',name='Open localhost:4001, a in').click(); expect(pg.get_by_label('Username')).to_have_value('a')
        check('bulk check, filters, open in single',b1)
        def b2():
            pg=new(); bulk(pg,[(f'slow{i}','pw') for i in range(8)]); pg.get_by_role('button',name='Stop').click(); expect(pg.get_by_role('button',name='Check all')).to_be_enabled(); expect(pg.get_by_text('Stopped',exact=True)).to_be_visible(); return pg.locator('.cStatus').first.inner_text()
        check('stop a bulk check',b2)
        def b3():
            pg=new(); pg.get_by_role('button',name='Bulk',exact=True).click(); pg.locator('#lines').fill('rubbish'); expect(pg.get_by_text('Fix invalid lines first.')).to_be_visible(); pg.locator('#lines').fill('\n'.join([S+'/get.php?username=a&password=pw']*51)); expect(pg.get_by_text('Too many lines (max 50).')).to_be_visible()
        check('bulk input limits',b3)
        def b4():
            pg=new(); bulk(pg,[(f'u{i}','pw') for i in range(50)]); expect(pg.get_by_text('50 of 50',exact=True)).to_be_visible(timeout=20000); w=pg.locator('.bulk .giant').inner_text(); n=pg.get_by_text('Too many requests.').count(); pg.screenshot(path='bulk50.png'); assert w=='50',f'only {w} of 50 good logins shown working, {n} rows say Too many requests'
        check('50 good logins at once (the advertised limit)',b4)
    if only=='other':
        def dec(pg,s): pg.locator('#base64-input').fill(s); pg.get_by_role('button',name='Decode').last.click()
        import base64
        def d1():
            pg=new(); pg.get_by_role('button',name='Base64').click(); dec(pg,base64.b64encode(b'https://paste.sh/abc').decode()); expect(pg.locator('.output')).to_have_text('https://paste.sh/abc')
        check('Base64 decode',d1)
        def d5():
            pg=new(); pg.context.route('https://paste.sh/**',lambda r:r.fulfill(content_type='text/html',body='<title>paste</title>'))
            pg.evaluate("()=>{const o=window.open.bind(window);window.open=(...a)=>{window.__open=a;return o(...a)}}")
            pg.get_by_role('button',name='Base64').click(); dec(pg,base64.b64encode(b'https://paste.sh/abc').decode())
            with pg.expect_popup() as p: pg.get_by_role('button',name='Open',exact=True).click()
            w=p.value; w.wait_for_load_state(); assert w.url=='https://paste.sh/abc' and w.evaluate('window.opener') is None,(w.url,'the new window can reach CediCheck')
            assert pg.evaluate('window.__open')==['https://paste.sh/abc','_blank'],pg.evaluate('window.__open')
        check('Open shows a decoded link in a new window that cannot reach CediCheck',d5)
        def d2():
            pg=new(); pg.get_by_role('button',name='Base64').click(); dec(pg,base64.b64encode('Café ₵5'.encode()).decode()); expect(pg.locator('.output')).to_be_visible(); t=pg.locator('.output').inner_text(); assert t=='Café ₵5','shows '+t
        check('Base64 decode with accents',d2)
        def d4():
            pg=new(); pg.get_by_role('button',name='Base64').click(); dec(pg,base64.b64encode('Café au lait'.encode('latin-1')).decode()); expect(pg.locator('.output')).to_have_text('Café au lait')
        check('Base64 decode of older non-UTF-8 text',d4)
        def d3():
            pg=new(); pg.get_by_role('button',name='Base64').click(); pg.get_by_role('button',name='Encode').click(); pg.locator('#base64-input').fill('https://paste.sh/abc'); pg.get_by_role('button',name='Encode').last.click(); expect(pg.locator('.output')).to_have_text('aHR0cHM6Ly9wYXN0ZS5zaC9hYmM')
            pg.locator('#base64-input').fill('https://example.com'); pg.get_by_role('button',name='Encode').last.click(); expect(pg.locator('#base64-error')).to_contain_text('Only paste.sh')
        check('Base64 encode',d3)
        def th():
            pg=new(); b=pg.locator('.themeBtn'); seen=[]
            for _ in range(3): seen.append(pg.evaluate('document.documentElement.dataset.theme')); b.click()
            b.click(); pg.reload(); assert pg.evaluate('document.documentElement.dataset.theme')=='light'; return seen
        check('dark, light, auto and remembered',th)
        def sv():
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); pg.get_by_role('button',name='Save to Mac').click()
            with pg.expect_download() as d: pg.get_by_role('button',name='Download file').click()
            j=json.load(open(d.value.path())); assert d.value.suggested_filename=='logins.cedicheck' and j['logins'][0]['status']=='working',j
        check('Save to Mac and its download',sv)
        for w in (320,390,820):
            def ph():
                pg=new(w=w,h=844); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); a=pg.evaluate('document.documentElement.scrollWidth'); pg.screenshot(path=f'w{w}.png',full_page=True)
                bulk(pg,[('a','pw'),('b','no')]); expect(pg.get_by_text('2 of 2',exact=True)).to_be_visible(); b=pg.evaluate('document.documentElement.scrollWidth'); pg.screenshot(path=f'w{w}b.png',full_page=True); assert a<=w and b<=w,(a,b)
            check(f'no sideways scroll at {w}px',ph)
    if only=='human':
        n=[0]
        def tpage(tok='good'):
            pg=new(None); pg.sent=[]
            pg.on('request',lambda r:pg.sent.append(1) if r.url.endswith('/api/verify-human') else None)
            js="window.turnstile={render(e,o){e.textContent='WIDGET';window.__t=t=>o.callback(t);window.__e=()=>o['expired-callback']();return 'x'},remove(){}};"
            pg.route('https://challenges.cloudflare.com/**',lambda r:r.fulfill(content_type='text/javascript',body=js) if tok else r.abort())
            pg.goto(B); return pg
        def h1():
            pg=tpage(); expect(pg.get_by_text('WIDGET')).to_be_visible(); n[0]+=1; pg.evaluate(f"__t('good{time.time()}')"); expect(pg.get_by_text('WIDGET')).to_have_count(0); time.sleep(1); assert len(pg.sent)==1,len(pg.sent)
            login(pg); expect(pg.get_by_text('days left')).to_be_visible(); ck=[c for c in pg.context.cookies() if c['name']=='zonenew_human'][0]; assert ck['httpOnly']; pg.reload(); time.sleep(1); assert pg.get_by_text('WIDGET').count()==0
            pg.context.clear_cookies(); login(pg); expect(pg.get_by_text('WIDGET')).to_be_visible(); return f"cookie lasts {round((ck['expires']-time.time())/60)} min"
        check('pass human check once, then check logins, then asked again after expiry',h1)
        def h2():
            pg=tpage(); expect(pg.get_by_text('WIDGET')).to_be_visible(); pg.evaluate("__t('bad')"); expect(pg.get_by_text('Verification failed.')).to_be_visible(); assert len(pg.sent)==1
        check('failed human check is refused',h2)
        def h5():
            pg=new(None); js="window.turnstile={render(e,o){e.textContent='WIDGET';window.__t=t=>o.callback(t);window.__err=c=>o['error-callback'](c);return 'x'},remove(){}};"
            pg.route('https://challenges.cloudflare.com/**',lambda r:r.fulfill(content_type='text/javascript',body=js)); pg.goto(B); expect(pg.get_by_text('WIDGET')).to_be_visible(); alert=pg.locator('.verify [role=alert]')
            assert pg.evaluate("__err('300030')") is True; expect(alert).to_have_text("Cloudflare is not sure yet that you are a person. It is still trying. If it shows a tick box, tick it. (Code 300030)")
            pg.evaluate("__err('300030');__err('600010')"); expect(alert).to_contain_text('(Code 300030, 600010, failed 3 times)')
            for c,t in (('200500','could not load'),('110600','ran out of time. It is still trying'),('110200','settings are wrong. Reload'),('200100','clock is wrong')): pg.evaluate(f"__err('{c}')"); expect(alert).to_contain_text(t)
            pg.evaluate("__err()"); expect(alert).to_contain_text('none given'); pg.evaluate(f"__t('good{time.time()}e')"); expect(pg.get_by_text('WIDGET')).to_have_count(0); expect(alert).to_have_count(0)
        check('a failing Cloudflare check says why, names its codes, and can still be passed',h5)
        def h3():
            r=api().post(B+'/api/check/xtream',headers={'x-zonenew-client':'1'},data={'url':S,'username':'bob','password':'pw'}); assert r.status==403,r.status
            r=api().post(B+'/api/check/xtream',headers={'x-zonenew-client':'1','cookie':f'zonenew_human={int(time.time())}.forged'},data={'url':S,'username':'bob','password':'pw'}); assert r.status==403,r.status
        check('no pass or a forged pass is blocked',h3)
        def h4(): expect(tpage(None).get_by_text('The human check could not load.')).to_be_visible()
        check('blocked Cloudflare script explains itself',h4)
    br.close()
