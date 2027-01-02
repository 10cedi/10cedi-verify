"""The awkward paths: paste a login, the logo loader under attack, the /verify page, browser protections and bot blocking.\nGroups: paste, security, bots. Uses mock-edge.js.

Run with tests/browser/run.sh, which builds the site and starts the servers these tests expect.
"""
import os,sys,re,time,json
from urllib.parse import quote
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
    PUB='http://pub.test:4001'  # stands in for a public website; see stub-cloudflare.js
    if only=='forms':
        def p1():
            pg=new(); paste(pg,'Server URL',S+'/get.php?username=livingroom&password=p%40ss%2Bw%20rd&type=m3u_plus'); v=vals(pg,'Server URL','Username','Password'); assert v==[S,'livingroom','p@ss+w rd'],v
            pg.get_by_role('button',name='Check',exact=True).click(); expect(pg.get_by_text('days left')).to_be_visible()
            pg.get_by_role('button',name='Sport',exact=True).click(); expect(pg.get_by_text('BBC One')).to_be_visible(); h=pg.locator('a[title="Play in IINA"]').last.get_attribute('href'); c=pg.evaluate("()=>window.__c"); return h
        check('paste Xtream link with special characters, check, play link',p1)
        def p2():
            pg=new(); paste(pg,'Server URL','Portal: http://localhost:4001/c\nMAC: 00-1a-79-aa-bb-cc'); v=vals(pg,'Portal URL','MAC address'); assert v==['http://localhost:4001/c','00:1A:79:AA:BB:CC'],v
            pg.get_by_role('button',name='Check',exact=True).click(); expect(pg.get_by_text('1 Jun 2027')).to_be_visible()
        check('paste Stalker login on the Xtream page switches page',p2)
        def p3():
            pg=new(); paste(pg,'Server URL',S); v=vals(pg,'Server URL','Username','Password'); assert v==[S,'',''],v
        check('plain address pastes as normal',p3)
        def p4():
            pg=new(); pg.get_by_role('button',name='Stalker (MAC)').click(); paste(pg,'Portal URL','M3U:'+S+'/get.php?username=a&password=pw&type=m3u_plus&output=ts'); v=vals(pg,'Server URL','Username','Password'); assert v==[S,'a','pw'],v
        check('Xtream link with label, pasted on Stalker page',p4)
        def p5():
            pg=new(); paste(pg,'Server URL','localhost:4001/get.php?username=a&password=pw'); return vals(pg,'Server URL','Username','Password')
        check('INFO link without http://',p5)
        def p6():
            pg=new(); paste(pg,'Username',S+'/get.php?username=a&password=pw'); v=vals(pg,'Server URL','Username','Password'); assert v==[S,'a','pw'],v
            pg=new(); paste(pg,'Password',S+'/get.php?username=b&password=pw2'); v=vals(pg,'Server URL','Username','Password'); assert v==[S,'b','pw2'],v
            pg=new(); pg.get_by_role('button',name='Stalker (MAC)').click(); paste(pg,'MAC address','http://localhost:4001/c\n00:1A:79:AA:BB:CC'); v=vals(pg,'Portal URL','MAC address'); assert v==['http://localhost:4001/c','00:1A:79:AA:BB:CC'],v
            pg=new(); paste(pg,'Password','just-a-password'); paste(pg,'Username','someone'); v=vals(pg,'Server URL','Username','Password'); assert v==['','someone','just-a-password'],v
        check('a whole login pasted into Username, Password or MAC address fills the form; plain text pastes as normal',p6)
        def p7():
            pg=new(); paste(pg,'Server URL',S+'/get.php?username=a&password=pw\n'+S+'/get.php?username=b&password=pw'); return vals(pg,'Server URL','Username','Password')
        check('INFO two logins pasted into single',p7)
        def p8():
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); paste(pg,'Server URL',S+'/get.php?username=zed&password=pw'); assert pg.get_by_text('days left').count()==0; return vals(pg,'Username')
        check('pasting a new login clears the old result',p8)
        def p9():
            pg=new(); paste(pg,'Server URL',S+'/get.php?username=a&password=p#w&x'); return vals(pg,'Server URL','Username','Password')
        check('INFO password with unencoded # and &',p9)
        def p10():
            pg=new(); pg.get_by_role('button',name='Bulk',exact=True).click(); pg.evaluate('t=>navigator.clipboard.writeText(t)','http://localhost:4001/c\n00:1A:79:AA:BB:CC'); pg.locator('#lines').click(); pg.keyboard.press('Control+V'); return pg.locator('#lines').input_value()
        check('INFO paste in bulk box is left alone',p10)
        LINK,STB=S+'/get.php?username=a&password=pw','http://localhost:4001/c\n00:1A:79:AA:BB:CC'
        def key(pg,text): pg.evaluate('t=>navigator.clipboard.writeText(t)',text); pg.keyboard.press('Control+V'); pg.wait_for_timeout(300)
        def focused(pg): return pg.evaluate('document.activeElement.id')
        def p11():
            pg=new(); key(pg,LINK); v=vals(pg,'Server URL','Username','Password'); assert v==[S,'a','pw'],v
            pg.get_by_role('button',name='Stalker (MAC)').click(); assert focused(pg)=='f-portal-url',focused(pg)
            pg.reload(); pg.wait_for_load_state('networkidle'); assert focused(pg)=='f-portal-url',focused(pg)
            key(pg,STB); v=vals(pg,'Portal URL','MAC address'); assert v==['http://localhost:4001/c','00:1A:79:AA:BB:CC'],v; assert not pg.errs,pg.errs
        check('paste straight after opening, on the Xtream and the Stalker page',p11)
        def p12():
            pg=new(); pg.evaluate("document.activeElement.blur();window.dispatchEvent(new Event('focus'))"); assert focused(pg)=='f-server-url',focused(pg)
            pg.get_by_label('Username').click(); pg.evaluate("window.dispatchEvent(new Event('focus'))"); assert focused(pg)=='f-username',focused(pg)
        check('coming back to the window focuses the address box, unless another box is in use',p12)
        def p13():
            pg=new(); pg.locator('.themeBtn').click(); key(pg,LINK); v=vals(pg,'Username'); assert v==['a'],v
            login(pg); pg.get_by_role('button',name='News',exact=True).click(); pg.get_by_label('Search channels').click(); key(pg,STB); v=vals(pg,'Portal URL','MAC address'); assert v==['http://localhost:4001/c','00:1A:79:AA:BB:CC'],v
        check('a whole login pasted outside the form fills it',p13)
        def p14():
            pg=new(has_touch=True,is_mobile=True); assert focused(pg)=='',focused(pg)
        check('touch screens do not get the cursor on opening',p14)
        def p15():
            pg=new(None); pg.goto(A+'/#bulk'); pg.wait_for_load_state('networkidle'); assert focused(pg)=='importBox',focused(pg); assert pg.url==A+'/',pg.url
            key(pg,LINK+'\n'+STB); assert pg.locator('#importBox').input_value()==LINK+'\n'+STB
            pg.goto(A+'/#single'); pg.wait_for_timeout(300); assert focused(pg)=='f-server-url',focused(pg); key(pg,LINK); assert vals(pg,'Username')==['a'],vals(pg,'Username')
            pg.goto(A+'/#bulk'); pg.wait_for_timeout(300); key(pg,'new '+LINK); assert pg.locator('#importBox').input_value()=='new '+LINK,pg.locator('#importBox').input_value()
            assert pg.url==A+'/' and not pg.errs,(pg.url,pg.errs)
        check('#single and #bulk open their page ready to paste, when opening the site and when it is already open',p15)
        def p16():
            pg=new(); pg.get_by_role('button',name='Stalker (MAC)').click(); pg.get_by_role('button',name='Bulk',exact=True).click(); pg.wait_for_timeout(300)
            pg.goto(A+'/#single'); pg.wait_for_timeout(300); assert focused(pg)=='f-portal-url',focused(pg)
            pg.get_by_role('button',name='Bulk',exact=True).click(); pg.wait_for_timeout(300); pg.goto('about:blank'); pg.goto(A+'/#single'); pg.wait_for_load_state('networkidle'); assert focused(pg)=='f-portal-url',focused(pg)
            pg.goto('about:blank'); pg.goto(A+'/#else'); pg.wait_for_load_state('networkidle'); assert pg.url.endswith('#else') and pg.get_by_label('Portal URL').count()==1
        check('#single wins over the page used last, and any other ending changes nothing',p16)
        def p17():
            pg=new(); pg.route('**/api/check/**',lambda r:None); login(pg); expect(pg.get_by_role('button',name='Checking…')).to_be_visible(); pg.goto(A+'/#bulk')
            expect(pg.locator('.toast')).to_contain_text('still running'); assert pg.locator('#importBox').count()==0 and vals(pg,'Username')==['bob']
        check('#bulk during a check leaves the page where it is and says why',p17)
        def p18():
            pg=new(); key(pg,STB); pg.goto(A+'/#single'); pg.wait_for_timeout(300); v=vals(pg,'Portal URL','MAC address'); assert v==['http://localhost:4001/c','00:1A:79:AA:BB:CC'],v
            key(pg,LINK); pg.goto(A+'/#single'); pg.wait_for_timeout(300); v=vals(pg,'Server URL','Username','Password'); assert v==[S,'a','pw'],v
            pg.goto(A+'/#bulk'); pg.wait_for_timeout(300); key(pg,LINK); pg.goto(A+'/#bulk'); pg.wait_for_timeout(300); assert pg.locator('#importBox').input_value()==LINK
            pg.goto(A+'/#single'); pg.wait_for_timeout(300); v=vals(pg,'Server URL','Username','Password'); assert v==[S,'a','pw'],v
        check('#single and #bulk keep a login that was pasted just before they arrive',p18)
        def at(pg,box): pg.wait_for_timeout(300); assert focused(pg)==box and pg.url==A+'/' and not pg.errs,(focused(pg),pg.url,pg.errs)
        def p19():
            for end,box,other in (('#xtream','f-server-url','Stalker (MAC)'),('#stalker','f-portal-url','Xtream')):
                pg=new(None); pg.goto(A+'/'+end); pg.wait_for_load_state('networkidle'); at(pg,box)
                for run in ('Single','Bulk'):  # from the other type, already open and then opened afresh
                    for fresh in (False,True):
                        pg.get_by_role('button',name=other,exact=True).click(); pg.get_by_role('button',name=run,exact=True).click(); pg.wait_for_timeout(300)
                        if fresh: pg.goto('about:blank')
                        pg.goto(A+'/'+end); pg.wait_for_load_state('networkidle'); at(pg,box)
                pg.get_by_role('button',name='Bulk',exact=True).click(); pg.goto(A+'/'+end); at(pg,box)  # same type, on Bulk
                pg.goto(A+'/#bulk'); at(pg,'importBox'); pg.goto(A+'/'+end); at(pg,box)  # from Bulk import
        check('#xtream and #stalker open Single on that type, from the other type, Bulk and Bulk import',p19)
        def p20():
            pg=new(None); pg.goto(A+'/#stalker'); pg.wait_for_load_state('networkidle'); key(pg,STB); pg.goto(A+'/#stalker'); at(pg,'f-portal-url'); v=vals(pg,'Portal URL','MAC address'); assert v==['http://localhost:4001/c','00:1A:79:AA:BB:CC'],v
            pg.goto(A+'/#xtream'); at(pg,'f-server-url'); key(pg,LINK); pg.goto(A+'/#xtream'); at(pg,'f-server-url'); v=vals(pg,'Server URL','Username','Password'); assert v==[S,'a','pw'],v
            pg.route('**/api/check/**',lambda r:None); pg.get_by_role('button',name='Check',exact=True).click(); expect(pg.get_by_role('button',name='Checking…')).to_be_visible(); pg.goto(A+'/#stalker')
            expect(pg.locator('.toast')).to_contain_text('still running'); assert pg.url==A+'/' and vals(pg,'Username')==['a'],pg.url
        check('#xtream and #stalker keep a pasted login, and wait for a running check',p20)
        def sv():
            pg=new(); bulk(pg,[('a','pw'),('b','no'),('old','pw')]); expect(pg.get_by_text('3 of 3',exact=True)).to_be_visible(); pg.get_by_role('button',name=re.compile('^Failed')).click(); pg.get_by_role('button',name='Save to Mac').click()
            d=json.loads(pg.evaluate("atob(__link.split('data=')[1].replace(/-/g,'+').replace(/_/g,'/'))")); return [(l['username'],l['status'],l['reason'],l['expires']) for l in d['logins']]
        check('Save to Mac sends only filtered rows, with reasons',sv)
        def sv2():
            pg=new(); bulk(pg,[(f'user{i}longername','pw') for i in range(50)]); expect(pg.get_by_text('50 of 50',exact=True)).to_be_visible(timeout=20000); pg.get_by_role('button',name='Save to Mac').click(); return 'link length for 50 logins: %d characters'%pg.evaluate('__link.length')
        check('INFO Save to Mac link size',sv2)
        SENT="JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(__link.split('data=')[1].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)))).logins.map(l=>l.tags)"
        def sent(pg): pg.get_by_role('button',name='Save to Mac').click(); return pg.evaluate(SENT)
        def tag(pg,n): return pg.get_by_role('button',name='Tag '+n,exact=True)
        def tg1():
            pg=new(); login(pg,'tags'); expect(pg.get_by_role('button',name='UK | 24/7 Movies',exact=True)).to_be_visible(); assert sent(pg)==[[]]
            for n in ('UK | 24/7 Movies','24-7 Shows','²⁴/⁷ Kids','Channel 247','24x7 Music'): assert tag(pg,n).count()==0,n
            tag(pg,'UK | Sport 2024').click(); assert tag(pg,'News').count()==2; tag(pg,'News').first.click(); expect(pg.get_by_text('Pick a category')).to_be_visible(); assert sent(pg)==[['UK | Sport 2024','News']]
            expect(pg.get_by_role('button',name='Download file')).to_be_visible(); pg.screenshot(path='tags.png',full_page=True); tag(pg,'Sport').click(); expect(pg.get_by_role('button',name='Download file')).to_have_count(0)
            pg.get_by_role('button',name='Remove tag News').click(); pg.get_by_role('button',name='Sport',exact=True).click(); expect(pg.get_by_text('BBC One')).to_be_visible(); assert sent(pg)==[['UK | Sport 2024','Sport']]
            login(pg,'tags'); expect(tag(pg,'Sport')).to_be_visible(); assert sent(pg)==[[]]
            tag(pg,'Sport').click(); login(pg,'tags','no'); expect(pg.get_by_text('Wrong username or password.')).to_be_visible(); assert sent(pg)==[[]]
            login(pg,'tags'); tag(pg,'Sport').click(); bulk(pg,[('a','pw'),('b','no')]); expect(pg.get_by_text('2 of 2',exact=True)).to_be_visible(); assert sent(pg)==[[],[]]
        check('tags: picked groups are sent once each, no 24/7 groups, none after a new, failed or bulk check',tg1)
        def tg2():
            pg=new(); pg.get_by_role('button',name='Stalker (MAC)').click(); pg.get_by_label('Portal URL').fill(S+'/c'); pg.get_by_label('MAC address').fill('00:1A:79:AA:BB:CC'); pg.get_by_role('button',name='Check',exact=True).click()
            tag(pg,'Movies').click(); assert tag(pg,'24/7 Films').count()==0; assert sent(pg)==[['Movies']]
            pg=new(ua='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',init="Object.defineProperty(navigator,'platform',{get:()=>'Win32'})"); login(pg); expect(pg.get_by_role('button',name='Sport',exact=True)).to_be_visible(); assert tag(pg,'Sport').count()==0
        check('tags: Stalker genres too, and no tag buttons where Save to Mac is hidden',tg2)

        def tap():
            pg=new(w=820,h=1180,has_touch=True); bulk(pg,[('a','pw'),('b','no')]); expect(pg.get_by_text('2 of 2',exact=True)).to_be_visible()
            hgt=pg.evaluate("(()=>{const b=document.querySelector('.bulk .cMain button');const r=b.getBoundingClientRect();const a=getComputedStyle(b,'::after');return r.height-parseFloat(a.top)-parseFloat(a.bottom)})()"); assert hgt>=44,hgt
            x=pg.locator('.bulk .cMain button').first.bounding_box(); pg.touchscreen.tap(x['x']+10,x['y']-8); expect(pg.get_by_label('Username')).to_have_value('a'); return 'tap area %dpx tall'%hgt
        check('iPad: the login links in the bulk table are big enough to tap',tap)
    if only=='security':
        rq=api()
        def img(u,base=A): return rq.get(f'{base}/api/image?client=1',params={'url':u})
        def want(u,status,typ=None):
            r=img(u); assert r.status==status,(u,r.status,r.text()[:80])
            if typ: assert r.headers['content-type']==typ,(u,r.headers['content-type'])
            return r
        def good():
            r=want(PUB+'/logo.png',200,'image/png'); h=r.headers
            assert 'sandbox' in h['content-security-policy'] and h['x-content-type-options']=='nosniff' and h['cache-control']=='private, max-age=86400',h
            want(PUB+'/logo.svg',200,'image/svg+xml'); want(PUB+'/redir-ok',200,'image/png'); want(PUB+'/mislabelled',200,'image/png')
        check('real images still come through (PNG, SVG, after a redirect, with a wrong label)',good)
        def notimg():
            for u in ('/evil.html','/fake.png','/secret'): r=want(PUB+u,415); assert 'STOLEN' not in r.text() and 'TOPSECRET' not in r.text()
            want(PUB+'/big',413); want(PUB+'/loop',502)
        check('web pages, text, oversized files and redirect loops are refused',notimg)
        def private():
            out={}
            for u in ('http://vm:4001/secret','http://mix.test:4001/secret',PUB+'/redir',PUB+'/redir-name','http://127.0.0.1:4001/secret','http://[::1]:4001/secret','http://[::ffff:127.0.0.1]:4001/secret','http://2130706433:4001/secret','http://0x7f.1:4001/secret','http://169.254.169.254/latest/meta-data/','http://localhost:4001/secret','http://[fd00::1]/x','http://100.64.0.1/x','file:///etc/passwd'):
                r=img(u); assert r.status==400 and 'TOPSECRET' not in r.text(),(u,r.status,r.text()[:60]); out[u]=r.json()['error']
            return set(out.values())
        check('private addresses are refused, by name, by redirect and by number',private)
        # ---- The 2026-12-30 security fixes. C is a production server that has lost its secret (see run.sh).
        C='http://localhost:3203'; head={'x-zonenew-client':'1'}
        def chk(u,base=A,url=S,h={},who=None): return (who or rq).post(base+'/api/check/xtream',headers={**head,**h},data={'url':url,'username':u,'password':'pw'},timeout=40000)
        def big():
            t=time.time()
            for u in ('endless','bomb'):
                r=chk(u); assert r.status==502 and 'too large' in r.text(),(u,r.status,r.text()[:120])
            d=time.time()-t; assert d<15,d
            r=chk('gz'); assert r.status==200 and r.json()['ok'] is True,(r.status,r.text()[:120]); return 'both cut off within %.1fs'%d
        check('an endless answer and a packed bomb are cut off, and a packed answer still reads',big)
        def slow():
            t=time.time(); r=chk('drip'); d=time.time()-t; assert r.status==502 and 'timed out' in r.text() and 15<d<27,(r.status,d,r.text()[:120]); return 'ended after %.0fs'%d
        check('an answer sent a byte a second ends at the time limit',slow)
        def names():
            for u in ('http://mix.test:4001','http://[2002:7f00:1::]:4001','http://[64:ff9b:1::1]:4001','http://[::ffff:0:127.0.0.1]:4001','http://[2001:0:1::1]:4001'):
                r=chk('bob',url=u); assert r.status==400 and 'private network' in r.text(),(u,r.status,r.text()[:120])
            r=chk('bob',url='http://no-such-server.invalid:4001'); assert r.status==502 and 'Network error contacting' in r.text() and 'real.example' not in r.text(),(r.status,r.text()[:120]); return r.json()['error']
        check('a name with one private answer, wrapped IPv4 addresses and a name that cannot be found are all refused',names)
        def flood():
            b={'mac':'00:1A:79:AA:BB:CC','genreId':'1','all':True}; n0=int(rq.get(S+'/flood/count').text())
            r=rq.post(A+'/api/playlist/stalker',headers=head,data={'url':S+'/flood',**b}); n=int(rq.get(S+'/flood/count').text())-n0
            assert r.status==200 and len(r.json()['channels'])==4 and n<=16,(r.status,n,r.text()[:120])
            r=rq.post(A+'/api/playlist/stalker',headers=head,data={'url':S+'/hop',**b}); e=int(rq.get(S+'/flood/elsewhere').text()); assert r.status==200 and len(r.json()['channels'])==1 and e==0,(r.status,e,r.text()[:120])
            return 'a portal claiming a million channels was asked for %d pages; none of its redirects to another host were followed'%n
        check('"load all channels" stops when the portal runs out, and stays on the portal',flood)
        def gate():
            u=B+'/api/image?client=1&url='+quote(PUB+'/logo.png',safe=''); who=api(); out={}
            r=who.get(u); assert r.status==403 and r.json()['code']=='human_verification_required',(r.status,r.text()[:80])
            v6='2001:db8:1:2:aaaa::1'; r=who.post(B+'/api/verify-human',headers={**head,'x-forwarded-for':v6},data={'token':f'good{time.time()}gate'}); assert r.ok,(r.status,r.text())
            ck={'cookie':r.headers['set-cookie'].split(';')[0]}
            for ip,ok in ((v6,True),('2001:db8:1:2:bbbb::2',True),('2001:db8:1:3::1',False),('203.0.113.9',False)):
                h={**ck,'x-forwarded-for':ip}; s1=who.get(u,headers=h).status; s2=chk('bob',B,h=h,who=who).status; out[ip]=(s1,s2)
                assert (s1,s2)==((200,200) if ok else (403,403)),(ip,s1,s2)
            assert who.get(B+'/api/check-verification',headers={**ck,'x-forwarded-for':'203.0.113.9'}).json()['verified'] is False
            v4='198.51.100.7'; r=who.post(B+'/api/verify-human',headers={**head,'x-forwarded-for':v4},data={'token':f'good{time.time()}gate4'}); ck={'cookie':r.headers['set-cookie'].split(';')[0]}
            assert chk('bob',B,h={**ck,'x-forwarded-for':v4},who=who).status==200 and chk('bob',B,h={**ck,'x-forwarded-for':'198.51.100.8'},who=who).status==403
            return out
        check('the logo loader needs the human check, and a pass only works from the network it was given to',gate)
        def trusted():
            who=api(); out={}
            for ip,ok in (('192.0.2.44',True),('2001:db8:77:1:aaaa::9',True),('192.0.2.45',False),('2001:db8:77:2::5',False),('203.0.113.9, 192.0.2.44',False),('unknown',False),('',False)):
                h={'x-forwarded-for':ip}; v=who.get(B+'/api/check-verification',headers=h).json()['verified']; s1=chk('bob',B,h=h,who=who).status; out[ip]=(v,s1)
                assert (v,s1)==((True,200) if ok else (False,403)),(ip,v,s1)
            assert who.get(C+'/api/check-verification',headers={'x-forwarded-for':'192.0.2.44'}).json()['verified'] is False
            for ip,boxes in (('192.0.2.44',0),('192.0.2.45',1)):
                pg=new(None); pg.context.set_extra_http_headers({'x-forwarded-for':ip}); pg.goto(B); pg.wait_for_load_state('networkidle'); expect(pg.get_by_text('Quick human check')).to_have_count(boxes)
                if not boxes: login(pg); expect(pg.get_by_text('Quick human check')).to_have_count(0); expect(pg.get_by_role('button',name='Copy result')).to_be_enabled()
                pg.context.close()
            return out
        check('network settings',trusted)
        def lost():
            r=chk('bob',C); assert r.status==403 and r.json()['code']=='human_verification_required',(r.status,r.text()[:80])
            assert rq.get(C+'/api/check-verification').json()['verified'] is False
            assert rq.get(C+'/api/image?client=1',params={'url':PUB+'/logo.png'}).status==403
            for path,body in (('playlist/xtream',{'username':'bob','password':'pw'}),('check/stalker',{'mac':'00:1A:79:AA:BB:CC'}),('playlist/stalker',{'mac':'00:1A:79:AA:BB:CC'})):
                assert rq.post(f'{C}/api/{path}',headers=head,data={'url':S,**body}).status==403,path
            r=rq.post(B+'/api/verify-human',headers={**head,'content-type':'application/json'},data='{not json'); assert r.status==400 and 'SECRET' not in r.text(),(r.status,r.text())
        check('a live site that has lost its secret refuses every check instead of letting everyone in',lost)
        def csp():
            for u in ('/','/verify'):
                h=rq.get(A+u).headers; c=h.get('content-security-policy','')
                for part in ("default-src 'self'","connect-src 'self' https://challenges.cloudflare.com","frame-src https://challenges.cloudflare.com","frame-ancestors 'none'","object-src 'none'","form-action 'self'"): assert part in c,(u,part,c)
            for u in ('/','/verify','/api/check-verification'): assert rq.get(A+u).headers.get('referrer-policy')=='strict-origin-when-cross-origin',u
            assert 'script-src' not in img(PUB+'/logo.png').headers['content-security-policy']
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); pg.get_by_role('button',name='Sport',exact=True).click(); expect(pg.get_by_text('BBC One')).to_be_visible(); pg.wait_for_timeout(500); assert not pg.errs,pg.errs
            sent=pg.evaluate("u=>fetch(u,{mode:'no-cors'}).then(()=>'sent',()=>'blocked')",S+'/secret'); assert sent=='blocked',sent
            pic=pg.evaluate("u=>new Promise(d=>{const i=new Image();i.onload=()=>d('loaded');i.onerror=()=>d('blocked');i.src=u})",S+'/logo.png'); assert pic=='blocked',pic
            scr=pg.evaluate("u=>new Promise(d=>{const s=document.createElement('script');s.onload=()=>d('ran');s.onerror=()=>d('blocked');s.src=u;document.head.append(s)})",S+'/logo.png'); assert scr=='blocked',scr
            return 'a page cannot send data to, or load pictures or scripts from, another website'
        check('pages carry a content policy that keeps data on this site, and the site still works under it',csp)
        def formula():
            pg=new(); bulk(pg,[('formula','pw'),('bob','pw')]); expect(pg.get_by_text('2 of 2',exact=True)).to_be_visible(); pg.get_by_role('button',name='Copy results').click(); pg.wait_for_timeout(400)
            rows=pg.evaluate('navigator.clipboard.readText()').split('\n'); cell=[c for c in rows[1].split('\t') if 'HYPERLINK' in c]; assert len(cell)==1 and cell[0].startswith("'\""),rows[1]; return cell[0][:24]
        check('a formula hidden behind a quote is copied as text',formula)
        def page_attack():
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); out={}
            pg.goto(f'{A}/api/image?client=1&url={PUB}/evil.html'); pg.wait_for_timeout(400); out['html']=pg.title()[:30]; assert 'STOLEN' not in pg.title()
            pg.goto(f'{A}/api/image?client=1&url={PUB}/evil.svg'); pg.wait_for_timeout(600)
            try: x=pg.evaluate("document.documentElement.getAttribute('data-x')")
            except Exception as e: x='(page scripts blocked)'
            assert not (x or '').startswith('SVG'),x; out['svg']=x; return out
        check('opening a crafted link no longer runs a script or reads the saved login',page_attack)
        def logos():
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); pg.get_by_role('button',name='Sport',exact=True).click(); expect(pg.get_by_text('BBC One')).to_be_visible(); pg.wait_for_timeout(800)
            w=pg.evaluate("[...document.querySelectorAll('img')].filter(i=>i.src.includes('/api/image')).map(i=>[i.naturalWidth,getComputedStyle(i).display])"); assert len(w)==2 and all(x[0]>0 for x in w),w; return w
        check('channel logos still show in the list (PNG and SVG)',logos)
        def verify():
            out={}
            for base in (A,B):
                for v in ('//example.com/x','/\\example.com/x','/%09/example.com/x','https://example.com/x','/.//example.com/x','/x/..//example.com/x','/.%2F/example.com/x','/?a=1'):
                    pg=new(None); pg.route('**://example.com/**',lambda r:r.fulfill(body='EXTERNAL SITE')); pg.goto(f'{base}/verify?returnTo='+quote(v,safe='')); pg.wait_for_timeout(1500)
                    if base==B:
                        expect(pg.get_by_text('about 17 minutes')).to_be_visible(); pg.get_by_role('button',name='Back').click(); pg.wait_for_timeout(700)
                    assert pg.url.startswith(base+'/') and 'verify' not in pg.url.split('?')[0],(v,pg.url); out[base[-4:]+' '+v]=pg.url[len(base):]
            return out
        check('/verify only returns to this site, and gives the real time',verify)
        def headers():
            for u in ('/','/verify','/api/check-verification'):
                h=rq.get(A+u).headers; assert h.get('x-frame-options')=='DENY' and h.get('x-content-type-options')=='nosniff' and h.get('x-robots-tag','').startswith('noindex, nofollow') and 'x-powered-by' not in h,(u,h)
            assert rq.post(A+'/api/fetch-reddit',data={'url':'https://reddit.com/r/x'}).status==404
            pg=new(None); pg.set_content(f'<iframe src="{A}/" width=800 height=600></iframe>'); pg.wait_for_timeout(1200); return 'frames: %d, framed page text: %r'%(len(pg.frames),pg.frames[-1].evaluate('document.body?document.body.innerText.slice(0,20):""') if len(pg.frames)>1 else '')
        check('browser protections on every page, Reddit address gone',headers)
        def smoke():
            pg=new(); pg.get_by_role('button',name='Bulk',exact=True).click(); pg.locator('#lines').fill('\n'.join(f'{S}/get.php?username={n}&password=pw' for n in ('a','soon','old'))); pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('3 of 3',exact=True)).to_be_visible()
            pg.get_by_role('button',name='Stalker (MAC)').click(); pg.get_by_role('button',name='Single',exact=True).click(); pg.get_by_label('Portal URL').fill(S+'/c'); pg.get_by_label('MAC address').fill('00:1A:79:AA:BB:CC'); pg.get_by_role('button',name='Check',exact=True).click(); expect(pg.get_by_text('days left')).to_be_visible()
            pg=new(B); expect(pg.get_by_text('Quick human check')).to_be_visible()
        check('checks still work (Xtream bulk, Stalker single, human check shown)',smoke)
    if only=='bots':
        HOME=lambda ua: br.new_context(user_agent=ua).request
        BOTS={'GPTBot':'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)','ClaudeBot':'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)','ChatGPT-User':'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ChatGPT-User/1.0; +https://openai.com/bot)','PerplexityBot':'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)','Bytespider':'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)','CCBot':'CCBot/2.0 (https://commoncrawl.org/faq/)','meta-externalagent':'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)','python-requests':'python-requests/2.32.3','curl':'curl/8.5.0','headless Chrome':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36','Scrapy':'Scrapy/2.11 (+https://scrapy.org)'}
        PEOPLE={'Safari on Mac':MAC,'Safari on iPad':'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1','Chrome':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36','Firefox':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0','Googlebot (may look, told not to list)':'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'}
        def refused():
            for name,ua in BOTS.items():
                rq=HOME(ua)
                for base in (A,B):
                    r=rq.get(base+'/'); assert r.status==403 and 'CediCheck' not in r.text(),(name,base,r.status)
                    assert rq.get(base+'/verify').status==403,(name,'verify')
                    assert rq.post(base+'/api/check/xtream',headers={'x-zonenew-client':'1'},data={'url':S,'username':'bob','password':'pw'}).status==403,(name,'check')
                    assert rq.get(base+'/api/image?client=1&url='+PUB+'/logo.png').status==403,(name,'image')
            return '%d bots and tools, 4 addresses each, on both servers'%len(BOTS)
        check('AI bots and scraping tools are refused everywhere',refused)
        def robots():
            for ua in (BOTS['GPTBot'],BOTS['curl'],MAC):
                r=HOME(ua).get(A+'/robots.txt'); t=r.text(); assert r.status==200 and r.headers['content-type'].startswith('text/plain'),r.status
            for n in ('GPTBot','ClaudeBot','Claude-User','ChatGPT-User','PerplexityBot','Google-Extended','Applebot-Extended','CCBot','Bytespider','meta-externalagent'): assert f'User-agent: {n}\n' in t,n
            ai,search,rest=t.split('\n\n# ')[1:4]; assert ai.rstrip().endswith('Disallow: /') and 'Googlebot' in search and search.rstrip().endswith('Allow: /') and 'User-agent: *' in rest and rest.rstrip().endswith('Disallow: /'),t[-400:]
            assert t.count('Content-Signal: search=no, ai-input=no, ai-train=no')==2; return '%d names listed'%t.count('User-agent: ')
        check('robots.txt tells AI bots and everyone else to stay out, and anyone can read it',robots)
        def dock():
            # Safari's Add to Dock reads the manifest. A see-through or missing icon there gives a plain letter.
            for ua in (MAC,'',BOTS['curl']):
                rq=HOME(ua); r=rq.get(A+'/manifest.webmanifest',max_redirects=0); assert r.status==200 and r.headers['content-type'].startswith('application/manifest+json'),(ua,r.status)
                m=r.json(); assert m['name']=='CediCheck' and m['scope']=='/' and 'display' not in m,m
                for src,size in [(i['src'],int(i['sizes'].split('x')[0])) for i in m['icons']]+[('/apple-icon.png',180)]:
                    r=rq.get(A+src,max_redirects=0); b=r.body(); assert r.status==200 and r.headers['content-type']=='image/png',(ua,src,r.status)
                    assert b[:8]==b'\x89PNG\r\n\x1a\n' and int.from_bytes(b[16:20],'big')==int.from_bytes(b[20:24],'big')==size and b[25]==2,(src,'must be a square PNG with no transparency')
            t=HOME(MAC).get(A+'/').text(); assert re.search(r'<link rel="manifest"[^>]*crossorigin="use-credentials"',t,re.I) and 'rel="apple-touch-icon"' in t and 'rel="icon"' in t
        check('the Dock and Home Screen icons load for anyone, with no redirect',dock)
        def people():
            for name,ua in PEOPLE.items():
                r=HOME(ua).get(A+'/'); h=r.headers; assert r.status==200 and 'CediCheck' in r.text(),(name,r.status)
                assert 'noai' in h['x-robots-tag'] and 'noindex' in h['x-robots-tag'] and h['tdm-reservation']=='1',h
                assert re.search(r'<meta name="robots" content="noindex, nofollow[^"]*noai',r.text()),name
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); assert not pg.errs,pg.errs
        check('real browsers get in, and every page carries the do-not-list and no-AI signals',people)
    if only=='fixes':
        JS="window.turnstile={render(e,o){e.textContent='WIDGET';window.__t=t=>o.callback(t);return 'x'},remove(){}};"
        def tpage():
            # Build B with a stand-in for the Cloudflare widget: __t('good…') passes the check.
            pg=new(None); pg.route('https://challenges.cloudflare.com/**',lambda r:r.fulfill(content_type='text/javascript',body=JS)); pg.goto(B)
            pg.asked=[]; pg.on('request',lambda r:pg.asked.append(r.post_data_json['username']) if r.url.endswith('/api/check/xtream') else None)
            expect(pg.get_by_text('WIDGET')).to_be_visible(); pg.evaluate(f"__t('good{time.time()}')"); expect(pg.get_by_text('WIDGET')).to_have_count(0); return pg
        def interrupt(pg):
            bulk(pg,[(f'slow{i}','pw') for i in range(12)]); expect(pg.get_by_text('5 of 12',exact=True)).to_be_visible(); pg.context.clear_cookies()
            expect(pg.get_by_text('WIDGET')).to_be_visible(timeout=10000); expect(pg.get_by_role('button',name='Check all')).to_be_enabled(); pg.wait_for_timeout(300)
            return [t for t in pg.locator('.bulk tbody tr').all_inner_texts() if 'Working' in t]
        def f3():
            pg=tpage(); done=interrupt(pg); assert 5<=len(done)<12,len(done)
            pg.evaluate(f"__t('good{time.time()}x')"); expect(pg.get_by_text('Carrying on with the rest')).to_be_visible(); expect(pg.get_by_text('12 of 12',exact=True)).to_be_visible(timeout=20000)
            assert pg.locator('.bulk .giant').inner_text()=='12'; once=[u for u in set(pg.asked) if pg.asked.count(u)==1]
            assert len(once)>=len(done) and max(pg.asked.count(u) for u in set(pg.asked))==2,(len(done),sorted(pg.asked)); return '%d answered before the check ran out, none of them asked again; %d requests in all'%(len(done),len(pg.asked))
        check('3. a bulk run carries on after the human check is passed again',f3)
        def f3b():
            pg=tpage(); done=interrupt(pg); n=len(pg.asked); pg.locator('#lines').fill(S+'/get.php?username=other&password=pw')
            pg.evaluate(f"__t('good{time.time()}y')"); expect(pg.get_by_text('you can check logins now')).to_be_visible(); pg.wait_for_timeout(1500); assert len(pg.asked)==n,(n,len(pg.asked))
            pg=tpage(); interrupt(pg); pg.get_by_role('button',name='Check all').click(); expect(pg.get_by_text('Quick human check')).to_be_visible(); expect(pg.get_by_role('button',name='Check all')).to_be_enabled(); pg.evaluate(f"__t('good{time.time()}z')"); expect(pg.get_by_text('Carrying on with the rest')).to_be_visible(); expect(pg.get_by_text('12 of 12',exact=True)).to_be_visible(timeout=20000)
        check('3. it does not carry on if the list was changed; a new run stopped by the check carries on too',f3b)
        def f4():
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible()
            for i in range(3,29): pg.get_by_role('button',name=f'Cat {i}',exact=True).click(); expect(pg.get_by_text(f'2 in Cat {i}',exact=True)).to_be_visible()
            assert pg.get_by_text('Too many requests').count()==0,'limit message shown'
            n=[0]
            def limit(r):
                n[0]+=1
                r.fulfill(status=429,content_type='application/json',body='{"ok":false,"error":"Too many requests."}') if n[0]==1 else r.continue_()
            pg.route('**/api/playlist/xtream',limit); pg.get_by_role('button',name='Sport',exact=True).click(); expect(pg.get_by_text('Waiting to continue')).to_be_visible(); expect(pg.get_by_text('BBC One')).to_be_visible(timeout=10000); expect(pg.get_by_text('Waiting to continue')).to_have_count(0)
            return '26 categories in a row, then one request held at the limit and sent again'
        check('4. browsing channels quickly works, and waits at the limit',f4)
        def f5():
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); pg.get_by_role('button',name='Sport',exact=True).click(); expect(pg.get_by_text('BBC One')).to_be_visible()
            pg.get_by_label('Username').fill('someoneelse'); pg.get_by_label('Password').fill('other'); pg.get_by_label('Server URL').fill('http://other.example:9000'); pg.wait_for_timeout(300)
            h=pg.locator('a[title="Play in IINA"]').last.get_attribute('href'); assert h=='iina://weblink?url='+quote(S+'/live/bob/pw/2.ts',safe=''),h
            pg.locator('button[title="Copy stream link"]').last.click(); pg.wait_for_timeout(200); c=pg.evaluate('navigator.clipboard.readText()'); assert c==S+'/live/bob/pw/2.ts',c
            with pg.expect_request('**/api/playlist/xtream') as rq: pg.get_by_role('button',name='Cat 3',exact=True).click()
            b=rq.value.post_data_json; assert (b['url'],b['username'],b['password'])==(S,'bob','pw'),b; expect(pg.get_by_text('2 in Cat 3',exact=True)).to_be_visible()
            pg.reload(); pg.wait_for_load_state('networkidle'); assert vals(pg,'Username')==['someoneelse']
        check('5. Play, copy and the channel list stay with the login that was checked',f5)
        def f6():
            pg=new(); login(pg); expect(pg.get_by_text('days left')).to_be_visible(); pg.get_by_role('button',name='Sport',exact=True).click(); expect(pg.get_by_text('BBC One')).to_be_visible()
            K="localStorage.getItem('iptv_checker_v2_playlist_prefs')"; assert 'bob' in pg.evaluate(K); pg.get_by_role('button',name='Reset').click(); pg.wait_for_timeout(700)
            assert pg.evaluate(K) is None; left=pg.evaluate("JSON.stringify(localStorage)"); assert 'bob' not in left and 'localhost:4001' not in left,left
        check('6. Reset leaves no server address or username behind',f6)
        def f7():
            pg=new(); login(pg,'today'); expect(pg.get_by_text('Expires today')).to_be_visible(); assert pg.get_by_text('days left').count()==0 and pg.locator('.hero .giant').count()==0; expect(pg.locator('.hero')).to_contain_text('Until')
            login(pg,'tomorrow'); expect(pg.get_by_text('day left',exact=True)).to_be_visible(); assert pg.locator('.hero .giant').inner_text()=='1'
            login(pg,'html'); expect(pg.get_by_text('This login didn’t work')).to_be_visible(); t=pg.locator('.resultSide').inner_text(); assert 'web page (“502 Bad Gateway”)' in t and '<' not in t and 'Snippet' not in t,t
            bulk(pg,[('today','pw'),('soon','pw'),('html','pw')]); expect(pg.get_by_text('3 of 3',exact=True)).to_be_visible(); d=pg.locator('.cDays').all_inner_texts(); assert d[:2]==['Today','5 days'],d
            r=pg.locator('.bulk tbody tr').nth(2).inner_text(); assert 'web page' in r and '<' not in r,r; return t.replace('\n',' ')[-130:]
        check('7. "Expires today", and a plain reason when a server answers with a web page',f7)
    br.close()
