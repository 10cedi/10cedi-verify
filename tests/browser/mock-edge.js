// Fake IPTV server and a fake "attacker" host, test only (port 4001)
const http=require('http'),zlib=require('zlib');let pagesAsked=0,elsewhere=0;const Y=864e5,fut=d=>String(Math.floor((Date.now()+d*Y)/1000));
http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{
 const u=new URL(q.url,'http://x');const p=new URLSearchParams(b);const g=k=>u.searchParams.get(k)||p.get(k)||'';
 const J=o=>{r.setHeader('content-type','application/json');r.end(JSON.stringify(o))};
 const P=u.pathname;
 const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
 if(P==='/logo.svg'){r.setHeader('content-type','image/svg+xml');return r.end('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>')}
 if(P==='/mislabelled'){r.setHeader('content-type','text/html');return r.end(PNG)}
 if(P==='/fake.png'){r.setHeader('content-type','image/png');return r.end('<html><script>document.title="STOLEN"</script></html>')}
 if(P==='/big'){r.setHeader('content-type','image/png');r.write(PNG);return r.end(Buffer.alloc(6*1024*1024))}
 if(P==='/redir-ok'){r.statusCode=302;r.setHeader('location','/logo.png');return r.end()}
 if(P==='/redir-name'){r.statusCode=302;r.setHeader('location','http://vm:4001/secret');return r.end()}
 if(P==='/loop'){r.statusCode=302;r.setHeader('location','/loop');return r.end()}
 if(P==='/evil.html'){r.setHeader('content-type','text/html');return r.end('<script>document.title="STOLEN:"+(localStorage.getItem("iptv_checker_v2")||"nothing")</script>hello')}
 if(P==='/evil.svg'){r.setHeader('content-type','image/svg+xml');return r.end('<svg xmlns="http://www.w3.org/2000/svg"><script>document.documentElement.setAttribute("data-x","SVG:"+(localStorage.getItem("iptv_checker_v2")||"nothing"))</script></svg>')}
 if(P==='/redir'){r.statusCode=302;r.setHeader('location','http://127.0.0.1:4001/secret');return r.end()}
 if(P==='/secret'){r.setHeader('content-type','text/plain');return r.end('TOPSECRET')}
 if(P==='/logo.png'){r.setHeader('content-type','image/png');return r.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64'))}
 if(P==='/flood/count')return r.end(String(pagesAsked));if(P==='/flood/elsewhere')return r.end(String(elsewhere));if(P==='/flood/hit'){elsewhere++;return r.end('hit')}
 // Two portals that claim a million channels, one to a page. /flood runs out after four pages. /hop sends every later page to another host.
 if(P==='/flood/portal.php'||P==='/hop/portal.php'){const a=g('action'),pg=Number(g('p'));
  if(a==='handshake')return J({js:{token:'T'}});if(a==='get_genres')return J({js:[{id:'1',title:'All'}]});
  if(a==='get_ordered_list'){if(P[1]==='f')pagesAsked++;if(P[1]==='h'&&pg>0){r.statusCode=302;r.setHeader('location','http://alt.test:4001/flood/hit');return r.end()}
   return J({js:{total_items:1000000,max_page_items:1,data:pg<4?[{id:pg+1,name:'Chan '+(pg+1)}]:[]}})}
  return J({js:{}})}
 if(P==='/player_api.php'){const a=g('action'),n=g('username');
  // Hostile answers: one that never ends, one sent a byte a second, and a small packed one that unpacks to 64 MB.
  if(n==='endless'){r.setHeader('content-type','application/json');const c=Buffer.alloc(1<<20,32);const pump=()=>{while(!r.destroyed&&r.write(c));if(!r.destroyed)r.once('drain',pump)};return pump()}
  if(n==='drip'){r.setHeader('content-type','application/json');r.write('{"user_info":');const t=setInterval(()=>r.write(' '),1000);return q.on('close',()=>clearInterval(t))}
  if(n==='bomb'){r.setHeader('content-type','application/json');r.setHeader('content-encoding','gzip');return r.end(zlib.gzipSync(Buffer.alloc(64<<20,32)))}
  if(n==='gz'){r.setHeader('content-type','application/json');r.setHeader('content-encoding','gzip');return r.end(zlib.gzipSync(JSON.stringify({user_info:{auth:1,status:'Active',exp_date:fut(45),max_connections:'2',active_cons:'1'},server_info:{url:'real.example',port:'8080',timezone:'Europe/London'}})))}
  if(n==='html'){r.setHeader('content-type','text/html');return r.end('<html><head><title>502 Bad Gateway</title></head><body><center><h1>502 Bad Gateway</h1></center><hr><center>nginx</center></body></html>')}
  if(n==='hang')return;
  if(g('password')!=='pw'&&g('password')!=='p@ss+w rd')return J({user_info:{auth:0}});
  if(a==='get_live_categories')return J(Array.from({length:30},(_,i)=>({category_id:String(i+1),category_name:i==0?'News':i==1?'Sport':g('username')==='tags'&&i>1&&i<9?['UK | 24/7 Movies','24-7 Shows','²⁴/⁷ Kids','News','UK | Sport 2024','Channel 247','24x7 Music'][i-2]:'Cat '+(i+1)})));
  if(a==='get_live_streams'){const c=g('category_id');return J(c==='1'?Array.from({length:20000},(_,i)=>({stream_id:i+1,name:'Chan '+(i+1),category_id:c})):[{stream_id:1,name:'<img src=x onerror="document.title=\'XSS\'">',stream_icon:'http://pub.test:4001/logo.png',category_id:c},{stream_id:2,name:'BBC One',stream_icon:'http://pub.test:4001/logo.svg',category_id:c}])}
  const exp=n==='today'?fut(0.01):n==='tomorrow'?fut(1):n==='forever'?null:n==='old'?fut(-5):n==='soon'?fut(5):fut(45);
  const send=()=>J({user_info:{auth:1,status:n==='old'?'Expired':'Active',exp_date:exp,max_connections:'2',active_cons:n==='full'?'2':'1'},server_info:{url:'real.example',port:'8080',timezone:n==='formula'?'"=HYPERLINK(""http://x"",""y"")"':'Europe/London'}});
  return n.startsWith('slow')?setTimeout(send,3000):send();}
 if(P.endsWith('/portal.php')){const a=g('action'),mac=decodeURIComponent(q.headers.cookie||'');const bad=mac.includes('00:00:00:00:00:00');
  if(a==='handshake')return J({js:{token:'T'}});if(a==='get_profile')return J({js:{}});
  if(a==='get_main_info')return J({js:bad?{}:{phone:mac.includes(':11')?'2027-01-10 00:00:00':'2027-06-01 00:00:00'}});
  if(a==='get_all_channels')return J({js:{data:bad?[]:[{id:1},{id:2}]}});
  if(a==='get_genres')return J({js:bad?[]:[{id:'5',title:'Movies'},{id:'6',title:'24/7 Films'}]});
  if(a==='get_ordered_list')return J({js:{total_items:2,max_page_items:14,data:g('p')<=1?[{id:1,name:'Film A'},{id:2,name:'Film B'}]:[]}});}
 r.statusCode=404;r.end('no')})}).listen(4001);
