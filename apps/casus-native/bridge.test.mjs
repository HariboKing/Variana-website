import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, createHash } from 'node:crypto';
import vm from 'node:vm';
import {createPortalWorker,signPacket} from './worker-core.mjs';
const key='a'.repeat(64),ts=1798190000000,nonce='00000000-0000-4000-8000-000000000001';
const env={PORTAL_ENABLED:'true',CASUS_BRIDGE_SECRET:key,APPS_SCRIPT_URL:'https://script.google.com/macros/s/mock/exec'};
const html=await readFile(new URL('dist/portal.html',import.meta.url),'utf8');
const csp=await readFile(new URL('dist/csp.txt',import.meta.url),'utf8');
const bridge=await readFile(new URL('../casus-google/Bridge.gs',import.meta.url),'utf8');
const req=(data,origin='https://variana.nl')=>new Request('https://variana.nl/casus/api',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'},body:JSON.stringify(data)});
test('generated portal uses same-origin API and valid inline CSP hash',()=>{
  assert.match(html,/fetch\('\/casus\/api'/);
  assert.doesNotMatch(html,/google\.script\./);
  assert.doesNotMatch(html,/localStorage\.(getItem|setItem|removeItem)\('variana_/);
  assert.match(html,/rel="noreferrer">Verkoper inloggen/);
  const inline=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.ok(csp.includes('sha256-'+createHash('sha256').update(inline).digest('base64')));
  assert.match(csp,/frame-ancestors 'none'/);
});
test('Worker closed before activation; no-store native page after activation',async()=>{
  const worker=createPortalWorker({html,csp});
  const request=new Request('https://variana.nl/casus/');
  assert.equal((await worker.fetch(request,{...env,PORTAL_ENABLED:'false'})).status,503);
  const r=await worker.fetch(request,env);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(await r.text(),html);
});
test('customer only, exact origin, no admin or preview forwarding',async()=>{
  let calls=0;const worker=createPortalWorker({html,csp,fetcher:async()=>{calls++;throw Error('unexpected')}});
  for(const action of ['admin','orderOwnerLogin','orderSettings','settings','setup','login','orderAdminAction'])assert.equal((await worker.fetch(req({action}),env)).status,403);
  assert.equal((await worker.fetch(req({action:'boot'},'https://evil.test'),env)).status,403);
  assert.equal((await worker.fetch(req({action:'orderCatalog',preview:true}),env)).status,403);
  assert.equal(calls,0);
});
test('signed POST followed by one Google content GET, no secret in reply',async()=>{
  const calls=[];
  const worker=createPortalWorker({html,csp,now:()=>ts,nonce:()=>nonce,fetcher:async(url,init)=>{
    calls.push({url,init});
    if(calls.length===1)return new Response(null,{status:302,headers:{Location:'https://script.googleusercontent.com/macros/echo?mock=1'}});
    return Response.json({ok:true,data:{ready:true}});
  }});
  const r=await worker.fetch(req({action:'boot',token:'not-forwarded'}),env);
  assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,data:{ready:true}});
  assert.equal(calls.length,2);assert.equal(calls[0].init.method,'POST');assert.equal(calls[1].init.method,'GET');
  const p=JSON.parse(calls[0].init.body);assert.deepEqual(JSON.parse(p.payload),{action:'boot',preview:false});
  assert.equal(p.signature,createHmac('sha256',key).update('variana-casus-v1\n'+ts+'\n'+nonce+'\n'+p.payload).digest('hex'));
});
test('unexpected redirects and network errors fail without retry',async()=>{
  let calls=0;const worker=createPortalWorker({html,csp,fetcher:async()=>{calls++;return new Response(null,{status:302,headers:{Location:'https://evil.test/'}})}});
  assert.equal((await worker.fetch(req({action:'orderConfirm'}),env)).status,502);assert.equal(calls,1);
});
test('Apps Script bridge verifies signature, freshness, replay and customer scope',async()=>{
  const cache=new Map(),calls=[];
  const context=vm.createContext({
    props_:()=>({getProperty:()=>key}),Date:{now:()=>ts},
    Utilities:{Charset:{UTF_8:'UTF-8'},computeHmacSha256Signature:(s,k)=>Array.from(createHmac('sha256',k).update(s).digest())},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
    CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},
    lock_:fn=>fn(),rpc:data=>{calls.push(data);return {ok:true,data:{ready:true,canOwnerLogin:true,canSetup:true,ordersAvailable:true,private:'not returned'}}}
  });
  vm.runInContext(bridge,context);
  const invoke=p=>context.doPost({postData:{contents:JSON.stringify(p)}});
  const signed=await signPacket(JSON.stringify({action:'boot',token:'secret'}),key,ts,nonce);
  const good=invoke(signed);assert.equal(good.ok,true);assert.equal(good.data.canOwnerLogin,false);assert.equal(good.data.canSetup,false);assert.equal(good.data.private,undefined);assert.equal(calls[0].token,undefined);
  assert.equal(invoke(signed).ok,false);
  assert.equal(invoke({...signed,signature:'b'.repeat(64)}).ok,false);
  const stale=await signPacket(JSON.stringify({action:'boot'}),key,ts-121000,'00000000-0000-4000-8000-000000000002');
  assert.equal(invoke(stale).ok,false);
  const admin=await signPacket(JSON.stringify({action:'orderOwnerLogin'}),key,ts,'00000000-0000-4000-8000-000000000003');
  assert.equal(invoke(admin).ok,false);assert.equal(calls.length,1);
});
