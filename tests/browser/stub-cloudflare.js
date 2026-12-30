// Stands in for Cloudflare's siteverify in the test server only
const f=globalThis.fetch;let used=new Set();
const w=async(u,o)=>{if(String(u?.url||u).startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')){const t=new URLSearchParams(o.body).get('response');const ok=t.startsWith('good')&&!used.has(t);used.add(t);return new Response(JSON.stringify({success:ok,hostname:'localhost'}))}return f(u,o)};
Object.defineProperty(globalThis,'fetch',{get:()=>w,set:()=>{},configurable:true});
// Test only: pub.test stands in for a public website. DNS says it is at 8.8.8.8, and connections to 8.8.8.8 land on the local fake server.
const dns=require('dns'),net=require('net');const ol=dns.promises.lookup;
dns.promises.lookup=async(h,o)=>h==='pub.test'?[{address:'8.8.8.8',family:4}]:h==='mix.test'?[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]:h==='alt.test'?[{address:'127.0.0.1',family:4}]:ol(h,o);
const oc=net.Socket.prototype.connect;net.Socket.prototype.connect=function(...a){if(a[0]&&typeof a[0]==='object'){const o=Array.isArray(a[0])?a[0][0]:a[0];if(o&&o.host==='8.8.8.8')o.host='127.0.0.1'}return oc.apply(this,a)};
