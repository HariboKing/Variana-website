import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {randomBytes,randomUUID,createHmac} from 'node:crypto';
const code=await readFile(new URL('./Core.gs',import.meta.url),'utf8');
const host=await readFile(new URL('./Code.gs',import.meta.url),'utf8');
const context=vm.createContext({console,Date,JSON});new vm.Script(code).runInContext(context);
const Core=vm.runInContext('PortalCore_',context),clone=x=>JSON.parse(JSON.stringify(x));
const cryptoAdapter={hash:(k,v)=>createHmac('sha256','test-only-secret').update(k+':'+v).digest('hex'),bytes:(k,v)=>Array.from(createHmac('sha256','test-only-secret').update(k+':'+v).digest()),random:()=>randomBytes(32).toString('hex'),id:p=>p+'_'+randomUUID().replaceAll('-','')};
function fixture(){const users=[],vouchers=[];const store={users:()=>clone(users),vouchers:()=>vouchers.map(v=>{const out=clone(v);delete out.description;return out;}),saveUser:u=>{const i=users.findIndex(x=>x.id===u.id);if(i<0)users.push(clone(u));else users[i]=clone(u);},saveVoucher:v=>{const i=vouchers.findIndex(x=>x.id===v.id);if(i<0)vouchers.push(clone(v));else vouchers[i]={...vouchers[i],...clone(v)};},fullVoucher:id=>clone(vouchers.find(v=>v.id===id)||null)};const config={live:true,agentId:'agent_test',agentVersion:9};const p=new Core(store,config,cryptoAdapter,100000000);for(const [email,role]of [['randy@variana.nl','admin'],['simone@variana.nl','seller'],['extern@variana.nl','seller']])store.saveUser({id:cryptoAdapter.id('usr'),name:email.split('@')[0],email,role,active:true,salt:'test-salt',passwordHash:p.hash('password','proof'),sessions:[]});const admin=p.login('randy@variana.nl','proof').token,seller=p.login('simone@variana.nl','proof').token,other=p.login('extern@variana.nl','proof').token;return {p,store,config,admin,seller,other,users,vouchers};}
const results=[];function check(name,fn){fn();results.push(name);}
const browser='a'.repeat(64),otherBrowser='b'.repeat(64),input={customerName:'  Test klant  ',customerEmail:'test@example.com',organisation:'',title:'  Exacte titel  ',description:'  Originele vraag\r\nmet € en 🐈\n=SUM(A1:A2)  '};
function ready(f){const v=f.p.issue(f.seller,cryptoAdapter.id('iss'));f.p.claim(v.code,browser);return v;}
check('Issuance replay returns one code and fixes seller attribution',()=>{const f=fixture(),id=cryptoAdapter.id('iss'),a=f.p.issue(f.seller,id),b=f.p.issue(f.seller,id);assert.equal(a.id,b.id);assert.equal(a.code,b.code);assert.equal(f.vouchers.length,1);assert.throws(()=>f.p.issue(f.other,id));assert.throws(()=>f.p.sellerVoucher(f.other,a.id));assert.equal(f.p.admin(f.admin).sales.reduce((n,x)=>n+x.count,0),0);});
check('Claim binds a browser and expires without counting a sale',()=>{const f=fixture(),v=ready(f);assert.throws(()=>f.p.claim(v.code,otherBrowser));assert.equal(f.p.status(v.id,browser).state,'claimed');f.p.now+=86400001;assert.equal(f.p.claim(v.code,otherBrowser).state,'claimed');});
check('Durable reservation preserves exact title and original Unicode question',()=>{const f=fixture(),v=ready(f),r=f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input);assert.equal(r.fresh,true);assert.equal(f.store.fullVoucher(v.id).description,input.description);assert.equal(r.voucher.case.title,input.title);assert.equal(f.p.admin(f.admin).sales.reduce((n,x)=>n+x.count,0),0);});
check('Same request and new request both return reserved case without another start',()=>{const f=fixture(),v=ready(f),id=cryptoAdapter.id('req'),a=f.p.prepare(v.id,browser,id,input),b=f.p.prepare(v.id,browser,id,input),c=f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input);assert.equal(b.fresh,false);assert.equal(c.fresh,false);assert.equal(a.receipt.id,b.receipt.id);assert.throws(()=>f.p.prepare(v.id,browser,id,{...input,description:'changed'}));assert.throws(()=>f.p.prepare(v.id,otherBrowser,cryptoAdapter.id('req'),input));});
check('One confirmed session creates one sale for the original seller',()=>{const f=fixture(),v=ready(f);f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input);for(let n=0;n<2;n++)f.p.finish(v.id,{status:201,data:{id:'sesn_123'}});const sales=f.p.admin(f.admin).sales;assert.equal(sales.find(s=>s.id===f.vouchers[0].sellerId).count,1);assert.equal(sales.reduce((n,s)=>n+s.count,0),1);assert.equal(f.p.sellerVoucher(f.seller,v.id).code,null);assert.throws(()=>f.p.claim(v.code,otherBrowser));});
check('An administrator can cancel any seller’s confirmed sale while preserving the original case', () => {
  const f = fixture();
  function startSale(seller, sessionId) {
    const voucher = f.p.issue(seller, cryptoAdapter.id('iss'));
    f.p.claim(voucher.code, browser);
    f.p.prepare(voucher.id, browser, cryptoAdapter.id('req'), input);
    f.p.finish(voucher.id, {status:201,data:{id:sessionId}});
    return f.store.fullVoucher(voucher.id);
  }
  const own = startSale(f.admin, 'sesn_own');
  const simone = startSale(f.seller, 'sesn_simone');
  const another = startSale(f.other, 'sesn_another');
  const totals = () => Object.fromEntries(f.p.admin(f.admin).sales.map(s => [s.id,s.count]));
  assert.deepEqual(totals(), {[own.sellerId]:1,[simone.sellerId]:1,[another.sellerId]:1});
  assert.equal(f.p.detail(f.admin, simone.id).canCancelSale, true);

  const cancellation = clone(f.p.cancelSale(f.admin, simone.id, true));
  assert.equal(cancellation.by, f.p.actor(f.admin, true).id);
  assert.equal(cancellation.at, f.p.now);
  assert.deepEqual(f.store.fullVoucher(simone.id), {...simone, saleCancellation:cancellation});
  assert.equal(f.p.status(simone.id, browser).state, 'started');
  assert.equal(f.p.prepare(simone.id, browser, cryptoAdapter.id('req'), input).fresh, false);
  assert.deepEqual(totals(), {[own.sellerId]:1,[simone.sellerId]:0,[another.sellerId]:1});
  assert.equal(f.p.admin(f.admin).vouchers.find(v => v.id === simone.id).saleCancelled, true);
  assert.equal(f.p.detail(f.admin, simone.id).canCancelSale, false);

  f.p.now += 1000;
  assert.deepEqual(f.p.cancelSale(f.admin, simone.id, true), cancellation);
  f.p.cancelSale(f.admin, own.id, true);
  f.p.cancelSale(f.admin, another.id, true);
  assert.deepEqual(totals(), {[own.sellerId]:0,[simone.sellerId]:0,[another.sellerId]:0});
});
check('Sale cancellation checks admin access, confirmation and the sale type on the server', () => {
  const f = fixture();
  const voucher = ready(f);
  assert.throws(() => f.p.cancelSale(f.admin, voucher.id, true), /verkoop is niet beschikbaar/);
  f.p.prepare(voucher.id, browser, cryptoAdapter.id('req'), input);
  f.p.finish(voucher.id, {status:201,data:{id:'sesn_sale'}});

  const ctx = vm.createContext({console,Date,JSON,PortalError_:vm.runInContext('PortalError_',context)});
  new vm.Script(host).runInContext(ctx);
  ctx.core_ = () => f.p;
  ctx.lock_ = fn => fn();
  ctx.publicLimit_ = () => {};
  const cancel = (token, voucherId, confirmed) => ctx.rpc({action:'cancelSale',token,voucherId,confirmed});
  assert.equal(cancel(null, voucher.id, true).ok, false);
  assert.equal(cancel(f.seller, voucher.id, true).ok, false);
  assert.equal(cancel(f.other, voucher.id, true).ok, false);
  assert.equal(cancel(f.admin, voucher.id, 'true').ok, false);
  assert.equal(f.store.fullVoucher(voucher.id).saleCancellation, undefined);
  const internet = {...f.store.fullVoucher(voucher.id),id:'ord_test',source:'internet'};
  f.store.saveVoucher(internet);
  assert.equal(cancel(f.admin, internet.id, true).ok, false);
  assert.equal(cancel(f.admin, voucher.id, true).ok, true);
});
check('An administrator can cancel another seller’s failed start directly from the case register', () => {
  const f = fixture();
  const voucher = ready(f);
  f.p.prepare(voucher.id, browser, cryptoAdapter.id('req'), input);
  f.p.finish(voucher.id, {status:429});
  const rejected = f.store.fullVoucher(voucher.id);
  const registerEntry = () => f.p.admin(f.admin).vouchers.find(v => v.id === voucher.id);
  assert.equal(registerEntry().canCancelSale, true);
  assert.equal(f.p.detail(f.admin, voucher.id).canCancelSale, true);

  const cancellation = clone(f.p.cancelSale(f.admin, voucher.id, true));
  assert.equal(registerEntry().saleCancelled, true);
  assert.equal(registerEntry().canCancelSale, false);
  assert.equal(f.p.detail(f.admin, voucher.id).canCancelSale, false);
  assert.deepEqual(f.store.fullVoucher(voucher.id), {...rejected, saleCancellation:cancellation});
  assert.equal(f.p.admin(f.admin).sales.find(s => s.id === rejected.sellerId).count, 0);
});
check('A sale cancelled while its start is in progress remains excluded after the provider confirms', () => {
  const f = fixture();
  const voucher = ready(f);
  f.p.prepare(voucher.id, browser, cryptoAdapter.id('req'), input);
  f.p.cancelSale(f.admin, voucher.id, true);
  f.p.finish(voucher.id, {status:201,data:{id:'sesn_inflight'}});
  assert.equal(f.p.status(voucher.id, browser).state, 'started');
  const admin = f.p.admin(f.admin);
  assert.equal(admin.vouchers.find(v => v.id === voucher.id).saleCancelled, true);
  assert.equal(admin.sales.find(s => s.id === f.vouchers[0].sellerId).count, 0);
});
check('Network loss, redirects, provider failures and malformed success stay frozen',()=>{for(const response of [{status:0},{status:302},{status:503},{status:201,data:{}},{status:200,data:{id:'bad'}}]){const f=fixture(),v=ready(f);f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input);assert.equal(f.p.finish(v.id,response).state,'uncertain');assert.equal(f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input).fresh,false);assert.equal(f.p.admin(f.admin).sales.reduce((n,s)=>n+s.count,0),0);assert.throws(()=>f.p.revoke(f.admin,v.id,true));}});
check('Definite rejection is stored without a sale and cannot be automatically retried',()=>{const f=fixture(),v=ready(f);f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input);assert.equal(f.p.finish(v.id,{status:401}).state,'rejected');assert.equal(f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input).fresh,false);assert.equal(f.p.admin(f.admin).sales.reduce((n,s)=>n+s.count,0),0);});
check('Failure after reservation write prevents an upstream start and freezes replay',()=>{const f=fixture(),v=ready(f),save=f.store.saveVoucher;f.store.saveVoucher=x=>{save(x);if(x.case)throw Error('simulated-write-error');};assert.throws(()=>f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input));f.store.saveVoucher=save;assert.equal(f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input).fresh,false);});
check('Failure after upstream success remains reserved and needs reconciliation',()=>{const f=fixture(),v=ready(f);const r=f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input),save=f.store.saveVoucher;f.store.saveVoucher=()=>{throw Error('simulated-save-failure');};assert.throws(()=>f.p.finish(v.id,{status:201,data:{id:'sesn_recover'}}));f.store.saveVoucher=save;assert.equal(f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input).fresh,false);assert.throws(()=>f.p.reconcile(f.admin,v.id,{status:200,data:{id:'sesn_recover',metadata:{portal_request_id:'wrong'}}}));f.p.reconcile(f.admin,v.id,{status:200,data:{id:'sesn_recover',metadata:{portal_request_id:r.receipt.id}}});assert.equal(f.p.admin(f.admin).sales.reduce((n,s)=>n+s.count,0),1);});
check('The same provider session cannot be counted for two vouchers',()=>{const f=fixture(),a=ready(f),b=ready(f);f.p.prepare(a.id,browser,cryptoAdapter.id('req'),input);f.p.prepare(b.id,browser,cryptoAdapter.id('req'),input);f.p.finish(a.id,{status:201,data:{id:'sesn_same'}});assert.throws(()=>f.p.finish(b.id,{status:201,data:{id:'sesn_same'}}));});
check('Disabled starts and invalid input do not consume codes',()=>{const f=fixture(),v=ready(f);f.config.live=false;assert.throws(()=>f.p.prepare(v.id,browser,cryptoAdapter.id('req'),input));assert.equal(f.vouchers[0].state,'claimed');f.config.live=true;assert.throws(()=>f.p.prepare(v.id,browser,cryptoAdapter.id('req'),{...input,description:''}));assert.equal(f.vouchers[0].case,null);});
check('Sellers cannot inspect registers or modify users, configuration or codes of others',()=>{const f=fixture(),v=ready(f);assert.throws(()=>f.p.admin(f.seller));assert.throws(()=>f.p.detail(f.seller,v.id));assert.throws(()=>f.p.invite(f.seller,'new@example.com','New'));assert.throws(()=>f.p.revoke(f.seller,v.id,false));});
check('Activation is one-use and reset immediately revokes existing sessions',()=>{const f=fixture(),r=f.p.invite(f.admin,'new@example.com','New');assert.throws(()=>f.p.activate(r.email,'wrong','a'.repeat(64)));const session=f.p.activate(r.email,r.activation,'a'.repeat(64));assert.equal(f.p.actor(session.token).role,'seller');assert.throws(()=>f.p.activate(r.email,r.activation,'a'.repeat(64)));f.p.invite(f.admin,r.email,'New');assert.throws(()=>f.p.actor(session.token));});
check('Failed passwords persist rate limits; seller access revocation is immediate',()=>{const f=fixture();for(let i=0;i<5;i++)assert.throws(()=>f.p.login('simone@variana.nl','wrong'));assert.throws(()=>f.p.login('simone@variana.nl','proof'));const id=f.p.actor(f.seller).id;f.p.toggleSeller(f.admin,id,false);assert.throws(()=>f.p.actor(f.seller));assert.throws(()=>f.p.issue(f.seller,cryptoAdapter.id('iss')));});
check('Inactive and unknown accounts cannot authenticate',()=>{const f=fixture();assert.throws(()=>f.p.login('missing@example.com','proof'));assert.throws(()=>f.p.actor('x'));f.p.now+=28800001;assert.throws(()=>f.p.actor(f.admin));});
check('Expired activation and malformed browser/request IDs are rejected',()=>{const f=fixture(),r=f.p.invite(f.admin,'new@example.com','New');f.p.now+=604800001;assert.throws(()=>f.p.activate(r.email,r.activation,'a'.repeat(64)));const g=fixture(),v=ready(g);assert.throws(()=>g.p.prepare(v.id,'bad',cryptoAdapter.id('req'),input));assert.throws(()=>g.p.prepare(v.id,browser,'bad',input));});
check('Host performs one POST only after reservation and preserves pinned agent payload',()=>{const f=fixture(),v=ready(f),ctx=vm.createContext({console,JSON,Date,PortalError_:Error});new vm.Script(host).runInContext(ctx);let posts=0;ctx.lock_=fn=>fn();ctx.core_=()=>f.p;ctx.claude_=(method,path,body)=>{posts++;assert.equal(f.vouchers[0].state,'submitting');assert.equal(method,'post');assert.equal(path,'/v1/sessions');assert.equal(body.initial_events[0].content[0].text,input.description);assert.equal(body.title,input.title);assert.equal(body.agent.version,9);return {status:201,data:{id:'sesn_host'}};};ctx.data={voucherId:v.id,browser,requestId:cryptoAdapter.id('req'),input};const a=vm.runInContext('submit_(data)',ctx),b=vm.runInContext('submit_(data)',ctx);assert.equal(a.id,b.id);assert.equal(posts,1);});
check('Sheet storage roundtrips 50k Unicode/control characters without formulas',()=>{const cells={};const sheet={getLastRow:()=>Object.keys(cells).length||1,getRange:(row,col,n,width)=>({setValues:values=>{cells[row]??=[];values[0].forEach((value,i)=>cells[row][col+i-1]=value);},getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:width},(_,j)=>cells[row+i]?.[col+j-1]??''))})};const ctx=vm.createContext({console,JSON,Date,SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet}),flush:()=>{}},PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'test-register'})}});new vm.Script(host).runInContext(ctx);const Store=vm.runInContext('SheetStore_',ctx),store=new Store();const description=('🐈\n\t"\\=+@').repeat(7000).slice(0,48000);const value={id:'vch_test',state:'submitting',case:{id:'VAR_test'},description};store.saveVoucher(value);assert.equal(store.fullVoucher(value.id).description,description);store.saveVoucher({id:value.id,state:'started',case:{id:'VAR_test'}});assert.equal(store.fullVoucher(value.id).description,description);assert.ok(cells[2].slice(1).every(s=>!String(s).startsWith('=')));});
check('Anonymous hosting check sends no credentials and verifies a fresh server nonce',()=>{let observed;const ctx=vm.createContext({console,JSON,Date,PortalError_:Error,PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},Session:{getActiveUser:()=>({getEmail:()=> 'randykok@outlook.com'})},Utilities:{getUuid:randomUUID},ScriptApp:{getService:()=>({getUrl:()=> 'https://script.google.com/example/exec'})},UrlFetchApp:{fetch:(url,options)=>{observed=options;return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({application:'variana-casusportaal',probe:new URL(url).searchParams.get('probe'),googleOwner:false})};}}});new vm.Script(host).runInContext(ctx);assert.equal(vm.runInContext('anonymousCheck_()',ctx).anonymous,true);assert.equal(observed.headers,undefined);});
check('Anonymous hosting check rejects sign-in HTML and mismatched public responses',()=>{const ctx=vm.createContext({console,JSON,Date,PortalError_:Error,PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},Session:{getActiveUser:()=>({getEmail:()=> 'randykok@outlook.com'})},Utilities:{getUuid:randomUUID},ScriptApp:{getService:()=>({getUrl:()=> 'https://script.google.com/example/exec'})},UrlFetchApp:{fetch:()=>({getResponseCode:()=>200,getContentText:()=>'<html>Sign in</html>'})}});new vm.Script(host).runInContext(ctx);assert.equal(vm.runInContext('anonymousCheck_()',ctx).anonymous,false);ctx.UrlFetchApp.fetch=()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({application:'variana-casusportaal',probe:'stale'})});assert.equal(vm.runInContext('anonymousCheck_()',ctx).anonymous,false);});
new vm.Script(host);const page=await readFile(new URL('./Page.html',import.meta.url),'utf8');new vm.Script(page.match(/<script>([\s\S]*)<\/script>/)[1]);assert.ok(page.includes('data-action="anonymousCheck"'));
export default {passed:results.length,scenarios:results,noLiveCalls:true};

export {fixture,cryptoAdapter,clone};
