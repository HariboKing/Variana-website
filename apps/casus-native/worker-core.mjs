// Customer-only Worker. No requests are retried; the existing backend owns order idempotency.
export const CUSTOMER_ACTIONS=new Set(['boot','claim','submit','status','orderCatalog','orderDraft','orderConfirm','orderStatus','orderContract','orderWithdraw']);
const encoder=new TextEncoder();
const jsonType='application/json; charset=utf-8';
const failure={ok:false,error:'De verbinding is onderbroken. Verstuur dezelfde casus niet opnieuw; laat Variana de aanvraag controleren.'};
const MAX_BODY=900000;
function response(value,status=200,extra={}){
  return new Response(JSON.stringify(value),{status,headers:{
    'Content-Type':jsonType,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",...extra}});
}
async function boundedBody(request){
  const reader=request.body?.getReader();if(!reader)throw new Error('missing body');
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
    if(size>MAX_BODY){await reader.cancel();throw new Error('large body');}chunks.push(value);}}
  finally{reader.releaseLock();}
  const all=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.byteLength;}
  return new TextDecoder('utf-8',{fatal:true}).decode(all);
}
export async function signPacket(payload,key,ts,nonce){
  const cryptoKey=await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=await crypto.subtle.sign('HMAC',cryptoKey,encoder.encode('variana-casus-v1\n'+ts+'\n'+nonce+'\n'+payload));
  return {version:1,ts,nonce,payload,signature:Array.from(new Uint8Array(sig),b=>b.toString(16).padStart(2,'0')).join('')};
}
function validConfig(env){
  return env.PORTAL_ENABLED==='true'&&/^[a-f0-9]{64}$/.test(env.CASUS_BRIDGE_SECRET||'')&&
    /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(env.APPS_SCRIPT_URL||'');
}
export function createPortalWorker({html,csp,fetcher=globalThis.fetch,now=()=>Date.now(),nonce=()=>crypto.randomUUID()}){
  return {async fetch(request,env){
    const url=new URL(request.url);
    if(url.origin!=='https://variana.nl')return response({ok:false},404);
    if(url.pathname==='/casus'&&(request.method==='GET'||request.method==='HEAD')){
      return Response.redirect('https://variana.nl/casus/'+url.search,308);
    }
    if(!validConfig(env))return response({ok:false,error:'De nieuwe casusomgeving is nog niet geactiveerd.'},503);
    if(url.pathname==='/casus/'&&(request.method==='GET'||request.method==='HEAD')){
      return new Response(request.method==='HEAD'?null:html,{headers:{
        'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp,
        'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow',
        'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
        'Cross-Origin-Opener-Policy':'same-origin'
      }});
    }
    if(url.pathname!=='/casus/api'||url.search)return response({ok:false},404);
    if(request.method!=='POST')return response({ok:false},405,{Allow:'POST'});
    if(request.headers.get('Origin')!=='https://variana.nl'||
      (request.headers.has('Sec-Fetch-Site')&&request.headers.get('Sec-Fetch-Site')!=='same-origin')||
      !/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))return response({ok:false},403);
    let data;
    try{data=JSON.parse(await boundedBody(request));}
    catch(_){return response({ok:false,error:'Controleer de aanvraag.'},400);}
    if(!data||Array.isArray(data)||typeof data!=='object'||!CUSTOMER_ACTIONS.has(data.action)||data.preview===true)
      return response({ok:false},403);
    delete data.token;data.preview=false;
    const payload=JSON.stringify(data);
    if(payload.length>220000)return response({ok:false,error:'Deze aanvraag is te groot.'},413);
    try{
      const packet=await signPacket(payload,env.CASUS_BRIDGE_SECRET,now(),nonce());
      let upstream=await fetcher(env.APPS_SCRIPT_URL,{
        method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},body:JSON.stringify(packet)
      });
      // ContentService returns a one-time redirect. Never repeat the original POST.
      if(upstream.status===302||upstream.status===303){
        const location=upstream.headers.get('Location');
        if(!location)throw new Error('missing redirect');
        const target=new URL(location);
        if(target.protocol!=='https:'||target.hostname!=='script.googleusercontent.com'||target.port||target.username||target.password)
          throw new Error('unexpected redirect');
        upstream=await fetcher(target.href,{method:'GET',redirect:'manual'});
      }
      if(!upstream.ok||!/^application\/json(?:;|$)/i.test(upstream.headers.get('Content-Type')||''))throw new Error('bad response');
      const value=await upstream.json();
      if(!value||typeof value.ok!=='boolean')throw new Error('bad response');
      return response(value);
    }catch(_){return response(failure,502);}
  }};
}
