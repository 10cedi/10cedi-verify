"""Base64 codes: decoding several at once on the Base64 tab, and the bookmarklet that grabs them from a Reddit page.
Groups: decoding, grabbing. Needs only the site itself; the Reddit page is made up.

Run with tests/browser/run.sh, which builds the site and starts the servers these tests expect.
"""
import os,sys,re,time,base64,urllib.parse
from playwright.sync_api import sync_playwright, expect
A='http://localhost:3201'  # human check off
HERE=os.path.dirname(os.path.abspath(__file__)); SOURCE=open(os.path.join(HERE,'..','..','public','reddit-bookmarklet.js'),encoding='utf-8').read()
only=sys.argv[1]
expect.set_options(timeout=7000)
# A real browser's name. The site refuses headless browsers and scripts by name (lib/bots.ts).
MAC='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
def check(n,f):
    try: r=f(); print('PASS',n,'::',r if r is not None else '')
    except Exception as e: print('FAIL',n,'::',str(e)[:900].replace('\n',' | '))
def b(s): return base64.b64encode(s.encode()).decode()
def bu(s): return base64.urlsafe_b64encode(s.encode()).decode().rstrip('=')  # the form with - and _ and no padding
U1,U2,U3='https://one.test/aaa','https://two.test/bbb','https://three.test/ccc'
with sync_playwright() as p:
    br=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-proxy-server'])
    k=[0]
    def context(may=('clipboard-read','clipboard-write')):
        k[0]+=1
        c=br.new_context(viewport={'width':1280,'height':900},extra_http_headers={'x-forwarded-for':f'10.8.{ord(only[0])}.{k[0]}'},user_agent=MAC,permissions=list(may))
        c.route('**/_vercel/**',lambda r:r.abort()); return c

    if only=='decoding':
        def new(**kw):
            c=context(**kw); c.asked=[]
            # Every other website is made up, and what it is told about where the visitor came from is kept.
            c.route(re.compile(r'^https://'),lambda r:(c.asked.append((r.request.url,r.request.headers.get('referer'))),r.fulfill(content_type='text/html',body='<title>there</title>')))
            pg=c.new_page(); pg.errs=[]; pg.on('pageerror',lambda e:pg.errs.append('pageerror '+str(e)[:200]))
            pg.goto(A); pg.wait_for_load_state('networkidle'); pg.get_by_role('button',name='Base64').click(); return pg
        box=lambda pg:pg.locator('#base64-input'); rows=lambda pg:[t.split('\n')[0] for t in pg.locator('.urlRow').all_inner_texts()]
        head=lambda pg:pg.locator('.resultSide .eyebrow').inner_text().lower()
        def dec(pg,text):
            box(pg).fill(text); pg.locator('button.primary',has_text='Decode').click()
        def c1():
            pg=new(); box(pg).fill(b(U1)+'\n'+bu(U2)+'\n'+b(U3)); expect(pg.get_by_text('3 codes found, ready to decode')).to_be_visible()
            pg.locator('button.primary',has_text='Decode').click(); expect(pg.locator('.urlRow')).to_have_count(3)
            assert rows(pg)==[U1,U2,U3] and head(pg)=='decoded 3 codes',(rows(pg),head(pg)); assert pg.locator('.urlRow').get_by_role('button',name='Open').count()==3
            pg.get_by_role('button',name='Copy all links').click(); pg.wait_for_timeout(200); assert pg.evaluate('navigator.clipboard.readText()')=='\n'.join([U1,U2,U3]); return pg.errs or ''
        check('several codes, one per line, get a row each with its own Open',c1)
        def c2():
            pg=new(); dec(pg,b(U1)+'\n'+b(U2)+'\n'+b(U3))
            with pg.expect_popup() as w: pg.locator('.urlRow').nth(1).get_by_role('button',name='Open').click()
            w=w.value; w.wait_for_load_state(); assert w.url==U2 and w.evaluate('window.opener') is None,(w.url,'the new window can reach CediCheck')
            marks=pg.locator('.urlRow').evaluate_all('rs=>rs.map(r=>r.hasAttribute("data-opened"))'); assert marks==[False,True,False],marks
            expect(pg.locator('.urlRow').nth(1).get_by_text('Opened')).to_be_visible()
            # The mark stays with the link when the same codes are pasted again.
            pg.get_by_role('button',name='Clear').click(); dec(pg,b(U2)+'\n'+b(U3)); expect(pg.locator('.urlRow[data-opened]')).to_have_count(1); assert rows(pg)[0]==U2
        check('Open on a row opens that row\'s link and marks it as opened',c2)
        def c3():
            pg=new(); dec(pg,b(U1)+'\n'+b(U2)); c=pg.context
            with pg.expect_popup() as w: pg.locator('.urlRow').first.get_by_role('button',name='Open').click()
            w.value.wait_for_load_state(); assert c.asked[-1]==(U1,None),c.asked[-1]
            # Only the moment of opening is quiet: the page's usual rule is back afterwards, and nothing is left in the page.
            with pg.expect_popup() as w: pg.evaluate('()=>{window.open("https://after.test/x","_blank")}')
            w.value.wait_for_load_state(); assert c.asked[-1]==('https://after.test/x',A+'/'),c.asked[-1]
            assert pg.locator('meta[name=referrer]').count()==0
            # A single code opens the same quiet way.
            pg.get_by_role('button',name='Clear').click(); dec(pg,b(U3))
            with pg.expect_popup() as w: pg.get_by_role('button',name='Open',exact=True).click()
            w.value.wait_for_load_state(); assert c.asked[-1]==(U3,None),c.asked[-1]
        check('an opened link is not told that the visitor came from CediCheck',c3)
        def c4():
            pg=new(); dec(pg,'New links today\n\n'+b(U1)+'\nDownload here\n'+b(U2)+'\nhello there\n???')
            assert rows(pg)==[U1,U2],rows(pg); expect(pg.get_by_text('4 lines were not codes and were left out.')).to_be_visible()
            pg.get_by_role('button',name='Clear').click(); dec(pg,'Todays link\n'+b(U1)); expect(pg.locator('.output')).to_have_text(U1); assert rows(pg)==[U1] and head(pg)=='decoded'
            expect(pg.get_by_text('1 line was not a code and was left out.')).to_be_visible()
            # Nothing but ordinary words: no rows, and Decode stays off.
            pg.get_by_role('button',name='Clear').click(); box(pg).fill('hello there\nnot a code!!'); pg.wait_for_timeout(700); expect(pg.locator('button.primary',has_text='Decode')).to_be_disabled(); assert pg.locator('.urlRow').count()==0
        check('lines of ordinary words are left out and counted, never shown as garbled rows',c4)
        def c5():
            long='https://one.test/'+'q'*90; code=b(long)
            for at in (len(code)//2,40,41,76):  # 40 and 76 fall on a boundary where each half reads alone
                pg=new(); dec(pg,code[:at]+'\n'+code[at:]); expect(pg.locator('.output')).to_have_text(long); assert rows(pg)==[long],(at,rows(pg)); pg.context.close()
            # Codes that stand alone are never glued together, padded or not.
            pg=new(); dec(pg,bu('https://one.test/abc')+'\n'+bu('https://two.test/abcdef')+'\n'+bu(U3)); assert len(rows(pg))==3,rows(pg)
        check('a code broken over two lines is put back together',c5)
        def c6():
            pg=new(); dec(pg,b(U1)+' '+bu(U2)+'\tCode:'+b(U3)); assert rows(pg)==[U1,U2,U3],rows(pg)
            pg.get_by_role('button',name='Clear').click(); dec(pg,b(U1)+'\n'+bu(U1)+'\n'+b(U2)+'\n'+b(U1)); assert rows(pg)==[U1,U2],rows(pg); expect(pg.get_by_text('2 repeated codes were left out.')).to_be_visible()
            pg.get_by_role('button',name='Clear').click(); dec(pg,b(U1+'\n'+U2)+'\n'+b(U3)); assert rows(pg)==[U1,U2,U3] and head(pg)=='decoded 2 codes',(rows(pg),head(pg))
            pg.get_by_role('button',name='Clear').click(); dec(pg,b('just some words')+'\n'+b(U1)); assert rows(pg)==['just some words',U1],rows(pg); assert pg.locator('.urlRow').first.get_by_role('button',name='Open').count()==0
        check('codes on one line, repeated codes, two links in one code, and a code with no link',c6)
        def c7():
            pg=new(); pg.evaluate('t=>navigator.clipboard.writeText(t)',b(U1)+'\r\n'+b(U2)+'\r\n'); pg.get_by_role('button',name='Paste').click(); expect(pg.locator('.urlRow')).to_have_count(2); assert rows(pg)==[U1,U2]
            pg.get_by_role('button',name='Clear').click(); expect(pg.locator('.urlRow')).to_have_count(0)
            pg.locator('#base64-input').fill(b(U1)+'\n'+b(U2)); pg.wait_for_timeout(600); pg.locator('#base64-input').press('Control+Enter'); expect(pg.locator('.urlRow')).to_have_count(2)
            pg.get_by_role('group',name='Decode or encode').get_by_role('button',name='Encode').click(); expect(pg.locator('.urlRow')).to_have_count(0)
        check('the Paste button and the keyboard decode several codes; Clear and Encode take the rows away',c7)
        def c8():
            pg=new(); dec(pg,b(U1)); expect(pg.locator('.output')).to_have_text(U1); assert rows(pg)==[U1] and head(pg)=='decoded' and pg.locator('.leftOut').count()==0
            pg.get_by_role('button',name='Clear').click(); pg.locator('#base64-input').fill('Sometext'+b(U2)); pg.wait_for_timeout(600); pg.locator('button.primary',has_text='Decode').click(); expect(pg.locator('.output')).to_contain_text(U2)
        check('a single code still decodes as before',c8)
        def c9():
            copy=lambda pg,t:pg.evaluate('t=>navigator.clipboard.writeText(t)',t)
            pg=new(); copy(pg,b(U1)+'\n'+b(U2)); box(pg).click(); pg.keyboard.press('Control+V'); expect(pg.locator('.urlRow')).to_have_count(2); assert rows(pg)==[U1,U2] and box(pg).input_value()==b(U1)+'\n'+b(U2)
            # Over everything in the box it replaces and decodes again. A single code does too.
            copy(pg,b(U3)); box(pg).press('Control+A'); pg.keyboard.press('Control+V'); expect(pg.locator('.output')).to_have_text(U3); assert rows(pg)==[U3] and box(pg).input_value()==b(U3)
            # Into the middle of what is there it is an ordinary edit, and nothing is decoded until Decode is pressed.
            pg.get_by_role('button',name='Clear').click(); box(pg).fill('abc'); copy(pg,b(U1)); box(pg).press('End'); pg.keyboard.press('Control+V'); pg.wait_for_timeout(400); assert box(pg).input_value()=='abc'+b(U1) and pg.locator('.urlRow').count()==0,box(pg).input_value()
            # Words that are not a code are pasted as they are, with no error.
            pg.get_by_role('button',name='Clear').click(); copy(pg,'hello there'); box(pg).click(); pg.keyboard.press('Control+V'); pg.wait_for_timeout(400); assert box(pg).input_value()=='hello there' and pg.locator('.fieldError').count()==0 and pg.locator('.urlRow').count()==0
            return pg.errs or ''
        check('pasting into the box with the keyboard decodes straight away, like the Paste button',c9)
        def c10():
            # A browser that will not let the page read the clipboard: the button says what to do and puts the cursor in the box.
            pg=new(may=('clipboard-write',)); pg.evaluate('t=>navigator.clipboard.writeText(t)',b(U1)+'\n'+b(U2)); pg.get_by_role('button',name='Paste').click()
            expect(pg.locator('.fieldError')).to_contain_text('did not let the page read the clipboard'); expect(pg.locator('.fieldError')).to_contain_text('Press ⌘V to paste here instead.'); expect(box(pg)).to_be_focused()
            pg.keyboard.press('Control+V'); expect(pg.locator('.urlRow')).to_have_count(2); assert pg.locator('.fieldError').count()==0
        check('when the browser refuses the Paste button, it says to paste with the keyboard, and that works',c10)

    if only=='grabbing':
        # A made-up Reddit page. Its content policy is as strict as a big site's: no scripts or styles written into the page.
        def reddit(body,policy="script-src 'self'; style-src 'self'"):
            c=context(); pg=c.new_page(); pg.said=[]; pg.answer=True
            pg.route('https://www.reddit.test/**',lambda r:r.fulfill(content_type='text/html',headers={'Content-Security-Policy':policy},body='<!doctype html><title>r/made_up</title><body>'+body))
            pg.goto('https://www.reddit.test/r/made_up/'); pg.on('dialog',lambda d:(pg.said.append(d.message.split('\n')[0]),d.accept()))
            pg.evaluate("navigator.clipboard.writeText('BEFORE')"); return pg
        post=lambda codes:''.join(f'<p>Line {i}: {c}</p>' for i,c in enumerate(codes))
        many=lambda n:[b(f'https://one.test/{i:03d}') for i in range(n)]
        clip=lambda pg:pg.evaluate('(navigator.__read||(()=>navigator.clipboard.readText()))()'); panel=lambda pg:pg.locator('#cedicheck-grab')
        # Runs the code the way a browser runs a bookmark: as a javascript: address, which a page's content policy does not stop.
        def press(pg,href='javascript:'+urllib.parse.quote(SOURCE,safe='')):
            try: pg.goto(href,timeout=2000)
            except Exception: pass  # such an address goes nowhere
            pg.wait_for_timeout(300)
        # Makes the browser refuse to copy: always, or until a button in the page is pressed.
        REFUSE="(mode)=>{const c=navigator.clipboard,w=c.writeText.bind(c);navigator.__read=c.readText.bind(c);let ok=false;document.addEventListener('click',()=>{ok=mode==='until a click'},true);c.writeText=t=>ok?w(t):Promise.reject(new Error('NotAllowedError'));document.execCommand=()=>false}"
        def g1():
            pg=reddit(post(many(3))); press(pg); assert clip(pg)=='\n'.join(many(3)),clip(pg); assert pg.said==['Copied 3 codes to the clipboard.'] and panel(pg).count()==0,pg.said
            pg=reddit(post(many(1))); press(pg); assert pg.said==['Copied 1 code to the clipboard.'],pg.said
            pg=reddit(post(many(25))); press(pg); assert len(clip(pg).split('\n'))==25 and panel(pg).count()==0
        check('a page with up to 25 codes copies them all, one per line, without asking',g1)
        def g2():
            pg=reddit(post(many(40))); press(pg); expect(panel(pg)).to_contain_text('Found 40 codes on this page.'); assert clip(pg)=='BEFORE' and pg.said==[]
            assert [t.strip() for t in panel(pg).locator('button').all_inner_texts()]==['Copy the first 25','Copy all 40','Cancel']
            pg.wait_for_timeout(6000)  # longer than a browser keeps the bookmark's click in mind
            panel(pg).get_by_role('button',name='Copy the first 25').click(); pg.wait_for_timeout(300); assert clip(pg)=='\n'.join(many(40)[:25]) and pg.said==['Copied 25 codes to the clipboard.'] and panel(pg).count()==0,(pg.said,)
            pg=reddit(post(many(40))); press(pg); panel(pg).get_by_role('button',name='Copy all 40').click(); pg.wait_for_timeout(300); assert clip(pg)=='\n'.join(many(40)) and pg.said==['Copied 40 codes to the clipboard.']
            pg=reddit(post(many(26))); press(pg); panel(pg).get_by_role('button',name='Cancel').click(); pg.wait_for_timeout(300); assert clip(pg)=='BEFORE' and pg.said==[] and panel(pg).count()==0
            # Pressing the bookmark twice leaves one box, not two.
            pg=reddit(post(many(26))); press(pg); press(pg); assert panel(pg).count()==1
        check('more than 25 codes: it asks first, and can copy 25, copy all, or cancel',g2)
        def g3():
            pg=reddit('<p>nothing to see</p>'); press(pg); assert pg.said==['No Base64 codes found on this page.'] and clip(pg)=='BEFORE',pg.said
            pg=reddit(post([b('just some words that are not a link')])); press(pg); assert pg.said==['No Base64 codes found on this page.'],pg.said
        check('a page with no codes says so and leaves the clipboard alone',g3)
        def g4():
            one=b('https://one.test/aaa'); pg=reddit(f'<p>{one}</p><p>{one.rstrip("=")}</p><a href="#">{one}</a><pre><code>{bu(U2)}</code></pre>'); press(pg); assert clip(pg)==one+'\n'+bu(U2),clip(pg)
            # A word stuck on after the padding is not taken with the code, and hidden text is not read.
            glue=b('https://one.test/glue1'); assert glue.endswith('=')
            pg=reddit(f'<p>{glue}Enjoy and {b(U3)}.</p><span style="display:none">{b("https://one.test/hidden")}</span>',policy="script-src 'self'"); press(pg); assert clip(pg)==glue+'\n'+b(U3),clip(pg)
        check('the same code twice is copied once; a word stuck to a code is left behind',g4)
        def g5():
            pg=reddit(post(many(3))); pg.evaluate(REFUSE,'until a click'); press(pg)
            assert pg.said==[] and clip(pg)=='BEFORE',('said Copied when nothing was copied',pg.said)
            expect(panel(pg)).to_contain_text('did not let the bookmark copy by itself'); panel(pg).get_by_role('button',name='Copy 3 codes').click(); pg.wait_for_timeout(300)
            assert clip(pg)=='\n'.join(many(3)) and pg.said==['Copied 3 codes to the clipboard.'] and panel(pg).count()==0,pg.said
            # Refused even on a click: the codes are shown selected, and it still never says Copied.
            pg=reddit(post(many(3))); pg.evaluate(REFUSE,'always'); press(pg); panel(pg).get_by_role('button',name='Copy 3 codes').click(); pg.wait_for_timeout(300)
            expect(panel(pg)).to_contain_text('Still blocked'); assert panel(pg).locator('textarea').input_value()=='\n'.join(many(3)) and pg.said==[] and clip(pg)=='BEFORE'
            assert pg.evaluate('(()=>{const t=document.querySelector("#cedicheck-grab textarea");return document.activeElement===t&&t.selectionEnd-t.selectionStart===t.value.length})()')
            panel(pg).get_by_role('button',name='Close').click(); assert panel(pg).count()==0
        check('"Copied" is only said when the codes reached the clipboard; a Copy button appears when the browser refuses',g5)
        def g6():
            # The install page makes its button from the same file, so the bookmark does what the source does.
            c=context(); pg=c.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)[:200])); pg.goto(A+'/reddit-bookmarklet.html'); grab=pg.locator('#grab'); expect(grab).to_have_text('Grab Reddit codes')
            href=grab.get_attribute('href'); assert href.startswith('javascript:') and '%0A' in href and '\n' not in href and len(href)<12000,len(href)
            code=urllib.parse.unquote(href[len('javascript:'):]); assert 'CAP = 25' in code and not re.search(r'^\s*//',code,re.M) and '/*' not in code,code[:200]
            # The button's own address, run on the strict page: under 25 and over 25.
            pg=reddit(post(many(3))); press(pg,href); assert clip(pg)=='\n'.join(many(3)) and pg.said==['Copied 3 codes to the clipboard.'],pg.said
            pg=reddit(post(many(30))); press(pg,href); box=panel(pg).bounding_box(); assert box and box['width']>=250 and box['y']<60,box
            assert panel(pg).evaluate('e=>getComputedStyle(e).position')=='fixed'; panel(pg).get_by_role('button',name='Copy the first 25').click(); pg.wait_for_timeout(300); assert len(clip(pg).split('\n'))==25
            assert not errs,errs; return f'the bookmark is {len(href)} characters long'
        check('the button on the install page carries the same code as the source file',g6)
    br.close()
