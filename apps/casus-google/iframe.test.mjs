import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const read=p=>readFile(new URL(p,import.meta.url),'utf8');
const [wrapper,live,patch,code,bundle,original]=await Promise.all([
  read('casus-index.html'),read('../../casus/index.html'),read('iframe-doGet.txt'),read('Code.gs'),read('Portal.gs'),read('Page.html')]);
const inline=s=>s.match(/<script>([\s\S]*?)<\/script>/)[1];
const nonce='a'.repeat(32),order='ord_'+'b'.repeat(32),token='c'.repeat(64);
const hash='order='+order+'&token='+token;
test('identical entry pages and minimal deployable patch',()=>{
  assert.equal(wrapper,live);
  assert.ok(code.includes(patch.trim()));
  assert.ok(bundle.includes(patch.trim()));
  new vm.Script(patch);new vm.Script(inline(wrapper));
  assert.match(wrapper,/const EMBED_BY_DEFAULT=false;/);
});
test('existing direct route preserves only validated language and status fragment',()=>{
  for(const [fragment,expected] of [['#'+hash,'#'+hash],['#order=x&token=y','']]){
    let destination;
    vm.runInNewContext(inline(wrapper),{URL,URLSearchParams,location:{search:'?lang=en&other=private',hash:fragment,replace:v=>destination=v}});
    const url=new URL(destination);
    assert.equal(url.search,'?lang=en');assert.equal(url.hash,expected);
    assert.equal(url.hostname,'script.google.com');
  }
});
function server(){
  const result={mode:'DEFAULT',content:original,setContent(v){this.content=v;return this;},
    getContent(){return this.content;},setXFrameOptionsMode(v){this.mode=v;return this;},
    setTitle(){return this;},setFaviconUrl(){return this;},addMetaTag(){return this;}};
  const context=vm.createContext({HtmlService:{createHtmlOutputFromFile:()=>result,createHtmlOutput:v=>({...result,content:v}),XFrameOptionsMode:{ALLOWALL:'ALLOWALL'}},URLSearchParams});
  vm.runInContext(patch,context);
  return {context,result};
}
test('direct Google page keeps default framing and existing UI',()=>{
  const {context,result}=server();
  assert.equal(context.doGet({parameter:{}}),result);
  assert.equal(result.mode,'DEFAULT');assert.equal(result.content,original);
  context.doGet({parameter:{embed:'variana-v1',frame_nonce:'invalid'}});
  assert.equal(result.mode,'DEFAULT');
});
test('embedded response is hidden and original client is wrapped, never changes server RPC',()=>{
  const {context,result}=server();
  context.doGet({parameter:{embed:'variana-v1',frame_nonce:nonce,lang:'en'}});
  assert.equal(result.mode,'ALLOWALL');
  assert.match(result.content,/data-variana-iframe-pending/);assert.match(result.content,/<body inert>/);
  assert.doesNotMatch(result.content,/google\.script\.(url\.getLocation|history\.replace)/);
  assert.match(result.content,/google\.script\.run/);
  new vm.Script(inline(result.content));
  assert.equal(context.varianaIframeHtml_('<html><head></head><body></body></html>',nonce),null);
});
test('iframe gate rejects wrong origin/source/nonce before running application',()=>{
  let listener,started=0,unhidden=0,api;const sent=[];
  const host={postMessage:(data,origin)=>sent.push({data,origin})};
  const window={top:host,addEventListener:(_type,fn)=>listener=fn,removeEventListener:()=>{}};
  const document={documentElement:{removeAttribute:()=>unhidden++},body:{removeAttribute:()=>unhidden++}};
  const {context}=server();
  const gate=vm.runInNewContext('('+context.varianaIframeGate_.toString()+')',{window,document,URLSearchParams});
  gate(nonce,location=>{started++;api=location;});
  assert.equal(sent[0].data.type,'variana-iframe-hello');
  assert.equal(sent[0].origin,'https://variana.nl');
  const data={type:'variana-iframe-permit',nonce,state:{lang:'en',hash}};
  listener({origin:'https://evil.test',source:host,data});
  listener({origin:'https://variana.nl',source:{},data});
  listener({origin:'https://variana.nl',source:host,data:{...data,nonce:'wrong'}});
  assert.equal(started,0);assert.equal(unhidden,0);
  listener({origin:'https://variana.nl',source:host,data});
  assert.equal(started,1);assert.equal(unhidden,2);
  assert.equal(sent.at(-1).data.type,'variana-iframe-ready');
  api.getLocation(value=>{assert.equal(value.parameter.lang,'en');assert.equal(value.hash,hash);});
  api.replace({}, {}, 'order=invalid&token=invalid');
  assert.equal(sent.at(-1).data.state.hash,'');
});
test('wrapper keeps exact customer URL and checks iframe descendants before authorization',()=>{
  let listener,redirect;const messages=[],historyCalls=[];
  const elements=Object.fromEntries(['portal','portal-frame','frame-status','frame-message','frame-fallback','open-direct','open-direct-ready'].map(k=>[k,{hidden:true,removeAttribute(){},setAttribute(){}}]));
  const window={crypto:{getRandomValues:a=>a.fill(1)},addEventListener:(_type,fn)=>listener=fn};window.top=window;window.parent=window;
  const root={parent:window},child={parent:root,postMessage:(data,origin)=>messages.push({data,origin})};
  elements['portal-frame'].contentWindow=root;
  const document={getElementById:k=>elements[k],documentElement:{}};
  const location={href:'https://variana.nl/casus/?iframe=1&lang=en#'+hash,search:'?iframe=1&lang=en',hash:'#'+hash,replace:v=>redirect=v};
  vm.runInNewContext(inline(wrapper),{URL,URLSearchParams,Uint8Array,window,document,location,crypto:{getRandomValues:a=>a.fill(1)},history:{replaceState:(_a,_b,url)=>historyCalls.push(url)},setTimeout:()=>1,clearTimeout(){}});
  const source=new URL(elements['portal-frame'].src),n=source.searchParams.get('frame_nonce');
  assert.equal(source.searchParams.get('embed'),'variana-v1');assert.equal(source.hash,'');
  assert.ok(!source.href.includes(token));assert.equal(redirect,undefined);
  const hello={type:'variana-iframe-hello',nonce:n};
  listener({data:hello,origin:'https://evil.test',source:child});
  listener({data:hello,origin:'https://script.google.com',source:{parent:window}});
  assert.equal(messages.length,0);
  const origin='https://n-test-script.googleusercontent.com';
  listener({data:hello,origin,source:child});
  assert.equal(messages.length,1);assert.equal(messages[0].origin,origin);assert.equal(messages[0].data.state.hash,hash);
  listener({data:{type:'variana-iframe-ready',nonce:n},origin,source:child});
  assert.equal(elements['portal-frame'].hidden,false);
  listener({data:{type:'variana-iframe-state',nonce:n,state:{lang:'nl',hash}},origin,source:child});
  assert.equal(historyCalls[0],'/casus/?iframe=1#'+hash);
});
