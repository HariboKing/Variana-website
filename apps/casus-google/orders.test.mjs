import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import legacy,{fixture,cryptoAdapter,clone} from './test.mjs';

const files=await Promise.all(['OrderPolicy.gs','Orders.gs','Code.gs','OrderHost.gs'].map(f=>readFile(new URL(f,import.meta.url),'utf8')));
const ctx=vm.createContext({console,Date,JSON,Intl});new vm.Script(files.join('\n\n')).runInContext(ctx);
const Orders=vm.runInContext('OrderCore_',ctx),defaults=vm.runInContext('defaultOrderConfig_',ctx);
const browser='a'.repeat(64),otherBrowser='b'.repeat(64);
const invoice={customerType:'business',name:'Fictieve testpersoon',email:'test@example.com',company:'Test BV',kvk:'',vatId:'',street:'Teststraat 1',postalCode:'1234 AB',city:'Teststad',country:'NL',standardVat:true};
const input={customerName:invoice.name,customerEmail:invoice.email,organisation:invoice.company,title:'Technische proef',description:' Exacte originele tekst\r\n🐈\t=SUM(1,2) '};
const business={terms:true,obligation:true,authority:true,businessDirect:true};
const consumerNow={terms:true,obligation:true,startChoice:'immediate',requestImmediate:true,acknowledgeCosts:true,acknowledgeFullPerformance:true};
function setup(live=false){
  const f=fixture();f.p.now=Date.parse('2026-12-12T12:00:00Z');
  // Renew only the synthetic local session after moving the clock.
  f.admin=f.p.login('randy@variana.nl','proof').token;
  const c=defaults();const o=new Orders(f.p,c);
  if(live){c.enabled=true;c.mode='live';c.merchant.confirmed=true;c.merchant.vat='NL123456789B01';c.approvedPolicyHash=o.policy().hash;}
  return {...f,c,o};
}
function draft(f,overrides={}){
  return f.o.draft({browser,submissionKey:cryptoAdapter.id('sub'),preview:!f.c.enabled,token:f.admin,packageId:'startup_scaleup',invoice:clone(invoice),input:clone(input),...overrides});
}
function confirm(f,r,consents=business){return f.o.confirm({orderId:r.id,accessToken:r.accessToken,policyHash:r.policy.hash,token:f.admin,consents});}
function mail(f,id,type='confirmation'){const claim=f.o.mailClaim(id,type);assert.ok(claim);f.o.mailFinish(id,type,{accepted:true,id:'mail-test'});}

test('all twenty existing seller-code regression scenarios pass',()=>assert.equal(legacy.passed,20));
test('one product has exactly three authoritative VAT-inclusive prices',()=>{
  const f=setup();const prices=f.o.catalog(true,f.admin).packages;
  assert.deepEqual(Array.from(prices,p=>[p.packageId,p.netCents,p.vatCents,p.grossCents]),[['startup_scaleup',150000,31500,181500],['mkb',350000,73500,423500],['enterprise',1250000,262500,1512500]]);
  const r=draft(f,{grossCents:1});assert.equal(r.offer.grossCents,181500);assert.throws(()=>draft(f,{packageId:'forged'}));
});
test('public ordering is disabled by default; only the owner can preview',()=>{
  const f=setup();assert.throws(()=>f.o.catalog(false));assert.throws(()=>f.o.catalog(true,f.seller));assert.throws(()=>draft(f,{preview:false}));assert.throws(()=>draft(f,{preview:true,token:null}));
});
test('approval is tied to exact policy, company details and current Claude live switch',()=>{
  const f=setup(true);assert.equal(f.o.ready(),true);f.c.paymentTermDays++;assert.equal(f.o.ready(),false);f.c.approvedPolicyHash=f.o.policy().hash;assert.equal(f.o.ready(),true);f.config.live=false;assert.equal(f.o.ready(),false);
  f.config.live=true;f.c.merchant.vat='NLB5BB04335B01';f.c.approvedPolicyHash=f.o.policy().hash;assert.equal(f.o.ready(),false);
});
test('invoice validation supports an unregistered starter and requires a business name for business orders',()=>{
  const f=setup();assert.equal(draft(f).invoice.kvk,'');assert.throws(()=>draft(f,{invoice:{...invoice,company:''}}));
  const r=draft(f,{invoice:{...invoice,customerType:'consumer',company:''}});assert.equal(r.invoice.customerType,'consumer');
});
test('international, exceptional VAT, invalid customer type/email/postcode and oversized case are blocked',()=>{
  const f=setup();
  for(const extra of [{country:'BE'},{standardVat:false},{customerType:'unknown'},{postalCode:'bad'},{email:'bad'},{kvk:'123'}])assert.throws(()=>draft(f,{invoice:{...invoice,...extra}}));
  assert.throws(()=>draft(f,{input:{...input,description:'x'.repeat(50001)}}));assert.throws(()=>draft(f,{input:{...input,customerEmail:'other@example.com'}}));
});
test('draft replay has one record and preserves exact original Unicode; changed payload/browser is rejected',()=>{
  const f=setup(),key=cryptoAdapter.id('sub'),a=draft(f,{submissionKey:key}),b=draft(f,{submissionKey:key});assert.equal(a.id,b.id);assert.equal(a.accessToken,b.accessToken);assert.equal(f.vouchers.length,1);assert.equal(f.store.fullVoucher(a.id).description,input.description);
  assert.throws(()=>draft(f,{submissionKey:key,browser:otherBrowser}));assert.throws(()=>draft(f,{submissionKey:key,input:{...input,title:'Changed'}}));
});
test('expired or changed offer cannot be accepted',()=>{
  const f=setup(),r=draft(f);f.o.now+=1800001;assert.throws(()=>confirm(f,r));
  const g=setup(),s=draft(g);g.c.paymentTermDays++;assert.throws(()=>confirm(g,s));
});
test('a summary/draft creates no binding order, invoice or Claude reservation',()=>{
  const f=setup(),r=draft(f),v=f.store.fullVoucher(r.id);assert.equal(v.order.invoiceTask,null);assert.equal(v.case,null);assert.equal(f.o.reserve(r.id),null);assert.equal(f.o.admin(f.admin).length,0);
});
test('binding acceptance requires active terms/price/business authority/direct-execution agreement',()=>{
  for(const key of Object.keys(business)){const f=setup(),r=draft(f);assert.throws(()=>confirm(f,r,{...business,[key]:false}));assert.equal(f.store.fullVoucher(r.id).order.acceptedAt,undefined);}
});
test('acceptance replay creates one immutable invoice task and one confirmation event',()=>{
  const f=setup(),r=draft(f),a=confirm(f,r),b=confirm(f,r);assert.equal(a.acceptedAt,b.acceptedAt);const v=f.store.fullVoucher(r.id);assert.equal(v.order.outbox.length,1);assert.equal(v.order.invoiceTask.id,'inv_'+r.id);assert.equal(v.order.invoiceTask.state,'test');assert.equal(v.order.offer.grossCents,181500);assert.equal(v.order.sender,'Variana <randy@variana.nl>');
});
test('consumer immediate start requires three separate affirmative declarations',()=>{
  for(const key of ['requestImmediate','acknowledgeCosts','acknowledgeFullPerformance']){const f=setup(),r=draft(f,{invoice:{...invoice,customerType:'consumer'}});assert.throws(()=>confirm(f,r,{...consumerNow,[key]:false}));}
  const f=setup(),r=draft(f,{invoice:{...invoice,customerType:'consumer'}});assert.equal(confirm(f,r,consumerNow).startAfter,f.o.now);
});
test('consumer deferred start works without immediate consents, after the extended cooling-off end',()=>{
  const f=setup(),r=draft(f,{invoice:{...invoice,customerType:'consumer'}}),a=confirm(f,r,{terms:true,obligation:true,startChoice:'deferred'});mail(f,r.id);assert.equal(f.o.reserve(r.id),null);f.o.now=a.startAfter;f.p.now=a.startAfter;assert.equal(f.o.reserve(r.id).fresh,true);
});
test('cooling-off calendar includes weekends, holidays, King’s Day substitution and Dutch DST',()=>{
  const end=vm.runInContext('withdrawalEnd_',ctx),midnight=vm.runInContext('nlMidnight_',ctx);
  assert.equal(new Date(end(Date.parse('2026-12-12T12:00Z'))).toISOString(),'2026-12-28T23:00:00.000Z'); // Dec26 Sat -> Mon28 inclusive
  assert.equal(new Date(end(Date.parse('2026-03-20T12:00Z'))).toISOString(),'2026-04-07T22:00:00.000Z'); // Good Friday -> first working day Tue7 inclusive -> Wed8 midnight
  assert.equal(new Date(midnight('2026-03-29')).toISOString(),'2026-03-28T23:00:00.000Z');
  assert.equal(new Date(midnight('2026-03-30')).toISOString(),'2026-03-29T22:00:00.000Z');
  assert.equal(new Date(midnight('2026-10-25')).toISOString(),'2026-10-24T22:00:00.000Z');
  assert.equal(new Date(midnight('2026-10-26')).toISOString(),'2026-10-25T23:00:00.000Z');
  assert.equal(vm.runInContext('nlClosedDay_("2031-04-26")',ctx),true);
});
test('order confirmation must be accepted by the mail provider before any start',()=>{
  const f=setup(),r=draft(f);confirm(f,r);assert.equal(f.o.reserve(r.id),null);const claim=f.o.mailClaim(r.id,'confirmation');f.o.mailFinish(r.id,'confirmation',{accepted:false});assert.equal(f.o.reserve(r.id),null);assert.equal(claim.event.key,r.id+':confirmation');
});
test('real orders have one invoice task and are excluded from seller commission and code list',()=>{
  const f=setup(true),r=draft(f);confirm(f,r);mail(f,r.id);const start=f.o.reserve(r.id);assert.equal(start.test,false);f.p.finish(r.id,{status:201,data:{id:'sesn_live1'}});f.o.sync(r.id);f.o.sync(r.id);
  assert.equal(f.o.admin(f.admin).length,1);const admin=f.p.admin(f.admin);assert.equal(admin.vouchers.length,0);assert.equal(admin.sales.reduce((n,x)=>n+x.count,0),0);assert.equal(f.store.fullVoucher(r.id).order.invoiceTask.state,'to_invoice');assert.equal(f.store.fullVoucher(r.id).order.outbox.filter(e=>e.type==='started').length,1);
});
test('one reservation survives concurrent/repeated requests and uncertain provider result without another POST',()=>{
  const f=setup(true),r=draft(f);confirm(f,r);mail(f,r.id);assert.equal(f.o.reserve(r.id).fresh,true);assert.equal(f.o.reserve(r.id).fresh,false);f.p.finish(r.id,{status:0,data:null});assert.equal(f.o.reserve(r.id).fresh,false);assert.equal(f.store.fullVoucher(r.id).case.state,'uncertain');
});
test('test-mode starts use only the explicit safe stub; the real provider is never invoked',()=>{
  const f=setup(),r=draft(f);confirm(f,r);mail(f,r.id);const prepared=f.o.reserve(r.id);assert.equal(prepared.test,true);
  ctx.core_=()=>f.p;ctx.lock_=fn=>fn();ctx.claude_=()=>{throw Error('PAID API MUST NOT BE CALLED');};ctx.prepared=prepared;
  const receipt=vm.runInContext('startReserved_(prepared)',ctx);assert.equal(receipt.state,'started');assert.match(f.store.fullVoucher(r.id).case.sessionId,/^sesn_TEST/);
});
test('synthetic preview still runs when the existing seller start switch is off, without changing it',()=>{
  const f=setup(),r=draft(f);confirm(f,r);mail(f,r.id);f.config.live=false;assert.equal(f.o.reserve(r.id).test,true);assert.equal(f.config.live,false);
});
test('status/contract/withdrawal tokens are order-specific and cannot be guessed from references',()=>{
  const f=setup(),r=draft(f),s=draft(f);for(const token of ['',browser,'0'.repeat(64),s.accessToken])assert.throws(()=>f.o.status({orderId:r.id,accessToken:token}));assert.equal(f.o.status({orderId:r.id,accessToken:r.accessToken}).id,r.id);assert.throws(()=>f.o.withdraw({orderId:r.id,accessToken:s.accessToken}));
});
test('consumer withdrawal before work persists a dated receipt, stops starts, and puts invoicing on hold',()=>{
  const f=setup(true),r=draft(f,{invoice:{...invoice,customerType:'consumer'}});confirm(f,r,consumerNow);mail(f,r.id);
  const a=f.o.withdraw({orderId:r.id,accessToken:r.accessToken}),b=f.o.withdraw({orderId:r.id,accessToken:r.accessToken});assert.equal(a.withdrawal.receivedAt,b.withdrawal.receivedAt);assert.equal(a.withdrawal.reviewRequired,false);assert.equal(f.o.reserve(r.id),null);assert.equal(f.store.fullVoucher(r.id).order.invoiceTask.state,'on_hold');assert.equal(f.store.fullVoucher(r.id).order.outbox.filter(x=>x.type==='withdrawal').length,1);
});
test('withdrawal during an uncertain start is retained for manual assessment; no second start/full cancellation charge',()=>{
  const f=setup(true),r=draft(f,{invoice:{...invoice,customerType:'consumer'}});confirm(f,r,consumerNow);mail(f,r.id);f.o.reserve(r.id);const w=f.o.withdraw({orderId:r.id,accessToken:r.accessToken});assert.equal(w.withdrawal.reviewRequired,true);assert.equal(f.o.reserve(r.id),null);assert.equal(f.store.fullVoucher(r.id).order.invoiceTask.state,'on_hold');
  f.p.finish(r.id,{status:201,data:{id:'sesn_duringWithdrawal'}});assert.ok(f.store.fullVoucher(r.id).order.withdrawal);assert.equal(f.store.fullVoucher(r.id).order.invoiceTask.state,'on_hold');
});
test('full performance is recorded only after explicit human confirmation of delivery; a start alone never suffices',()=>{
  const f=setup(true),r=draft(f,{invoice:{...invoice,customerType:'consumer'}});confirm(f,r,consumerNow);assert.throws(()=>f.o.adminAction({token:f.admin,orderId:r.id,operation:'fulfilled',delivered:true}));mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,{status:201,data:{id:'sesn_delivered'}});assert.throws(()=>f.o.adminAction({token:f.admin,orderId:r.id,operation:'fulfilled',delivered:false}));f.o.adminAction({token:f.admin,orderId:r.id,operation:'fulfilled',delivered:true});assert.ok(f.store.fullVoucher(r.id).order.fulfilledAt);assert.equal(f.o.withdraw({orderId:r.id,accessToken:r.accessToken}).withdrawal.reviewRequired,true);
});
test('provider-mail retries reuse a key; concurrency is leased and retry after retention becomes manual',()=>{
  const f=setup(),r=draft(f);confirm(f,r);const a=f.o.mailClaim(r.id,'confirmation');assert.ok(a);assert.equal(f.o.mailClaim(r.id,'confirmation'),null);f.o.now+=120001;const b=f.o.mailClaim(r.id,'confirmation');assert.equal(a.event.key,b.event.key);f.o.now+=24*3600000;assert.equal(f.o.mailClaim(r.id,'confirmation'),null);assert.equal(f.store.fullVoucher(r.id).order.outbox[0].state,'manual_review');
});
test('price/policy snapshots and the original question survive later configuration changes',()=>{
  const f=setup(),r=draft(f);confirm(f,r);f.c.packages[0].netCents=1;f.c.merchant.name='Changed';f.c.paymentTermDays=60;
  const v=f.store.fullVoucher(r.id);assert.equal(v.order.offer.grossCents,181500);assert.match(v.order.policy.terms,/TWOC/);assert.equal(v.description,input.description);assert.equal(v.order.offer.paymentTermDays,14);
});
test('daily cap limits accepted real orders, not draft quotes or synthetic preview orders',()=>{
  const f=setup(true);f.c.dailyLimit=1;const a=draft(f),b=draft(f);confirm(f,a);assert.throws(()=>confirm(f,b));assert.equal(f.store.fullVoucher(b.id).state,'draft');
});
test('only the owner can see invoice tasks, set a real issued invoice number or mark delivery',()=>{
  const f=setup(true),r=draft(f);confirm(f,r);assert.throws(()=>f.o.admin(f.seller));assert.throws(()=>f.o.adminAction({token:f.seller,orderId:r.id,operation:'invoiced',invoiceNumber:'2026-1'}));f.o.adminAction({token:f.admin,orderId:r.id,operation:'invoiced',invoiceNumber:'2026-1'});f.o.adminAction({token:f.admin,orderId:r.id,operation:'invoiced',invoiceNumber:'2026-1'});assert.throws(()=>f.o.adminAction({token:f.admin,orderId:r.id,operation:'invoiced',invoiceNumber:'2026-2'}));
});
test('durable confirmation includes immutable terms, original text, affirmative statements and withdrawal model',()=>{
  const f=setup(),r=draft(f,{invoice:{...invoice,customerType:'consumer'}});confirm(f,r,consumerNow);ctx.record=f.store.fullVoucher(r.id);const text=vm.runInContext('orderContractText_(record)',ctx);assert.ok(text.includes(input.description));assert.match(text,/Modelformulier/);assert.match(text,/Erkenning verval herroepingsrecht na volledige uitvoering: ja/);assert.match(text,/TEST/);assert.ok(text.includes('€ 1.815,00'));assert.ok(!text.includes('undefined'));
});
test('generated server and client code compile and preserve status tokens in the URL fragment',async()=>{
  new vm.Script(await readFile(new URL('Portal.gs',import.meta.url),'utf8'));
  const page=await readFile(new URL('Page.html',import.meta.url),'utf8');new vm.Script(page.match(/<script>([\s\S]*)<\/script>/)[1]);assert.ok(page.includes('google.script.history.replace'));assert.ok(page.includes('Bestel met betalingsverplichting'));assert.ok(!page.includes('re_live'));
});
test('new Sheet storage keeps seller codes and invoice orders separate and preserves original text on metadata updates',()=>{
  const tabs={};
  function sheet(name){const rows=[['ID','Registratie']];return {rows,getLastRow:()=>rows.length,setFrozenRows:()=>{},getRange:(row,col,n,width)=>({setValues:values=>{for(let i=0;i<values.length;i++){rows[row-1+i]??=[];for(let j=0;j<values[i].length;j++)rows[row-1+i][col-1+j]=values[i][j];}},getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:width},(_,j)=>rows[row-1+i]?.[col-1+j]??''))})};}
  tabs.Codes=sheet('Codes');tabs.Gebruikers=sheet('Gebruikers');
  const host=vm.createContext({console,JSON,Date,PortalError_:Error,PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'synthetic-register'})},SpreadsheetApp:{flush:()=>{},openById:()=>({getSheetByName:n=>tabs[n]||null,insertSheet:n=>tabs[n]=sheet(n)})}});
  new vm.Script(files[2]).runInContext(host);const Store=vm.runInContext('SheetStore_',host),s=new Store();
  s.saveVoucher({id:'vch_original',state:'available',description:'Original seller question'});assert.equal(tabs.Bestellingen,undefined);
  s.saveVoucher({id:'ord_new',source:'internet',state:'draft',order:{test:true},description:'=1+1\nOriginal online question 🐈'});
  assert.equal(tabs.Codes.rows.length,2);assert.equal(tabs.Bestellingen.rows.length,2);assert.equal(s.vouchers().length,2);
  const v=s.vouchers().find(x=>x.id==='ord_new');v.state='started';s.saveVoucher(v);
  assert.equal(s.fullVoucher(v.id).description,'=1+1\nOriginal online question 🐈');assert.equal(s.fullVoucher('vch_original').description,'Original seller question');
  const json=tabs.Bestellingen.rows[1][1];assert.ok(!json.includes('description'));assert.ok(!json.startsWith('='));
});
test('shared periodic job recovers an accepted order after the browser is closed, using the stub only',()=>{
  const f=setup(),r=draft(f);confirm(f,r);
  ctx.orderCore_=()=>f.o;ctx.core_=()=>f.p;ctx.lock_=fn=>fn();ctx.claude_=()=>{throw Error('REAL CALL FORBIDDEN');};
  vm.runInContext('processInvoiceQueue_()',ctx);assert.equal(f.store.fullVoucher(r.id).state,'started');assert.equal(f.store.fullVoucher(r.id).order.outbox.filter(x=>x.state==='accepted').length,2);
  vm.runInContext('processInvoiceQueue_()',ctx);assert.equal(f.vouchers.length,1);
});
test('shared periodic job recovers a missing start notification after a crash following the durable start',()=>{
  const f=setup(),r=draft(f);confirm(f,r);mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,{status:201,data:{id:'sesn_crash'}});
  ctx.orderCore_=()=>f.o;ctx.core_=()=>f.p;ctx.lock_=fn=>fn();ctx.claude_=()=>{throw Error('NO SECOND POST');};
  vm.runInContext('processInvoiceQueue_()',ctx);assert.equal(f.store.fullVoucher(r.id).order.outbox.find(e=>e.type==='started').state,'accepted');
});
test('mail payload uses an order-bound fragment link and immutable terms even after state changes',()=>{
  const f=setup(),r=draft(f);confirm(f,r);ctx.orderCore_=()=>f.o;ctx.ScriptApp={getService:()=>({getUrl:()=> 'https://script.google.com/safe/exec'})};ctx.record=f.store.fullVoucher(r.id);
  const a=vm.runInContext('orderMailPayload_(record,"confirmation")',ctx);assert.ok(a.text.includes('#order='+r.id+'&token='));assert.ok(!a.text.includes('?token='));
  mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,{status:201,data:{id:'sesn_stable'}});ctx.record=f.store.fullVoucher(r.id);const b=vm.runInContext('orderMailPayload_(record,"confirmation")',ctx);assert.equal(a.text,b.text);
});
test('static GitHub entry forwards valid status fragments without exposing them as query parameters',async()=>{
  const index=await readFile(new URL('casus-index.html',import.meta.url),'utf8'),js=index.match(/<script>([\s\S]*)<\/script>/)[1];
  let destination;const link={href:'https://script.google.com/example/exec'};
  const c=vm.createContext({URL,URLSearchParams,document:{getElementById:()=>link},location:{hash:'#order=ord_'+ 'a'.repeat(32)+'&token='+'b'.repeat(64),replace:url=>destination=url}});new vm.Script(js).runInContext(c);
  assert.equal(new URL(destination).search,'');assert.equal(new URL(destination).hash,'#order=ord_'+'a'.repeat(32)+'&token='+'b'.repeat(64));
});
test('Google owner login uses only the authenticated active Google identity and the existing active admin account',()=>{
  const f=setup();ctx.lock_=fn=>fn();ctx.core_=()=>f.p;let owner=false;ctx.owner_=()=>owner;ctx.PortalError_=Error;
  assert.throws(()=>vm.runInContext('ownerLogin_()',ctx));owner=true;
  const session=vm.runInContext('ownerLogin_()',ctx);assert.equal(session.user.email,'randy@variana.nl');assert.equal(session.user.role,'admin');assert.equal(f.p.actor(session.token).id,session.user.id);
  const admin=f.users.find(x=>x.role==='admin');admin.active=false;assert.throws(()=>vm.runInContext('ownerLogin_()',ctx));
  ctx.Session={getActiveUser:()=>({getEmail:()=> 'someone-else@example.com'}),getEffectiveUser:()=>({getEmail:()=> 'randykok@outlook.com'})};assert.equal(vm.runInContext('String(Session.getActiveUser().getEmail()).toLowerCase()===OWNER_GOOGLE_',ctx),false);
});
test('mail proof sends no case/order data and cannot be invoked by sellers or duplicated by repeated clicks',()=>{
  const f=setup(),values={ORDER_MAIL_API_KEY:'synthetic-mail-key'},calls=[];
  ctx.lock_=fn=>fn();ctx.core_=()=>f.p;ctx.orderConfig_=()=>f.c;ctx.props_=()=>({getProperty:k=>values[k]||null,setProperty:(k,v)=>values[k]=v});ctx.PortalError_=Error;
  ctx.UrlFetchApp={fetch:(url,opts)=>{calls.push(JSON.parse(opts.payload));return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({id:'synthetic-message'})};}};
  ctx.request={token:f.seller,proofId:cryptoAdapter.id('prf')};assert.throws(()=>vm.runInContext('orderMailProof_(request)',ctx));
  ctx.request={token:f.admin,proofId:cryptoAdapter.id('prf')};assert.equal(vm.runInContext('orderMailProof_(request)',ctx).state,'accepted');assert.equal(vm.runInContext('orderMailProof_(request)',ctx).state,'accepted');assert.equal(calls.length,1);assert.equal(calls[0].to[0],'randy@variana.nl');assert.ok(!calls[0].text.includes(input.description));assert.ok(!JSON.stringify(values.ORDER_MAIL_PROOFS).includes('synthetic-mail-key'));
});
test('only a successful scheduled run refreshes queue health, which expires after twenty minutes',()=>{
  const f=setup(),values={};ctx.orderCore_=()=>f.o;ctx.core_=()=>f.p;ctx.lock_=fn=>fn();ctx.props_=()=>({getProperty:k=>values[k]||null,setProperty:(k,v)=>values[k]=v});
  vm.runInContext('processInvoiceQueue_()',ctx);assert.equal(values.ORDER_QUEUE_LAST_OK,undefined);
  vm.runInContext('processInvoiceQueue_({triggerUid:"manual"})',ctx);assert.equal(values.ORDER_QUEUE_LAST_OK,undefined);
  vm.runInContext('processInvoiceQueue_({triggerUid:"123456789012345"})',ctx);assert.equal(vm.runInContext('queueHealth_()',ctx).ready,true);
  delete values.ORDER_QUEUE_LAST_OK;vm.runInContext('processInvoiceQueue_({triggerUid:123456789012345})',ctx);assert.equal(vm.runInContext('queueHealth_()',ctx).ready,true);
  values.ORDER_QUEUE_LAST_OK=String(Date.now()-1200001);assert.equal(vm.runInContext('queueHealth_()',ctx).ready,false);
});
test('public trigger entry rejects anonymous invocations even when a caller forges a trigger ID',()=>{
  const saved=vm.runInContext('processInvoiceQueue_',ctx);let calls=0;ctx.processInvoiceQueue_=()=>calls++;ctx.owner_=()=>false;ctx.PortalError_=Error;
  assert.throws(()=>vm.runInContext('orderQueueTrigger({triggerUid:"123456789012345"})',ctx));assert.equal(calls,0);
  ctx.owner_=()=>true;vm.runInContext('orderQueueTrigger({triggerUid:"123456789012345"})',ctx);assert.equal(calls,1);ctx.processInvoiceQueue_=saved;
});
