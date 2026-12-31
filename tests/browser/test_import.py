"""The Bulk import tab: reading a pasted list, checking all of it in one go, keeping it, and moving through it.
Groups: reading, checking, keeping, moving. Uses mock-basic.js, which answers on ports 4001 and 4002 so a list can hold two portals.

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
        c=br.new_context(viewport={'width':w,'height':h},extra_http_headers={'x-forwarded-for':f'10.9.{ord(only[0])}.{k[0]}'},user_agent=MAC,permissions=['clipboard-read','clipboard-write'])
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

    if only=='reading':
        E='http://example.net'
        def r1():
            pg=new(); imp(pg,'\n'.join(f'{E}:80/get.php?username={u}&password=p&type={t}' for u in ('one','two') for t in ('m3u','m3u_plus')))
            until(lambda:found(pg),'2 Xtream logins (2 duplicates removed) · 0 Stalker MACs across 0 portals | 1 batch')
            until(lambda:batches(pg),[f'{E}/get.php?username=one&password=p&type=m3u_plus\n{E}/get.php?username=two&password=p&type=m3u_plus'])
        check('Xtream links: the m3u and m3u_plus lines of one login become one',r1)
        def r2():
            scan='╭─• Panel ➤ http://example.net/c/\n├─• Mac ➤ 00:1A:79:C8:0E:33\n├─• Expires ➤ Unlimited (9999 Days)\n├─• SN: 6909060E60693B62DB96BC10AB7B4119\n├─• SNCUT: 6909060E60693\n├─• DEV1: 00:1A:79:AA:BB:CC:DD:EE:FF\n├─• Scan Duration ➤ 11:23:05\n╰─📺 Live list: 55 Items\nPORTUGAL⚡LIVE PT 24/7⚡BRASIL'
            labelled='[2026-06-24 5:39 AM]  Portal : http://line.example.vip/c/\nMAC Addr: 00:1A:79:19:0B:7D\nExp date: May 31, 2027, 1:06 pm\nChannels: 11071\n\nPortal : http://line.example.vip/c/\nMAC Addr: 00:1A:79:BF:F3:92'
            bare='http://example.123sat.net:80/c/\n00:1A:79:75:4D:D2\n00-1a-79-7d-ff-04\n00:1A:79:75:4D:D2'
            pg=new(); imp(pg,'\r\n\r\n'.join((scan,labelled,bare)))
            until(lambda:found(pg),'0 Xtream logins · 5 Stalker MACs across 3 portals (1 duplicate removed) | 3 batches')
            until(lambda:batches(pg),['http://example.net/c\n00:1A:79:C8:0E:33','http://line.example.vip/c\n00:1A:79:19:0B:7D\n00:1A:79:BF:F3:92','http://example.123sat.net/c\n00:1A:79:75:4D:D2\n00:1A:79:7D:FF:04'])
            assert pg.locator('.skipped').count()==0; return 'scan results, labelled lines and bare MACs, with Windows line ends; a long device ID is not taken for a MAC'
        check('Stalker lists in the three known layouts',r2)
        def r3():
            pg=new(); imp(pg,'\n'.join(['http://p1.example.com/c/|00:1A:79:AA:BB:01','http://p2.example.com/c 00:1A:79:AA:BB:02','p3.example.com/c | 00-1a-79-aa-bb-03']))
            until(lambda:batches(pg),['http://p1.example.com/c\n00:1A:79:AA:BB:01','http://p2.example.com/c\n00:1A:79:AA:BB:02','http://p3.example.com/c\n00:1A:79:AA:BB:03'])
        check('portal and MAC on one line',r3)
        def r4():
            pg=new(); imp(pg,'MAC: 00:1A:79:AA:BB:01\nPortal: http://p1.example.com/c\nExp: 2027\n\nMAC: 00:1A:79:AA:BB:02\nPortal: http://p2.example.com/c\n')
            until(lambda:batches(pg),['http://p1.example.com/c\n00:1A:79:AA:BB:01','http://p2.example.com/c\n00:1A:79:AA:BB:02'])
        check('MAC written above its portal',r4)
        def r4b():
            pg=new(); imp(pg,'MAC: 00:1A:79:AA:BB:01\nPortal: http://p1.example.com/c\nMAC: 00:1A:79:AA:BB:02\nPortal: http://p2.example.com/c\n\nhttp://p3.example.com/c\n00:1A:79:AA:BB:03\n\n00:1A:79:AA:BB:04')
            until(lambda:batches(pg),['http://p1.example.com/c\n00:1A:79:AA:BB:01','http://p2.example.com/c\n00:1A:79:AA:BB:02','http://p3.example.com/c\n00:1A:79:AA:BB:03\n00:1A:79:AA:BB:04'])
            pg.locator('#importBox').fill('00:1A:79:AA:BB:09\n\nhttp://p1.example.com/c\n00:1A:79:AA:BB:01\n00:1A:79:AA:BB:02\nhttp://p2.example.com/c\n00:1A:79:AA:BB:03')
            until(lambda:batches(pg),['http://p1.example.com/c\n00:1A:79:AA:BB:01\n00:1A:79:AA:BB:02','http://p2.example.com/c\n00:1A:79:AA:BB:03']); expect(pg.locator('.skipped summary')).to_have_text('1 line not used')
        check('MAC-first lists without blank lines; a stray MAC on top is left out and does not shift the rest',r4b)
        def r5():
            pg=new(); imp(pg,'Portal : http://p1.example.com/c/\nReal URL ➤ http://real.example.com:8080/\nhttps://t.me/somegroup\nLogo: http://p1.example.com/logo.png\n00:1A:79:AA:BB:01\nMAC:00:1A:79:AA:BB:02\n001A79AABB03\nSN: 001A79AABB04FF')
            until(lambda:batches(pg),['http://p1.example.com/c\n00:1A:79:AA:BB:01\n00:1A:79:AA:BB:02\n00:1A:79:AA:BB:03'])
        check('other links between a portal and its MACs do not take the MACs; a MAC without colons is read',r5)
        def r6():
            a='http://a.example.com'
            pg=new(); imp(pg,f'"{a}:8080/get.php?username=u1&password=p1&type=m3u",\n\'{a}:8080/get.php?username=u2&password=p2\';\n{a}/get.php?username=u3&password=p3 {a}/get.php?username=u4&password=p4\na.example.com:8080/get.php?username=u5&password=p5\n{a}/player_api.php?username=u6&password=p6\nM3U:{a}/get.php?username=u7&password=p7')
            want=[f'{a}:8080/get.php?username=u1&password=p1',f'{a}:8080/get.php?username=u2&password=p2',f'{a}/get.php?username=u3&password=p3',f'{a}/get.php?username=u4&password=p4',f'{a}:8080/get.php?username=u5&password=p5',f'{a}/get.php?username=u6&password=p6',f'{a}/get.php?username=u7&password=p7']
            until(lambda:batches(pg),['\n'.join(w+'&type=m3u_plus' for w in want)])
        check('links in quotes, two on a line, without http://, and with a label stuck on',r6)
        def r7():
            pg=new(); imp(pg,'Host: http://x.example.com:8080\nUsername: alice\nPassword: secret\n\n├─• User ➤ Allbuzzdup\n├─• Scan Date ➤ 10/23/2026\nPassword: stray')
            until(lambda:batches(pg),['http://x.example.com:8080/get.php?username=alice&password=secret&type=m3u_plus'])
        check('a server with Username and Password lines under it',r7)
        def r8():
            pg=new(); imp(pg,'00:1A:79:AA:BB:01\nhttp://a.example.com/get.php?username=nopass\njust some words')
            expect(pg.get_by_text('No Xtream links or Stalker portals/MACs found in that text.')).to_be_visible()
            expect(pg.locator('.skipped summary')).to_have_text('2 lines not used'); pg.locator('.skipped summary').click(); t=pg.locator('.skipped').inner_text()
            assert 'Line 1: No portal address for this MAC.' in t and 'Line 2: This link has no username or no password.' in t and 'just some words' not in t,t
            expect(pg.get_by_role('button',name='Check all')).to_be_disabled()
        check('lines that look like logins but cannot be used are listed with the reason',r8)
        def r9():
            pg=new(); imp(pg,S+'/c\n00:1A:79:AA:BB:01\n00:1A:79:AA:BB:02'); until(lambda:len(batches(pg)),1); t=pg.locator('.resultSide .panel').inner_text()
            assert t.count('localhost:4001')==1,t
            pre=pg.locator('.batchList'); assert pre.get_attribute('tabindex')=='0'
        check('a Stalker batch names its portal once, and its list can be reached from the keyboard',r9)
        def r10():
            pg=new(None); pg.route('https://challenges.cloudflare.com/**',lambda r:r.fulfill(content_type='text/javascript',body=WIDGET)); pg.goto(B)
            expect(pg.get_by_text('WIDGET')).to_be_visible(); pg.get_by_role('button',name='Base64').click(); expect(pg.get_by_text('WIDGET')).to_have_count(0)
            pg.get_by_role('button',name='Bulk import').click(); expect(pg.get_by_text('WIDGET')).to_be_visible()
        check('the human check is asked for on Bulk import, which checks logins, and not on Base64',r10)

    if only=='checking':
        M=['00:1A:79:00:00:01','00:1A:79:00:00:02','00:00:00:00:00:00','00:1A:79:00:00:03']
        def big():
            x=[link(f'u{i}') for i in range(100)]+[link('bad','no'),link('old'),link('forever'),link('last')]
            return '\n'.join(x)+f'\n\n{S}\n{M[0]}\n{M[1]}\n{M[2]}\n\nPortal: {S2}\nMAC: {M[3]}\nMAC: {M[0]}\n'
        def c1():
            pg=new(); imp(pg,big()); until(lambda:found(pg),'104 Xtream logins · 5 Stalker MACs across 2 portals | 5 batches')
            pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('All 109 logins checked')).to_be_visible(timeout=60000)
            # Xtream: one table for all three batches
            expect(pg.get_by_text('104 of 104',exact=True)).to_be_visible(); expect(pg.locator('.bulk .giant')).to_have_text('102'); expect(pg.locator('.bulk tbody tr')).to_have_count(104)
            heads=pg.locator('.resultSide .panelHead').all_inner_texts(); assert [h for h in heads if 'batch' in h.lower()]==['XTREAM BATCH 1 · 50 LOGINS\n50 of 50 checked','XTREAM BATCH 2 · 50 LOGINS\n50 of 50 checked','XTREAM BATCH 3 · 4 LOGINS\n4 of 4 checked','STALKER BATCH 1 · 3 MACS\n3 of 3 checked','STALKER BATCH 2 · 2 MACS\n2 of 2 checked'],heads
            pg.get_by_role('button',name=re.compile('^Failed')).click(); rows=pg.locator('.bulk tbody tr').all_inner_texts(); assert len(rows)==2 and 'Wrong username or password.' in rows[0] and 'This account expired on' in rows[1],rows
            assert re.search(r'\d{1,2} \w{3} \d{4}',pg.locator('.bulk tbody tr').nth(1).locator('.cDate').inner_text()),'the expired login shows no date'
            pg.get_by_role('button',name=re.compile('^All')).click()
            # More than 50 logins are too many for a link, so Save to Mac hands over the file.
            with pg.expect_download() as d: pg.get_by_role('button',name='Save to Mac').click()
            j=json.load(open(d.value.path())); assert d.value.suggested_filename=='logins.cedicheck' and len(j['logins'])==104 and pg.evaluate('window.__link') is None,len(j['logins'])
            # Stalker: one run over two portals
            pg.get_by_role('button',name='Stalker 5').click(); expect(pg.locator('.bulk .giant')).to_have_text('4'); expect(pg.locator('.bulk tbody tr')).to_have_count(5)
            assert pg.locator('.bulk thead').inner_text().split()==['MAC','STATUS','EXPIRES','MAX','PORTAL','CHANNELS'],pg.locator('.bulk thead').inner_text()
            rows=pg.locator('.bulk tbody tr').all_inner_texts(); assert ['localhost:4002' in r for r in rows]==[False,False,False,True,True] and 'no expiry date and no channels' in rows[2],rows
            pg.get_by_role('button',name='Copy results').click(); expect(pg.locator('.toast')).to_contain_text('Copied 5 logins'); clip=pg.evaluate('navigator.clipboard.readText()').split('\n')
            assert clip[1].split('\t')[:3]==[M[0],S,'Working'] and clip[5].split('\t')[:3]==[M[0],S2,'Working'],clip
            pg.get_by_role('button',name='Save to Mac').click(); data=pg.evaluate('window.__link').split('data=')[1]; j=json.loads(base64.urlsafe_b64decode(data+'='*(-len(data)%4)))
            assert [(l['portalUrl'],l['mac'],l['status']) for l in j['logins']]==[(S,M[0],'working'),(S,M[1],'working'),(S,M[2],'failed'),(S2,M[3],'working'),(S2,M[0],'working')],j
            pg.get_by_role('button',name='Portal',exact=True).click(); pg.get_by_role('button',name='Portal',exact=True).click(); assert 'localhost:4002' in pg.locator('.bulk tbody tr').first.inner_text()
            pg.get_by_role('button',name=f'Open {M[3]}, localhost:4002 in the single tester').click(); assert [pg.get_by_label('Portal URL').input_value(),pg.get_by_label('MAC address').input_value()]==[S2,M[3]]
            # Everything is still there on the way back
            pg.get_by_role('button',name='Bulk import').click(); expect(pg.get_by_text('All 109 logins checked')).to_be_visible(); expect(pg.get_by_role('button',name='Check again')).to_be_enabled(); return pg.errs or '109 logins in 5 batches, two kinds, two portals'
        check('Check all: every batch in one go, one table for each kind, several portals in one Stalker run',c1)
        def c2():
            pg=new(); asked=[]; pg.on('request',lambda r:asked.append(r.post_data_json['username']) if r.url.endswith('/api/check/xtream') else None)
            imp(pg,'\n'.join(link(f'slow{i}') for i in range(12))); pg.get_by_role('button',name='Check all').click()
            expect(pg.get_by_text('Batch 1 of 1 · 5 of 12 checked')).to_be_visible(timeout=10000); pg.get_by_role('button',name='Stop').click()
            expect(pg.get_by_role('button',name='Carry on')).to_be_enabled(); expect(pg.get_by_text(re.compile(r'Stopped at batch 1 of 1 · \d+ of 12 checked'))).to_be_visible()
            pg.wait_for_timeout(400); rows=pg.locator('.bulk tbody tr').all_inner_texts(); done=[r for r in rows if 'Working' in r]; assert not [r for r in rows if 'Failed' in r] and len(done)<12 and len([r for r in rows if 'Not checked' in r])==12-len(done),rows
            pg.get_by_role('button',name='Carry on').click(); expect(pg.get_by_text('All 12 logins checked')).to_be_visible(timeout=20000); expect(pg.locator('.bulk .giant')).to_have_text('12')
            assert len([u for u in set(asked) if asked.count(u)==1])>=len(done) and max(asked.count(u) for u in set(asked))<=2,sorted(asked); return f'{len(done)} had an answer when it was stopped and were not asked again'
        check('Stop leaves the rest unchecked, never failed, and Carry on finishes them',c2)
        def c3():
            pg=verified(); imp(pg,'\n'.join(link(f'slow{i}') for i in range(12))); pg.get_by_role('button',name='Check all').click()
            expect(pg.get_by_text('Batch 1 of 1 · 5 of 12 checked')).to_be_visible(timeout=10000); pg.context.clear_cookies()
            expect(pg.get_by_text('WIDGET')).to_be_visible(timeout=10000); expect(pg.get_by_role('button',name='Carry on')).to_be_enabled(); pg.wait_for_timeout(400)
            rows=pg.locator('.bulk tbody tr').all_inner_texts(); assert not [r for r in rows if 'Failed' in r],rows
            pg.evaluate(f"__t('good{time.time()}x')"); expect(pg.get_by_text('Carrying on with the rest')).to_be_visible(); expect(pg.get_by_text('All 12 logins checked')).to_be_visible(timeout=20000); expect(pg.locator('.bulk .giant')).to_have_text('12')
        check('the human check running out in the middle pauses the run, and passing it carries on',c3)
        def c4():
            head={'x-zonenew-client':'1','x-forwarded-for':'10.9.9.9'}; out=[]
            for path,body in (('check/xtream',{'username':'bob','password':'pw'}),('playlist/xtream',{'username':'bob','password':'pw'}),('check/stalker',{'mac':M[0]}),('playlist/stalker',{'mac':M[0]})):
                for u in ('http://127.0.0.1:4001','http://[::1]:4001','http://10.0.0.5','http://192.168.1.1:8080','http://169.254.169.254','http://2130706433:4001','http://app.localhost:4001'):
                    r=api().post(f'{A}/api/{path}',headers=head,data={'url':u,**body}); t=r.text()
                    assert r.status==400 and 'private network' in t and 'real.example' not in t,(path,u,r.status,t[:200])
                r=api().post(f'{A}/api/{path}',headers=head,data={'url':S,**body}); assert r.status==200,(path,r.status,r.text()[:200]); out.append(path)
            r=api().post(A+'/api/check/xtream',headers=head,data={'url':S,'username':'inward','password':'pw'}); assert r.status==400 and 'private network' in r.text(),(r.status,r.text()[:200])
            r=api().post(A+'/api/check/xtream',headers=head,data={'url':S,'username':'onward','password':'pw'}); assert r.status==200 and r.json()['ok'] is True,(r.status,r.text()[:200])
            return 'refused on '+', '.join(out)+'; a redirect to a private address is refused too, and an ordinary redirect still works'
        check('login checks and channel lists refuse private addresses',c4)
        def c5():
            pg=new(); pg.get_by_role('button',name='Stalker (MAC)').click(); pg.get_by_label('Portal URL').fill('http://localhost:4999'); pg.get_by_label('MAC').fill(M[0]); pg.get_by_role('button',name='Check',exact=True).click()
            expect(pg.get_by_text('Network error contacting the portal (ECONNREFUSED).')).to_be_visible()
        check('a Stalker portal that is down says so in plain words',c5)

    if only=='keeping':
        def k1():
            pg=new(); text=link('a')+'\n'+link('b','no'); imp(pg,text); pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('All 2 logins checked')).to_be_visible()
            pg.get_by_role('button',name='Xtream',exact=True).click(); pg.get_by_role('button',name='Bulk import').click(); assert pg.locator('#importBox').input_value()==text; expect(pg.locator('.bulk .giant')).to_have_text('1')
            pg.wait_for_timeout(700); pg.reload(); expect(pg.locator('#importBox')).to_have_value(text); expect(pg.get_by_text('All 2 logins checked')).to_be_visible(); expect(pg.locator('.bulk .giant')).to_have_text('1'); expect(pg.locator('.bulk tbody tr')).to_have_count(2)
            # A login added afterwards is the only one checked next time
            asked=[]; pg.on('request',lambda r:asked.append(r.post_data_json['username']) if r.url.endswith('/api/check/xtream') else None)
            pg.locator('#importBox').fill(text+'\n'+link('c')); expect(pg.get_by_text('Stopped at batch 1 of 1 · 2 of 3 checked')).to_be_visible(); pg.get_by_role('button',name='Carry on').click(); expect(pg.get_by_text('All 3 logins checked')).to_be_visible(); assert asked==['c'],asked
            pg.get_by_role('button',name='Clear').click(); expect(pg.locator('#importBox')).to_have_value(''); expect(pg.locator('.bulk')).to_have_count(0); pg.wait_for_timeout(700)
            assert pg.evaluate("localStorage.getItem('cedicheck_import_v1')") is None; pg.reload(); expect(pg.locator('#importBox')).to_have_value(''); return pg.errs or ''
        check('the pasted list and its results stay when you leave the tab and after a reload, until Clear',k1)
        def k2():
            pg=new(); imp(pg,link('a')); pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('All 1 login checked')).to_be_visible(); pg.wait_for_timeout(700)
            pg.get_by_role('button',name='Xtream',exact=True).click(); pg.get_by_role('button',name='Reset').click(); pg.wait_for_timeout(700); left=pg.evaluate('JSON.stringify(localStorage)'); assert 'localhost:4001' not in left,left
            pg.get_by_role('button',name='Bulk import').click(); expect(pg.locator('#importBox')).to_have_value('')
        check('Reset forgets the Bulk import list as well',k2)
        def k3():
            pg=new(); pg.get_by_role('button',name='Bulk',exact=True).click(); pg.locator('#lines').fill(link('a')+'\n'+link('b')); pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('2 of 2',exact=True)).to_be_visible()
            imp(pg,'\n'.join(link(f'n{i}') for i in range(3))); pg.get_by_role('button',name='Load into checker').click(); expect(pg.get_by_text('This replaces the 2 results in the bulk checker.')).to_be_visible()
            pg.get_by_role('button',name='Cancel').click(); expect(pg.locator('#importBox')).to_be_visible(); pg.get_by_role('button',name='Xtream',exact=True).click(); expect(pg.get_by_text('2 of 2',exact=True)).to_be_visible()
            pg.get_by_role('button',name='Bulk import').click(); pg.get_by_role('button',name='Load into checker').click(); pg.get_by_role('button',name='Replace').click()
            expect(pg.locator('#lines')).to_have_value('\n'.join(link(f'n{i}') for i in range(3))); expect(pg.get_by_text('3 logins ready. Press Check all.')).to_be_visible()
            # With nothing to replace there is nothing to ask
            pg.get_by_role('button',name='Bulk import').click(); pg.get_by_role('button',name='Load into checker').click(); expect(pg.locator('#lines')).to_be_visible()
        check('Load into checker asks before it replaces results, and says what to press next',k3)
        def k4():
            pg=new(); pg.get_by_role('button',name='Bulk',exact=True).click(); pg.locator('#lines').fill(link('old')); pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('1 of 1',exact=True)).to_be_visible()
            t=pg.locator('.bulk tbody tr .cDate').inner_text(); assert re.search(r'\d{1,2} \w{3} \d{4}',t),t; return t
        check('an expired login shows its date in the bulk table',k4)
        for w in (320,375,390,768):
            def ph():
                pg=new(w=w,h=844); imp(pg,link('a')+'\n'+link('b','no')+f'\n{S}\n00:1A:79:00:00:01'); a=pg.evaluate('document.documentElement.scrollWidth')
                pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('All 3 logins checked')).to_be_visible(); b=pg.evaluate('document.documentElement.scrollWidth'); pg.screenshot(path=f'import{w}.png',full_page=True); assert a<=w and b<=w,(a,b)
            check(f'Bulk import has no sideways scroll at {w}px',ph)

    if only=='moving':
        for w,h in ((1280,900),(1180,820),(820,1180),(390,844)):
            def m1():
                pg=new(w=w,h=h); bar=pg.locator('.jumpBar'); expect(bar).to_have_count(0); imp(pg,link('a')); until(lambda:len(batches(pg)),1); pg.wait_for_timeout(200); expect(bar).to_have_count(0)
                pg.locator('#importBox').fill('\n'.join(link(f'u{i}') for i in range(118))+'\n'+link('bad','no')+f'\n{S}\n00:1A:79:00:00:01'); pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('All 120 logins checked')).to_be_visible(timeout=60000)
                y=lambda:pg.evaluate('Math.round(scrollY)'); end=lambda:pg.evaluate('document.documentElement.scrollHeight-innerHeight-Math.round(scrollY)'); top=lambda q,i=0:round(pg.locator(q).nth(i).bounding_box()['y'])
                jump=bar.get_by_label('Jump to'); here=lambda:jump.get_attribute('data-here'); says=lambda:jump.locator('option').first.inner_text().strip(); assert [o.strip() for o in jump.locator('option').all_inner_texts()]==['Jump to…','1–50 of 119','51–100 of 119','101–119 of 119','Xtream batch 1','Xtream batch 2','Xtream batch 3','Stalker batch 1'],jump.locator('option').all_inner_texts()
                pg.screenshot(path=f'move{w}-top.png')
                jump.select_option('r50'); head=pg.locator('.bulk thead').bounding_box(); head=round(head['height']) if head else 0; until(lambda:abs(top('.bulk tbody tr',50)-head)<=2,True); until(here,'r50'); until(says,'At 51–100 of 119'); pg.screenshot(path=f'move{w}-row51.png')
                if head: assert abs(top('.bulk thead'))<=1,top('.bulk thead')
                pg.mouse.wheel(0,-600); until(here,'r0')
                jump.select_option('b0'); until(lambda:abs(top('.panel:has(.batchList)')-12)<=2,True); until(here,'b0'); until(says,'At Xtream batch 1')
                # The menu rests on its first line, so choosing the place already on screen is still a change and goes back to its start.
                jump.select_option('r50'); until(here,'r50'); pg.mouse.wheel(0,400); pg.wait_for_timeout(200); assert jump.input_value()=='' and here()=='r50',(jump.input_value(),here())
                jump.select_option('r50'); until(lambda:abs(top('.bulk tbody tr',50)-head)<=2,True)
                # A batch near the end cannot reach the top of the screen. The menu still names the one that was chosen, until the page is scrolled.
                jump.select_option('b2'); until(here,'b2'); assert end()<=1,end(); pg.mouse.wheel(0,-300); until(lambda:here()!='b2',True)
                bar.get_by_role('button',name='Bottom').click(); until(lambda:end()<=1,True); until(here,'b3'); pg.screenshot(path=f'move{w}-bottom.png')
                last=pg.get_by_role('button',name='Load into checker').last.bounding_box(); assert last['y']+last['height']<=bar.bounding_box()['y'],(last,bar.bounding_box())
                bar.get_by_role('button',name='Top').click(); until(y,0); until(here,''); until(says,'Jump to…')
                # The rows follow the filter
                pg.get_by_role('button',name=re.compile('^Failed')).click(); until(lambda:jump.locator('option').nth(1).inner_text().strip(),'1–1 of 1')
                assert pg.evaluate('document.documentElement.scrollWidth')<=w
                # Opening a row in the single tester and coming back lands where the list was left.
                pg.get_by_role('button',name=re.compile('^All')).first.click(); jump.select_option('r100'); until(here,'r100'); pg.mouse.wheel(0,250); pg.wait_for_timeout(300); was=y(); assert was>3000,was
                pg.locator('.bulk tbody tr.canOpen').nth(104).locator('button').first.click(); expect(pg.get_by_label('Username')).to_have_value('u104'); until(y,0); expect(bar).to_have_count(0)
                pg.get_by_role('button',name='Bulk import').click(); until(lambda:abs(y()-was)<=2,True); until(here,'r100')
                pg.get_by_role('button',name='Xtream',exact=True).click(); expect(bar).to_have_count(0); return pg.errs or ''
            check(f'a long list has a bar for the top, the bottom, any 50 rows and any batch at {w}x{h}',m1)
        for w,h in ((1280,900),(390,844)):
            def m2():
                pg=new(w=w,h=h); bar=pg.locator('.jumpBar'); pg.get_by_role('button',name='Bulk',exact=True).click(); pg.locator('#lines').fill('\n'.join(link(f'u{i}') for i in range(4))); pg.get_by_role('button',name='Check all').click()
                expect(pg.get_by_text('4 of 4',exact=True)).to_be_visible(timeout=60000); pg.wait_for_timeout(300)
                if w>1000: expect(bar).to_have_count(0)  # a short table on a wide screen needs no bar
                pg.locator('#lines').fill('\n'.join(link(f'u{i}') for i in range(50))); pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('50 of 50',exact=True)).to_be_visible(timeout=60000)
                expect(bar).to_have_count(1); assert bar.locator('select').count()==0 and [t.strip().lower() for t in bar.locator('button').all_inner_texts()]==['↑ top','↓ bottom'],bar.locator('button').all_inner_texts()
                bar.get_by_role('button',name='Bottom').click(); until(lambda:pg.evaluate('document.documentElement.scrollHeight-innerHeight-Math.round(scrollY)')<=1,True)
                rows=pg.locator('.bulk tbody tr').last.bounding_box(); assert rows['y']+rows['height']<=bar.bounding_box()['y'],(rows,bar.bounding_box())
                bar.get_by_role('button',name='Top').click(); until(lambda:pg.evaluate('Math.round(scrollY)'),0); assert pg.evaluate('document.documentElement.scrollWidth')<=w; pg.screenshot(path=f'move-bulk{w}.png'); return pg.errs or ''
            check(f'the ordinary Bulk checker gets Top and Bottom for a long table at {w}x{h}',m2)
    br.close()
