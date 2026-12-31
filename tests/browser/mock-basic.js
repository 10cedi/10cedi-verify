// Fake IPTV server (4001, and again on 4002 so a test can use two portals)
const http=require('http'),fs=require('fs');const Y=864e5,fut=d=>String(Math.floor((Date.now()+d*Y)/1000));
const seen=new Set(); // logins named "flaky…" that have already been refused once
const H=(q,r)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{const u=new URL(q.url,'http://x');const p=new URLSearchParams(b);const g=k=>u.searchParams.get(k)||p.get(k)||'';
const J=o=>{r.setHeader('content-type','application/json');r.end(JSON.stringify(o))};
if(u.pathname==='/player_api.php'){const a=g('action'),n=g('username');
 // Two logins that send the check elsewhere: one to a private address, one to the fake server's second port.
 if(n==='inward'||n==='onward'){r.statusCode=302;r.setHeader('location',(n==='inward'?'http://127.0.0.1:4001':'http://localhost:4002')+'/player_api.php?username=bob&password=pw');return r.end()}
 if(g('password')!=='pw')return J({user_info:{auth:0}});
 if(n.startsWith('flaky')&&!seen.has(n)){seen.add(n);return J({user_info:{auth:0}})}
 if(a==='get_live_categories')return J([{category_id:'1',category_name:'News'},{category_id:'2',category_name:'Sport'}]);
 if(a==='get_live_streams')return J(Array.from({length:g('category_id')==='1'?3000:3},(_,i)=>({stream_id:i+1,name:'Chan '+(i+1),category_id:g('category_id')})));
 const send=()=>J({user_info:{auth:1,status:n==='old'?'Expired':'Active',exp_date:n==='forever'?null:n==='old'?fut(-5):fut(Number(/^day(\d+)/.exec(n)?.[1]??45)),max_connections:'2',active_cons:'1'},server_info:{url:'real.example',port:'8080',timezone:'Europe/London'}});
 return n.includes('slow')?setTimeout(send,4000):send();}
if(u.pathname==='/portal.php'){const a=g('action'),mac=decodeURIComponent(q.headers.cookie||'');const bad=mac.includes('00:00:00:00:00:00');
 if(a==='handshake')return J({js:{token:'T'}});if(a==='get_profile')return J({js:{}});
 if(a==='get_main_info')return J({js:bad?{}:{phone:'2027-06-01 00:00:00'}});
 if(a==='get_all_channels')return J({js:{data:bad?[]:[{id:1},{id:2}]}});
 if(a==='get_genres')return J({js:bad?[]:[{id:'5',title:'Movies'}]});
 if(a==='get_ordered_list')return J({js:{total_items:2,max_page_items:14,data:g('p')<=1?[{id:1,name:'Film A'},{id:2,name:'Film B'}]:[]}});}
r.statusCode=404;r.end('no')})};http.createServer(H).listen(4001);http.createServer(H).listen(4002);
