"""Working through a table of results: ticking rows, filtering on days left, opening a failed row, checking rows again.
Groups: picking, again. Uses mock-basic.js, where a login named "flaky…" is refused once and works after that, and "day10…" has 10 days left.

Run with tests/browser/run.sh, which builds the site and starts the servers these tests expect.
"""
import os,sys,re,time,json,base64
from playwright.sync_api import sync_playwright, expect
A,B='http://localhost:3201','http://localhost:3202'; S,S2='http://localhost:4001','http://localhost:4002'  # A: human check off. B: human check on. S, S2: the fake IPTV server.
only=sys.argv[1]
expect.set_options(timeout=7000)
# A real browser's name. The site refuses headless browsers and scripts by name (lib/bots.ts).
MAC='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
# Stands in for the Cloudflare widget: __t('good…') passes the human check.
WIDGET="window.turnstile={render(e,o){e.textContent='WIDGET';window.__t=t=>o.callback(t);return 'x'},remove(){}};"
def check(n,f):
    try: r=f(); print('PASS',n,'::',r if r is not None else '')
    except Exception as e: print('FAIL',n,'::',str(e)[:900].replace('\n',' | '))
def until(f,want,t=5):
    # The page reads a pasted list a moment after it lands, so what it found is asked for until it is there.
    end=time.time()+t
    while True:
        got=f()
        if got==want or time.time()>end: assert got==want,got; return
        time.sleep(0.1)
def link(u,pw='pw',srv=S): return f'{srv}/get.php?username={u}&password={pw}&type=m3u_plus'
with sync_playwright() as p:
    br=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-proxy-server'])
    k=[0]
    def new(base=A,w=1280,h=900):
        # Each page gets its own visitor address, so one test cannot use up another's rate limit.
        k[0]+=1
        c=br.new_context(viewport={'width':w,'height':h},extra_http_headers={'x-forwarded-for':f'10.9.{ord(only[0])}.{100+k[0]}'},user_agent=MAC,permissions=['clipboard-read','clipboard-write'])
        c.route('**/_vercel/**',lambda r:r.abort())
        pg=c.new_page(); pg.errs=[]
        # The Save to Mac link would leave the page in a test browser, so it is caught and kept in window.__link.
        pg.add_init_script("const o=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(!this.href.startsWith('cedicheck:'))return o.call(this);window.__link=this.href}")
        pg.on('pageerror',lambda e:pg.errs.append('pageerror '+str(e)[:200]))
        if base: pg.goto(base); pg.wait_for_load_state('networkidle')
        return pg
    def api(): return br.new_context(user_agent=MAC).request
    def imp(pg,text):
        pg.get_by_role('button',name='Bulk import').click(); pg.locator('#importBox').fill(text)
    def batches(pg): return [t.strip() for t in pg.locator('.batchList').all_inner_texts()]
    def found(pg): return pg.locator('.under').inner_text().replace('\n',' | ')
    def verified():
        # Build B, with the human check passed once.
        pg=new(None); pg.route('https://challenges.cloudflare.com/**',lambda r:r.fulfill(content_type='text/javascript',body=WIDGET)); pg.goto(B)
        expect(pg.get_by_text('WIDGET')).to_be_visible(); pg.evaluate(f"__t('good{time.time()}')"); expect(pg.get_by_text('WIDGET')).to_have_count(0); return pg

    def bulk(pg,names):
        pg.get_by_role('button',name='Bulk',exact=True).click(); pg.locator('#lines').fill('\n'.join(link(n,w) for n,w in names)); pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text(f'{len(names)} of {len(names)}',exact=True)).to_be_visible(timeout=20000)
    def users(pg): return [t.strip() for t in pg.locator('.bulk tbody .cSub').all_inner_texts()]
    def box(pg,u): return pg.get_by_label(f'Tick localhost:4001, {u}',exact=True)
    def state(pg,u): return pg.locator('.bulk tbody tr').filter(has=box(pg,u)).locator('.cStatus').inner_text().strip()
    def press(pg,n): pg.get_by_role('button',name=re.compile('^'+n)).first.click()
    def asked(pg):
        out=[]; pg.on('request',lambda r:out.append(r.post_data_json.get('username') or r.post_data_json.get('mac')) if '/api/check/' in r.url and r.method=='POST' and r.post_data else None); return out
    def copied(pg):
        pg.evaluate("navigator.clipboard.writeText('')"); press(pg,'Copy results'); pg.wait_for_function("navigator.clipboard.readText().then(t=>t!=='')"); return [l.split('\t')[2] for l in pg.evaluate('navigator.clipboard.readText()').split('\n')[1:]]
    def sent(pg): press(pg,'Save to Mac'); return [l['username'] for l in json.loads(pg.evaluate("atob(__link.split('data=')[1].replace(/-/g,'+').replace(/_/g,'/'))"))['logins']]
    MIX=[('day5','pw'),('day20','pw'),('day60','pw'),('forever','pw'),('bad','no'),('old','pw')]

    if only=='picking':
        def t1():
            pg=new(); bulk(pg,MIX); expect(pg.get_by_text('6 of 6 ticked')).to_be_visible(); press(pg,'Working'); expect(pg.get_by_text('4 of 4 ticked')).to_be_visible(); assert copied(pg)==['day5','day20','day60','forever']
            box(pg,'day20').uncheck(); expect(pg.get_by_label('Username')).to_have_count(0); expect(pg.get_by_text('3 of 4 ticked')).to_be_visible(); assert copied(pg)==sent(pg)==['day5','day60','forever']
            pg.get_by_role('button',name='Expires',exact=True).click(); assert not box(pg,'day20').is_checked() and box(pg,'day60').is_checked(); press(pg,'All'); expect(pg.get_by_text('5 of 6 ticked')).to_be_visible()
            every=pg.get_by_label('Tick all rows showing'); assert every.evaluate('e=>e.indeterminate'); every.click(); expect(pg.get_by_text('6 of 6 ticked')).to_be_visible(); every.click(); expect(pg.get_by_text('0 of 6 ticked')).to_be_visible(); expect(pg.get_by_role('button',name='Copy results')).to_be_disabled(); expect(pg.get_by_role('button',name='Save to Mac')).to_be_disabled()
            box(pg,'forever').check(); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_load_state('networkidle'); expect(pg.get_by_text('1 of 6 ticked')).to_be_visible(); assert copied(pg)==['forever']; press(pg,'Check all'); expect(pg.get_by_text('6 of 6 ticked')).to_be_visible(); return pg.errs or None
        check('rows start ticked, and Copy and Save to Mac leave out the unticked ones',t1)
        def t2():
            pg=new(); bulk(pg,MIX); lo,hi,no=(pg.get_by_label(n) for n in ('Days left, from','Days left, to','No expiry'))
            def see(*want): until(lambda:users(pg),list(want))
            lo.fill('20'); see('day20','day60','forever'); no.select_option('hide'); see('day20','day60'); hi.fill('20'); see('day20'); lo.fill(''); see('day5','day20'); hi.fill(''); see('day5','day20','day60','bad','old'); no.select_option('only'); see('forever'); expect(lo).to_be_disabled(); no.select_option('show'); see(*[n for n,_ in MIX])
            lo.fill('90'); hi.fill('10'); no.select_option('hide'); expect(pg.get_by_text('No logins match these filters.')).to_be_visible(); expect(pg.get_by_label('Tick all rows showing')).to_be_disabled()
            press(pg,'Failed'); see('bad','old'); expect(lo).to_be_disabled()
        check('days left from and to, both ends included, and no expiry date shown, on its own or hidden',t2)
        def t3():
            pg=new(); bulk(pg,MIX); pg.get_by_role('button',name='Open localhost:4001, bad in').click(); expect(pg.get_by_label('Username')).to_have_value('bad'); expect(pg.get_by_label('Password')).to_have_value('no')
            pg.get_by_role('button',name='Check',exact=True).click(); expect(pg.get_by_text('This login didn’t work')).to_be_visible(); pg.get_by_role('button',name='Bulk',exact=True).click(); expect(pg.locator('.bulk tbody tr')).to_have_count(6)
        check('a failed row opens in the single check',t3)
        def t7():
            # Every working Xtream row copies its whole login as one link, whatever shape it was pasted in. Nothing else has the button.
            pg=new(); pg.get_by_role('button',name='Bulk',exact=True).click(); pg.locator('#lines').fill('\n'.join([f'{S}/player_api.php?password=pw&username=day5%26%2B1',link('day20'),link('bad','no'),link('old')])); press(pg,'Check all'); expect(pg.get_by_text('4 of 4',exact=True)).to_be_visible(timeout=20000)
            clip=lambda:pg.evaluate('navigator.clipboard.readText()'); expect(pg.locator('.cCopy')).to_have_count(2)
            pg.get_by_role('button',name='Copy link for localhost:4001, day5&+1',exact=True).click(); expect(pg.locator('.toast')).to_contain_text('Link copied'); until(clip,f'{S}/get.php?username=day5%26%2B1&password=pw&type=m3u_plus')
            pg.get_by_role('button',name='Copy link for localhost:4001, day20',exact=True).click(); until(clip,link('day20')); expect(pg.get_by_label('Username')).to_have_count(0); expect(pg.locator('.bulk tbody tr')).to_have_count(4)
            pg=new(); imp(pg,'\n'.join([link('day9'),S,'00:1A:79:AA:BB:01'])); press(pg,'Check all'); expect(pg.get_by_text('All 2 logins checked')).to_be_visible(); press(pg,'Xtream 1'); pg.locator('.cCopy').click(); until(lambda:pg.evaluate('navigator.clipboard.readText()'),link('day9')); press(pg,'Stalker 1'); expect(pg.locator('.bulk tbody tr')).to_have_count(1); expect(pg.locator('.cCopy')).to_have_count(0); return pg.errs or None
        check('a working Xtream row copies its full login link, and does not open',t7)
        def t4():
            for w,h in ((820,1180),(1180,820),(1440,900),(390,800)):
                pg=new(w=w,h=h); bulk(pg,MIX); pg.screenshot(path=f'retry{w}.png',full_page=True); assert pg.evaluate('document.documentElement.scrollWidth')<=w,w
                b=box(pg,'day5').locator('xpath=..').bounding_box(); assert b['height']>=40,b; box(pg,'day5').uncheck(); expect(pg.get_by_text('5 of 6 ticked')).to_be_visible(); assert pg.get_by_label('Username').count()==0
        check('tick boxes on iPad, Mac and phone sizes',t4)
        def t6():
            # Measured, because a crooked row passes every other test. The middle of everything on one line has to agree.
            for w in (1920,1440,1180,820,390):
                pg=new(w=w); bulk(pg,MIX); mid=lambda l:(lambda b:b['y']+b['height']/2)(l.bounding_box()); left=lambda l:l.bounding_box()['x']
                f=pg.locator('.filters'); days=[mid(f.get_by_text('Days left',exact=True)),mid(pg.get_by_label('Days left, from')),mid(pg.get_by_label('Days left, to'))]
                if w>390: days.append(mid(pg.get_by_label('No expiry'))); top=[mid(l) for l in f.locator('.chip').all()]+[mid(f.locator('.showing'))]; assert max(top)-min(top)<=1.5,(w,top)
                assert max(days)-min(days)<=1.5,(w,days)
                if w>390: zone=pg.locator('.bulk tbody tr').first.locator('td').last; assert zone.evaluate('e=>{const r=document.createRange();r.selectNodeContents(e);return r.getClientRects().length}')==1,(w,'the timezone is broken over two lines')
                x=[left(f.locator('.chip').first),left(f.get_by_text('Days left',exact=True)),left(pg.get_by_label('Tick all rows showing')),left(box(pg,'day5'))]; assert max(x)-min(x)<=1,(w,x)
        check('the filters, tick boxes and rows line up at every width',t6)
        def t5():
            for w,h in ((820,1180),(1180,820)):
                pg=new(w=w,h=h); imp(pg,'\n'.join([S,'00:1A:79:AA:BB:01','00:00:00:00:00:00',S2,'00:1A:79:AA:BB:02'])); press(pg,'Check all'); expect(pg.get_by_text('All 3 logins checked')).to_be_visible(); pg.locator('.bulk tbody .tick input').nth(1).uncheck(); pg.screenshot(path=f'retry-stalker{w}.png',full_page=True)
                wide=pg.evaluate("[...document.querySelectorAll('.bulk th button')].filter(b=>b.scrollWidth>b.clientWidth).map(b=>b.textContent)"); assert wide==[],(w,wide)
        check('the Stalker column names still fit beside the tick boxes on an iPad',t5)
    if only=='again':
        def a1():
            pg=new(); bulk(pg,[('day9','pw'),('flakyA','pw'),('flakyB','pw'),('bad','no')]); expect(pg.locator('.bulk .giant')).to_have_text('1'); box(pg,'flakyB').uncheck(); press(pg,'Failed'); out=asked(pg)
            press(pg,'Retry failed 3'); expect(pg.locator('.toast')).to_have_text('Checked again: 2 working, 1 failed'); until(lambda:users(pg),['bad']); assert sorted(out)==['bad','flakyA','flakyB'],out
            expect(pg.locator('.bulk .giant')).to_have_text('3'); press(pg,'All'); expect(pg.get_by_text('3 of 4 ticked')).to_be_visible(); assert not box(pg,'flakyB').is_checked(); return pg.errs or None
        check('Retry failed checks the failed ones only and keeps the filter and the ticks',a1)
        def a2():
            pg=new(); bulk(pg,[('day9','pw'),('day8','pw'),('day7','pw')]); box(pg,'day8').uncheck(); out=asked(pg); press(pg,'Check ticked 2'); expect(pg.locator('.toast')).to_contain_text('2 working'); assert sorted(out)==['day7','day9'],out
        check('Check ticked checks the ticked ones only',a2)
        def a3():
            pg=new(); bulk(pg,[(f'flakyslow{i}','pw') for i in range(7)]); out=asked(pg); press(pg,'Retry failed 7'); expect(pg.get_by_text('Checking again, 7 left')).to_be_visible(); until(lambda:state(pg,'flakyslow0'),'Checking')
            expect(pg.get_by_text('Checking again, 2 left')).to_be_visible(timeout=9000); pg.locator('.tickBar').get_by_role('button',name='Stop').click(); expect(pg.get_by_role('button',name='Retry failed 2')).to_be_enabled(); assert [state(pg,f'flakyslow{i}') for i in (0,5,6)]==['Working','Failed','Failed']
        check('stopping half way keeps the old answer of the rest',a3)
        def a4():
            pg=new(); mac='00:1A:79:AA:BB:0'; imp(pg,'\n'.join([link('day9'),link('flakyC'),S,mac+'1','00:00:00:00:00:00',S2,mac+'2','00:00:00:00:00:00'])); press(pg,'Check all'); expect(pg.get_by_text('All 6 logins checked')).to_be_visible(); out=asked(pg)
            press(pg,'Retry failed 1'); expect(pg.locator('.toast')).to_contain_text('1 working, 0 failed'); assert out==['flakyC'],out; press(pg,'Stalker 4'); out.clear(); press(pg,'Failed'); assert len(users(pg))==2
            press(pg,'Retry failed 2'); expect(pg.locator('.toast')).to_contain_text('0 working, 2 failed'); assert len(out)==2,out; pg.locator('.bulk tbody tr').nth(1).locator('.cMain button').click(); expect(pg.get_by_label('Portal URL')).to_have_value(re.compile('4002')); return pg.errs or None
        check('the same on Bulk import, for both kinds and several portals',a4)
        def a5():
            pg=verified(); bulk(pg,[('day9','pw')]+[(f'flakyslowH{i}','pw') for i in range(7)]); out=asked(pg); press(pg,'Retry failed 7'); expect(pg.get_by_text('Checking again, 7 left')).to_be_visible(); pg.wait_for_timeout(500); pg.context.clear_cookies()
            expect(pg.get_by_text('WIDGET')).to_be_visible(timeout=9000); expect(pg.locator('.tickBar').get_by_role('button',name=re.compile('^Retry failed'))).to_be_enabled(); n=len(out); pg.evaluate(f"__t('good{time.time()}r')")
            expect(pg.get_by_text('Carrying on with the rest')).to_be_visible(); expect(pg.locator('.bulk .giant')).to_have_text('8',timeout=15000); assert 'day9' not in out,out; return f'{len(out)-n} asked after the check was passed'
        check('a retry carries on after the human check is passed again',a5)
        def a6():
            pg=new(); bulk(pg,[('bad','no'),('bad','no'),('flakyD','pw')]); out=asked(pg); press(pg,'Retry failed 3'); expect(pg.locator('.bulk .giant')).to_have_text('1'); expect(pg.get_by_role('button',name='Retry failed 2')).to_be_enabled(); assert sorted(out)==['bad','flakyD'],out
        check('a login pasted twice is asked once and both rows get the answer',a6)
    br.close()
