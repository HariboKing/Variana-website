import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import legacy,{fixture,cryptoAdapter,clone} from './test.mjs';

const creditFailure={status:400,data:{type:'error',error:{type:'invalid_request_error',message:'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.'}},requestId:'req_provider_credit'};

const files=await Promise.all(['OrderPolicy.gs','Orders.gs','Code.gs','OrderHost.gs','Checkout.gs','LegalDocuments.gs','Locale.gs'].map(f=>readFile(new URL(f,import.meta.url),'utf8')));
const ctx=vm.createContext({console,Date,JSON,Intl});new vm.Script(files.join('\n\n')).runInContext(ctx);
const Orders=vm.runInContext('OrderCore_',ctx),defaults=vm.runInContext('defaultOrderConfig_',ctx);
const browser='a'.repeat(64),otherBrowser='b'.repeat(64);
const {translate}=createRequire(import.meta.url)('../../assets/js/i18n.js');
const englishCatalog=JSON.parse(await readFile(new URL('../../assets/i18n/en.json',import.meta.url),'utf8'));
const english=text=>translate(text,englishCatalog.strings,englishCatalog.patterns);
const invoice={customerType:'business',name:'Fictieve testpersoon',email:'test@example.com',company:'Test BV',kvk:'',vatId:'',street:'Teststraat 1',postalCode:'1234 AB',city:'Teststad',country:'NL',standardVat:true};
const input={customerName:invoice.name,customerEmail:invoice.email,organisation:invoice.company,title:'Technische proef',description:' Exacte originele tekst\r\n🐈\t=SUM(1,2) '};
const business={terms:true,obligation:true,authority:true,businessDirect:true};
const consumerNow={terms:true,obligation:true,startChoice:'immediate',requestImmediate:true,acknowledgeCosts:true,acknowledgeFullPerformance:true};
function setup(live=false){
  const f=fixture();f.p.now=Date.parse('2026-12-12T12:00:00Z');
  // Renew only the synthetic local session after moving the clock.
  f.admin=f.p.login('randy@variana.nl','proof').token;
  const c=defaults();c.checkoutVersion=1;c.deliveryHours=24;delete c.deliveryWorkingDays;const o=new Orders(f.p,c);
  if(live){c.enabled=true;c.mode='live';c.merchant.confirmed=true;c.merchant.vat='NL123456789B01';c.approvedPolicyHash=o.policy().hash;}
  return {...f,c,o};
}
function draft(f,overrides={}){
  return f.o.draft({browser,submissionKey:cryptoAdapter.id('sub'),preview:!f.c.enabled,token:f.admin,packageId:'startup_scaleup',invoice:clone(invoice),input:clone(input),...overrides});
}
function confirm(f,r,consents=business){return f.o.confirm({orderId:r.id,accessToken:r.accessToken,policyHash:r.policy.hash,token:f.admin,consents});}
function mail(f,id,type='confirmation'){const claim=f.o.mailClaim(id,type);assert.ok(claim);f.o.mailFinish(id,type,{accepted:true,id:'mail-test'});}

function setupV2(live=true){const f=setup(live);f.c.checkoutVersion=2;f.c.deliveryHours=48;f.c.deliveryWorkingDays=2;if(live)f.c.approvedPolicyHash=f.o.policy().hash;return f;}
function draftV2(f,overrides={}){return draft(f,{checkoutVersion:2,productId:'blueprint',invoice:{...invoice,customerType:undefined,company:'',standardVat:undefined},...overrides});}
function confirmV2(f,r,overrides={}){return confirm(f,r,{termsAndCosts:true,directWaiver:true,...overrides});}

test('admin cancellation survives a credit refill and stops every processing path for just that order',()=>{
  const f=setupV2(),r=draftV2(f),next=draftV2(f);
  confirmV2(f,r);mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,creditFailure);
  confirmV2(f,next);
  const action={token:f.admin,orderId:r.id,operation:'cancelBeforeStart',confirmed:true};
  assert.throws(()=>f.o.adminAction({...action,token:f.seller}));
  assert.throws(()=>f.o.adminAction({...action,confirmed:false}));
  assert.equal(f.o.adminAction(action).state,'cancelled');
  const cancelled=f.store.fullVoucher(r.id);
  assert.equal(cancelled.order.adminCancellation.by,f.p.actor(f.admin,true).id);
  assert.equal(cancelled.order.adminCancellation.previousState,'waiting_credit');
  assert.equal(cancelled.order.invoiceTask.state,'cancelled');
  assert.equal(cancelled.order.outbox.find(e=>e.type==='confirmation').state,'accepted');
  assert.equal(cancelled.order.outbox.find(e=>e.type==='internal_order').state,'cancelled');
  assert.equal(cancelled.case.creditRecovery.active,false);
  assert.equal(cancelled.description,input.description);
  assert.equal(confirmV2(f,r).state,'cancelled');
  assert.equal(f.o.status({orderId:r.id,accessToken:r.accessToken}).canWithdraw,false);
  assert.throws(()=>f.o.adminAction({...action,operation:'creditRecovery',authorized:true}));
  assert.throws(()=>f.o.adminAction({...action,operation:'invoiced',invoiceNumber:'F-1'}));

  f.p.now+=600000;f.o.now=f.p.now;f.c.processingDelayed=false;
  assert.equal(f.o.adminAction(action).cancelledAt,cancelled.order.adminCancellation.at);
  assert.equal(f.o.reserve(r.id),null);
  assert.equal(f.o.mailClaim(r.id,'internal_order'),null);
  const host=vm.createContext({console,Date,JSON,Intl});new vm.Script(files.join('\n\n')).runInContext(host);
  host.orderCore_=()=>f.o;host.lock_=fn=>fn();host.cancelledId=r.id;
  host.sendOrderMail_=()=>assert.fail('cancelled order must not send');
  host.startReserved_=()=>assert.fail('cancelled order must not start');
  vm.runInContext('processOneOrder_(cancelledId)',host);
  const selected=[];host.processOneOrder_=id=>selected.push(id);
  vm.runInContext('processInvoiceQueue_()',host);
  assert.deepEqual(selected,[next.id]);
  assert.equal(f.o.ready(),true);
});

test('admin can cancel an accepted request before reservation but cannot cancel started or uncertain work',()=>{
  const f=setupV2(),r=draftV2(f);
  const cancel=id=>f.o.adminAction({token:f.admin,orderId:id,operation:'cancelBeforeStart',confirmed:true});
  assert.throws(()=>cancel(r.id));
  confirmV2(f,r);const claim=f.o.mailClaim(r.id,'confirmation');assert.ok(claim);
  assert.equal(cancel(r.id).state,'cancelled');
  f.o.mailFinish(r.id,'confirmation',{accepted:true,id:'already-in-flight'});
  assert.equal(f.o.reserve(r.id),null);
  assert.equal(f.store.fullVoucher(r.id).order.outbox[0].state,'accepted');

  for(const response of [null,{status:0,data:null},{status:201,data:{id:'sesn_existing'}}]){
    const another=setupV2(),order=draftV2(another);confirmV2(another,order);mail(another,order.id);another.o.reserve(order.id);
    if(response)another.p.finish(order.id,response);
    assert.throws(()=>another.o.adminAction({token:another.admin,orderId:order.id,operation:'cancelBeforeStart',confirmed:true}));
    assert.equal(another.store.fullVoucher(order.id).order.adminCancellation,undefined);
  }
});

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
  const page=await readFile(new URL('Page.html',import.meta.url),'utf8');new vm.Script(page.match(/<script>([\s\S]*)<\/script>/)[1]);assert.ok(page.includes('google.script.history.replace'));assert.ok(page.includes('order-submit-title'));assert.ok(!page.includes('re_live'));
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
  let destination;
  const c=vm.createContext({URL,URLSearchParams,location:{hash:'#order=ord_'+ 'a'.repeat(32)+'&token='+'b'.repeat(64),replace:url=>destination=url}});new vm.Script(js).runInContext(c);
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

test('only an explicit credit-balance rejection queues an online order; other errors never auto-retry',()=>{
  for(const response of [creditFailure,{status:401,data:creditFailure.data},{status:429,data:creditFailure.data},{status:0,data:creditFailure.data},{status:500,data:creditFailure.data},{status:400,data:{error:{type:'invalid_request_error',message:'Invalid environment'}}},{status:201,data:{}},{status:400,data:{...creditFailure.data,id:'sesn_unexpected'}}]){
    const f=setup(true),r=draft(f);confirm(f,r);mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,response);
    const v=f.store.fullVoucher(r.id);assert.equal(v.case.state==='waiting_credit',response===creditFailure);assert.equal(v.case.providerStatus,response.status);
    assert.ok(!JSON.stringify(v.case).includes('Please go to Plans'));
  }
  const f=setup(),code=f.p.issue(f.admin,cryptoAdapter.id('iss')),opened=f.p.claim(code.code,browser);f.p.prepare(opened.voucherId,browser,cryptoAdapter.id('req'),input);assert.equal(f.p.finish(opened.voucherId,creditFailure).state,'rejected');
});

test('credit recovery preserves the original order, case, input, price and single invoice task and reserves once',()=>{
  const f=setup(true),r=draft(f);confirm(f,r);mail(f,r.id);const first=f.o.reserve(r.id),before=f.store.fullVoucher(r.id);f.p.finish(r.id,creditFailure);
  assert.equal(f.o.status({orderId:r.id,accessToken:r.accessToken}).state,'waiting_credit');assert.equal(f.o.reserve(r.id),null);
  f.p.now+=300000;f.o.now=f.p.now;f.c.enabled=false;const retry=f.o.reserve(r.id);assert.equal(retry.fresh,true);assert.equal(retry.voucher.case.id,first.voucher.case.id);assert.equal(retry.voucher.description,input.description);assert.equal(f.o.reserve(r.id).fresh,false);
  assert.equal(f.store.fullVoucher(r.id).order.invoiceTask.id,before.order.invoiceTask.id);assert.equal(f.store.fullVoucher(r.id).order.acceptedAt,before.order.acceptedAt);assert.equal(f.store.fullVoucher(r.id).order.offer.grossCents,before.order.offer.grossCents);
  f.p.finish(r.id,{status:201,data:{id:'sesn_recovered'}});f.o.sync(r.id);f.o.sync(r.id);assert.equal(f.store.fullVoucher(r.id).case.creditRecovery.active,false);assert.equal(f.store.fullVoucher(r.id).order.outbox.filter(e=>e.type==='confirmation').length,1);assert.equal(f.store.fullVoucher(r.id).order.outbox.filter(e=>e.type==='started').length,1);assert.equal(f.vouchers.length,1);
});

test('a failed connection or non-credit rejection after a credit retry stops all automatic retries',()=>{
  for(const response of [{status:0,data:null},{status:500,data:null},{status:400,data:{error:{type:'invalid_request_error',message:'Invalid agent'}}}]){
    const f=setup(true),r=draft(f);confirm(f,r);mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,creditFailure);f.p.now+=300000;f.o.now=f.p.now;f.o.reserve(r.id);f.p.finish(r.id,response);f.p.now+=3600000;f.o.now=f.p.now;
    assert.equal(f.o.reserve(r.id).fresh,false);assert.equal(f.store.fullVoucher(r.id).case.creditRecovery.active,false);assert.notEqual(f.store.fullVoucher(r.id).case.state,'waiting_credit');
  }
});

test('only an admin with explicit authorization can queue an old rejected record without recorded HTTP diagnostics',()=>{
  const f=setup(true),r=draft(f);confirm(f,r);mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,{status:400,data:null});
  const action={token:f.admin,orderId:r.id,operation:'creditRecovery',authorized:true};assert.throws(()=>f.o.adminAction(action));
  const v=f.store.fullVoucher(r.id);delete v.case.providerStatus;f.store.saveVoucher(v);
  assert.throws(()=>f.o.adminAction({...action,token:f.seller}));assert.throws(()=>f.o.adminAction({...action,authorized:false}));
  assert.equal(f.o.adminAction(action).state,'waiting_credit');const saved=f.store.fullVoucher(r.id);assert.equal(saved.case.creditRecovery.verified,false);assert.equal(saved.case.creditRecovery.authorizedBy,f.p.actor(f.admin,true).id);assert.equal(f.o.adminAction(action).state,'waiting_credit');
  f.config.live=false;assert.equal(f.o.reserve(r.id),null);
});

test('an uncertain legacy start, an existing session, or withdrawal cannot be placed in the credit queue',()=>{
  for(const state of ['uncertain','started','rejected']){
    const f=setup(true),r=draft(f);confirm(f,r);mail(f,r.id);f.o.reserve(r.id);const v=f.store.fullVoucher(r.id);v.state=state;v.case.state=state;v.case.sessionId=state==='rejected'?'sesn_existing':null;f.store.saveVoucher(v);
    assert.throws(()=>f.o.adminAction({token:f.admin,orderId:r.id,operation:'creditRecovery',authorized:true}));
  }
});

test('the real shared job retries credit-only rejections with the same case metadata and clears the public hold on success',()=>{
  const f=setup(true),r=draft(f);confirm(f,r);mail(f,r.id);const properties=new Map(),posts=[],mails=[];
  const clock=class extends Date {static now(){return f.o.now;}};
  const host=vm.createContext({console,JSON,Intl,Date:clock,PortalError_:Error});new vm.Script(files.join('\n\n')).runInContext(host);
  host.orderCore_=()=>f.o;host.core_=()=>f.p;host.lock_=fn=>fn();host.props_=()=>({getProperty:k=>properties.get(k)||null,setProperty:(k,v)=>properties.set(k,v),deleteProperty:k=>properties.delete(k)});
  host.claude_=(method,path,payload)=>{posts.push({method,path,payload:clone(payload)});return posts.length<3?clone(creditFailure):{status:201,data:{id:'sesn_jobRecovered'}};};
  host.sendOrderMail_=claim=>{mails.push(claim.event.type);return {accepted:true,id:'mail-'+claim.event.type};};
  vm.runInContext('processInvoiceQueue_()',host);assert.equal(posts.length,1);assert.equal(f.store.fullVoucher(r.id).state,'waiting_credit');assert.equal(properties.get('ORDER_CLAUDE_CREDIT_HOLD'),'true');
  f.c.enabled=false;vm.runInContext('processInvoiceQueue_()',host);assert.equal(posts.length,1);
  for(let n=0;n<2;n++){f.p.now+=300000;f.o.now=f.p.now;vm.runInContext('processInvoiceQueue_()',host);}
  assert.equal(posts.length,3);assert.equal(f.store.fullVoucher(r.id).state,'started');assert.equal(properties.has('ORDER_CLAUDE_CREDIT_HOLD'),false);assert.equal(new Set(posts.map(p=>p.payload.metadata.portal_request_id)).size,1);assert.ok(posts.every(p=>p.payload.initial_events[0].content[0].text===input.description));assert.deepEqual(mails,['started']);
  vm.runInContext('processInvoiceQueue_()',host);assert.equal(posts.length,3);assert.equal(f.vouchers.length,1);
});

test('a crash after reserving a credit retry never produces another scheduled POST',()=>{
  const f=setup(true),r=draft(f);confirm(f,r);mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,creditFailure);f.p.now+=300000;f.o.now=f.p.now;f.o.reserve(r.id);f.p.now+=3600000;f.o.now=f.p.now;
  assert.equal(f.o.reserve(r.id).fresh,false);assert.equal(f.store.fullVoucher(r.id).state,'submitting');
});

test('consumer withdrawal while waiting for credit blocks retries and records that work had not started',()=>{
  const f=setup(true),r=draft(f,{invoice:{...invoice,customerType:'consumer'}});confirm(f,r,consumerNow);mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,creditFailure);
  const result=f.o.withdraw({orderId:r.id,accessToken:r.accessToken});assert.equal(result.withdrawal.workHadStarted,false);assert.equal(result.withdrawal.reviewRequired,false);f.p.now+=300000;f.o.now=f.p.now;assert.equal(f.o.reserve(r.id),null);assert.equal(f.store.fullVoucher(r.id).order.invoiceTask.state,'on_hold');
});

test('known credit shortage keeps public ordering available and announces the processing queue',()=>{
  const f=setup(true),now=Date.now(),properties=new Map([['ORDER_CONFIG',JSON.stringify(f.c)],['ORDER_MAIL_API_KEY','synthetic-mail-key'],['ORDER_QUEUE_LAST_OK',String(now)]]);
  const host=vm.createContext({console,JSON,Intl,Date,PortalError_:Error});new vm.Script(files.join('\n\n')).runInContext(host);
  host.core_=()=>f.p;host.orderConfig_=()=>clone(f.c);host.props_=()=>({getProperty:k=>properties.get(k)||null});
  assert.equal(vm.runInContext('orderCore_().ready()',host),true);properties.set('ORDER_CLAUDE_CREDIT_HOLD','true');assert.equal(vm.runInContext('orderCore_().ready()',host),true);assert.equal(vm.runInContext('orderCore_().catalog(false).processingDelayed',host),true);
  assert.equal(JSON.parse(properties.get('ORDER_CONFIG')).enabled,true);assert.equal(JSON.parse(properties.get('ORDER_CONFIG')).approvedPolicyHash,f.c.approvedPolicyHash);
  properties.delete('ORDER_CLAUDE_CREDIT_HOLD');assert.equal(vm.runInContext('orderCore_().ready()',host),true);
});

test('a known processing queue requires active customer acceptance and is preserved in the confirmation',()=>{
  const f=setup(true);f.c.processingDelayed=true;const r=draft(f);assert.equal(r.processingDelayed,true);assert.throws(()=>confirm(f,r));assert.equal(f.store.fullVoucher(r.id).order.acceptedAt,undefined);
  confirm(f,r,{...business,acknowledgeQueue:true});const v=f.store.fullVoucher(r.id);assert.equal(v.order.processingDelayedAtAcceptance,true);assert.equal(v.order.consents.acknowledgeQueue,true);
  ctx.queueRecord=v;const first=vm.runInContext('orderContractText_(queueRecord)',ctx);assert.match(first,/wachtrij uitdrukkelijk aanvaard/);
  f.c.processingDelayed=false;assert.equal(f.o.status({orderId:r.id,accessToken:r.accessToken}).processingDelayed,true);assert.equal(vm.runInContext('orderContractText_(queueRecord)',ctx),first);
});

test('a queue that appears after the summary cannot be silently accepted by a stale form',()=>{
  const f=setup(true),r=draft(f);assert.equal(r.processingDelayed,false);f.c.processingDelayed=true;assert.throws(()=>confirm(f,r));assert.equal(f.store.fullVoucher(r.id).order.invoiceTask,null);
});

test('direct checkout exposes the three confirmed audiences, three products and all nine fixed prices',()=>{
  const f=setupV2(),c=f.o.catalog(false);assert.equal(c.checkoutVersion,2);assert.equal(c.audiences.length,3);assert.equal(c.products.length,3);
  const expected={analyses:{startup_scaleup:50000,mkb:250000,enterprise:500000},blueprint:{startup_scaleup:150000,mkb:350000,enterprise:1250000},specialist:{startup_scaleup:150000,mkb:350000,enterprise:750000}};
  for(const p of c.products)for(const q of p.offers){assert.equal(q.netCents,expected[p.id][q.packageId]);assert.equal(q.grossCents,q.netCents+Math.round(q.netCents*.21));}
  assert.equal(c.deliveryWorkingDays,2);assert.equal(c.deliveryHours,48);
});

test('market analyses are one package containing all five requested analyses',()=>{
  const f=setupV2(),r=draftV2(f,{productId:'analyses',packageId:'enterprise',grossCents:1});assert.equal(r.offer.scope.length,5);assert.equal(r.offer.netCents,500000);assert.equal(r.offer.grossCents,605000);assert.ok(r.offer.scope.includes('Stakeholderanalyse'));assert.ok(r.offer.scope.includes('Algehele marktanalyse'));
});

test('every specialist subtype has the confirmed audience price and other modules require a concrete name',()=>{
  const f=setupV2();for(const moduleType of ['advice','scenarios','other']){const r=draftV2(f,{productId:'specialist',packageId:'enterprise',moduleType,moduleName:moduleType==='other'?'Marketingstrategie':null});assert.equal(r.offer.netCents,750000);assert.equal(r.offer.scope.length,1);}
  assert.throws(()=>draftV2(f,{productId:'specialist'}));assert.throws(()=>draftV2(f,{productId:'specialist',moduleType:'other',moduleName:' '}));assert.throws(()=>draftV2(f,{productId:'blueprint',moduleType:'advice'}));assert.throws(()=>draftV2(f,{productId:'forged'}));
});

test('the new route requires product selection and does not infer a legal customer type from audience or company',()=>{
  const f=setupV2();assert.throws(()=>draft(f));assert.throws(()=>draftV2(f,{productId:undefined}));
  for(const packageId of ['enterprise','mkb','startup_scaleup']){const r=draftV2(f,{packageId,invoice:{...invoice,customerType:'business'}});assert.equal(r.invoice.customerType,'unspecified');}
});

test('a repeated draft cannot switch product, module or audience under the same submission key',()=>{
  const f=setupV2(),key=cryptoAdapter.id('sub'),r=draftV2(f,{submissionKey:key});assert.equal(draftV2(f,{submissionKey:key}).id,r.id);
  assert.throws(()=>draftV2(f,{submissionKey:key,productId:'analyses'}));assert.throws(()=>draftV2(f,{submissionKey:key,packageId:'enterprise'}));
});

test('both requested checkboxes are mandatory and their exact declarations are recorded without invented consents',()=>{
  for(const key of ['termsAndCosts','directWaiver']){const f=setupV2(),r=draftV2(f);assert.throws(()=>confirmV2(f,r,{[key]:false}));assert.equal(f.store.fullVoucher(r.id).order.acceptedAt,undefined);}
  const f=setupV2(),r=draftV2(f);const result=confirmV2(f,r);const v=f.store.fullVoucher(r.id);assert.equal(v.order.consents.waiverRequested,true);assert.equal(v.order.consents.requestImmediate,true);assert.equal(v.order.consents.acknowledgeFullPerformance,false);assert.equal(v.order.consents.declarationTexts.directWaiver,'Ik wil dat Variana direct na indiening start met de uitvoering en doe daarom vrijwillig afstand van mijn wettelijk recht op herroeping.');assert.equal(result.startAfter,f.o.now);
  assert.equal(v.order.invoiceTask.amountCents,181500);assert.equal(v.order.invoiceTask.id,'inv_'+r.id);
});

test('new orders never require queue consent and activation follows the explicit owner switch',()=>{const f=setupV2();f.c.processingDelayed=true;f.c.approvedPolicyHash='old';const r=draftV2(f);assert.ok(!r.consentTexts.termsAndCosts.includes('wachtrij'));confirmV2(f,r);assert.equal(f.store.fullVoucher(r.id).order.consents.acknowledgeQueue,false);assert.equal(f.o.ready(),true);f.c.enabled=false;assert.equal(f.o.ready(),false);});

test('new confirmation and start emails agree on product, scope, price, two workdays and the exact customer declarations',()=>{
  const f=setupV2(),r=draftV2(f,{productId:'specialist',moduleType:'scenarios',packageId:'mkb'});confirmV2(f,r);mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,{status:201,data:{id:'sesn_newScope'}});const v=f.store.fullVoucher(r.id);
  ctx.newRecord=v;ctx.orderStatusUrl_=()=> 'https://example.test/status';const contract=vm.runInContext('orderContractText_(newRecord)',ctx),started=vm.runInContext("orderMailPayload_(newRecord,'started').text",ctx);
  for(const text of [contract,started]){assert.match(text,/Scenariovergelijker/);assert.match(text,/twee werkdagen/);assert.ok(text.includes('twee werkdagen'));assert.ok(!text.includes('24 uur'));}
  assert.match(contract,/€ 3.500,00 exclusief btw/);assert.ok(!contract.includes('€ 4.235,00'));assert.ok(!contract.includes('inclusief btw'));assert.ok(contract.includes(v.order.consents.declarationTexts.termsAndCosts));assert.ok(contract.includes(v.order.consents.declarationTexts.directWaiver));assert.ok(contract.includes(input.description));assert.ok(!contract.includes('eenmalige incasso'));
});

test('new research always requests the full blueprint, with chosen scope and the unchanged original question in separate text blocks',()=>{
  const f=setupV2(),r=draftV2(f,{productId:'analyses'});confirmV2(f,r);mail(f,r.id);const reserved=f.o.reserve(r.id),sent=[];
  const host=vm.createContext({console,Date,JSON,Intl,PortalError_:Error});new vm.Script(files.join('\n\n')).runInContext(host);host.core_=()=>f.p;host.lock_=fn=>fn();host.props_=()=>({deleteProperty:()=>{}});host.claude_=(m,path,payload)=>{sent.push(payload);return {status:201,data:{id:'sesn_selectedResearch'}};};host.reserved=reserved;vm.runInContext('startReserved_(reserved)',host);
  assert.equal(sent.length,1);assert.equal(sent[0].initial_events[0].content.length,2);assert.match(sent[0].initial_events[0].content[0].text,/Genereer altijd het volledige bedrijfsplan/);assert.match(sent[0].initial_events[0].content[0].text,/Genereer nu geen afzonderlijke specialistische module/);assert.match(sent[0].initial_events[0].content[0].text,/SWOT-analyse/);assert.equal(sent[0].initial_events[0].content[1].text,input.description);assert.equal(f.store.fullVoucher(r.id).description,input.description);assert.equal(sent[0].metadata.portal_request_id,reserved.voucher.case.id);
});

test('new direct orders retain withdrawal registration without treating a checkbox as proof of full performance',()=>{
  const f=setupV2(),r=draftV2(f);confirmV2(f,r);const w=f.o.withdraw({orderId:r.id,accessToken:r.accessToken});assert.ok(w.withdrawal);assert.equal(f.o.reserve(r.id),null);assert.equal(f.store.fullVoucher(r.id).order.invoiceTask.state,'on_hold');
});

test('existing accepted orders retain their original price, deadline, declarations and immutable mail text after the upgrade',()=>{
  const f=setup(true),r=draft(f);confirm(f,r);ctx.existingRecord=f.store.fullVoucher(r.id);const before=vm.runInContext('orderContractText_(existingRecord)',ctx);
  f.c.checkoutVersion=2;f.c.deliveryHours=48;f.c.deliveryWorkingDays=2;ctx.existingRecord=f.store.fullVoucher(r.id);assert.equal(vm.runInContext('orderContractText_(existingRecord)',ctx),before);assert.equal(ctx.existingRecord.order.offer.deliveryHours,24);
});

test('upgrading saved checkout configuration preserves secrets and requires the new policy approval',()=>{
  const f=setup(true),upgrade=vm.runInContext('upgradeCheckoutConfig_',ctx),next=upgrade(clone(f.c));assert.equal(next.enabled,true);assert.equal(next.checkoutVersion,2);assert.equal(next.deliveryWorkingDays,2);assert.equal(next.merchant.email,f.c.merchant.email);assert.equal(next.approvedPolicyHash,f.c.approvedPolicyHash);assert.equal(new Orders(f.p,next).ready(),true);
});

test('the exact declarations shown in the summary survive a queue clearing before acceptance',()=>{
  const f=setupV2();f.c.processingDelayed=true;const r=draftV2(f);assert.ok(!r.consentTexts.termsAndCosts.includes('wachtrij'));f.c.processingDelayed=false;
  confirmV2(f,r,{acknowledgeQueue:true});const v=f.store.fullVoucher(r.id);assert.equal(v.order.consents.declarationTexts.termsAndCosts,r.consentTexts.termsAndCosts);assert.equal(v.order.consents.declarationTexts.directWaiver,r.consentTexts.directWaiver);assert.equal(v.order.consents.acknowledgeQueue,false);
});

test('every accepted new order queues one internal notification, never a draft or an acceptance replay',()=>{
  for(const productId of ['analyses','blueprint','specialist']){
    const f=setupV2(),r=draftV2(f,{productId,moduleType:productId==='specialist'?'advice':null});
    assert.equal(f.store.fullVoucher(r.id).order.outbox.length,0);confirmV2(f,r);confirmV2(f,r);
    const v=f.store.fullVoucher(r.id),e=v.order.outbox.filter(x=>x.type==='internal_order');
    assert.equal(e.length,1);assert.equal(e[0].key,r.id+':internal_order');assert.equal(e[0].state,'queued');
    ctx.teamRecord=v;const payload=vm.runInContext("orderMailPayload_(teamRecord,'internal_order')",ctx);
    assert.deepEqual(Array.from(payload.to),['info@variana.nl']);assert.equal(payload.from,'Variana <randy@variana.nl>');
    assert.equal(payload.subject,productId==='specialist'?'Specialistische module besteld':productId==='analyses'?'Marktanalyses besteld':'Bedrijfsplan / blauwdruk besteld');
    assert.equal(v.order.invoiceTask.amountCents,v.order.offer.grossCents);
  }
});

test('the internal mail includes every entered field, selection and exact declaration without exposing the internal workflow to customers',()=>{
  const f=setupV2(),details={...invoice,customerType:undefined,kvk:'12345678',vatId:'NL123456789B01'},r=draftV2(f,{productId:'specialist',moduleType:'other',moduleName:'Capaciteitsanalyse',packageId:'enterprise',invoice:details});
  confirmV2(f,r);ctx.teamRecord=f.store.fullVoucher(r.id);ctx.orderStatusUrl_=()=> 'https://example.test/status';
  const internal=vm.runInContext("orderMailPayload_(teamRecord,'internal_order')",ctx),customer=vm.runInContext("orderMailPayload_(teamRecord,'confirmation')",ctx);
  for(const key of ['name','email','company','kvk','vatId','street','postalCode','city','country'])assert.ok(internal.text.includes(details[key]),key);
  for(const value of [input.title,input.description,'Enterprise','Capaciteitsanalyse','€ 7.500,00 exclusief btw','Nederlandse btw-behandeling (21%): bevestigd',ctx.teamRecord.order.consents.declarationTexts.termsAndCosts,ctx.teamRecord.order.consents.declarationTexts.directWaiver])assert.ok(internal.text.includes(value),value);
  assert.ok(internal.text.includes('handmatig'));assert.ok(!customer.text.includes('handmatig'));assert.ok(!customer.text.includes('INTERNE UITVOERING'));assert.ok(!customer.text.includes('€ 9.075,00'));
});

test('internal mail retry keeps its exact payload and key after a start, configuration changes and withdrawal',()=>{
  const f=setupV2(),r=draftV2(f,{productId:'specialist',moduleType:'scenarios'});confirmV2(f,r);ctx.teamRecord=f.store.fullVoucher(r.id);
  const first=vm.runInContext("orderMailPayload_(teamRecord,'internal_order')",ctx),claim=f.o.mailClaim(r.id,'internal_order');
  assert.equal(f.o.mailClaim(r.id,'internal_order'),null);f.o.mailFinish(r.id,'internal_order',{accepted:false});
  mail(f,r.id);f.o.reserve(r.id);f.p.finish(r.id,{status:201,data:{id:'sesn_internalStable'}});f.o.sync(r.id);f.c.merchant.name='Changed';f.c.mailFrom='Changed <changed@example.test>';f.o.withdraw({orderId:r.id,accessToken:r.accessToken});
  f.o.now+=120001;const retry=f.o.mailClaim(r.id,'internal_order');assert.equal(retry.event.key,claim.event.key);ctx.teamRecord=f.store.fullVoucher(r.id);
  assert.equal(JSON.stringify(vm.runInContext("orderMailPayload_(teamRecord,'internal_order')",ctx)),JSON.stringify(first));f.o.mailFinish(r.id,'internal_order',{accepted:true,id:'mail-team'});assert.equal(f.o.mailClaim(r.id,'internal_order'),null);
});

test('the shared job recovers an internal mail failure without repeating the customer mail or a Claude start',()=>{
  const f=setupV2(false),r=draftV2(f,{productId:'specialist',moduleType:'advice'});confirmV2(f,r);const attempts=[];
  const host=vm.createContext({console,Date,JSON,Intl,PortalError_:Error});new vm.Script(files.join('\n\n')).runInContext(host);
  host.orderCore_=()=>f.o;host.core_=()=>f.p;host.lock_=fn=>fn();host.claude_=()=>{throw Error('NO REAL START');};
  host.sendOrderMail_=claim=>{attempts.push(claim.event.type);return claim.event.type==='internal_order'&&attempts.filter(t=>t==='internal_order').length===1?{accepted:false}:{accepted:true,id:'mail-'+claim.event.type};};
  vm.runInContext('processOneOrder_("'+r.id+'")',host);assert.equal(f.store.fullVoucher(r.id).state,'started');assert.equal(f.store.fullVoucher(r.id).order.outbox.find(e=>e.type==='internal_order').state,'uncertain');
  f.o.now+=120001;f.p.now=f.o.now;vm.runInContext('processInvoiceQueue_()',host);
  assert.equal(f.store.fullVoucher(r.id).order.outbox.find(e=>e.type==='internal_order').state,'accepted');assert.deepEqual(attempts,['confirmation','internal_order','started','internal_order']);assert.equal(f.vouchers.length,1);
});

test('preview internal notifications never call the real mail provider and a maximum-length question is not duplicated into metadata',()=>{
  const f=setupV2(false),description='x'.repeat(50000),r=draftV2(f,{input:{...input,description}});confirmV2(f,r);const claim=f.o.mailClaim(r.id,'internal_order');
  const host=vm.createContext({console,Date,JSON,Intl,UrlFetchApp:{fetch:()=>{throw Error('REAL MAIL FORBIDDEN');}}});new vm.Script(files.join('\n\n')).runInContext(host);host.claim=claim;
  assert.equal(vm.runInContext('sendOrderMail_(claim)',host).accepted,true);
  const v=f.store.fullVoucher(r.id),{description:original,...metadata}=v;assert.equal(original.length,50000);assert.ok(JSON.stringify(metadata).length<50000);ctx.teamRecord=v;assert.ok(vm.runInContext("orderMailPayload_(teamRecord,'internal_order').text",ctx).includes(description));
});

test('already accepted v2 confirmation emails remain byte-identical with their original gross price and no retrospective internal event',()=>{
  const f=setupV2(),r=draftV2(f);confirmV2(f,r);const v=f.store.fullVoucher(r.id);delete v.order.priceDisplay;delete v.order.internalNotification;v.order.outbox=v.order.outbox.filter(e=>e.type!=='internal_order');
  v.order.consents.declarationTexts.termsAndCosts=v.order.consents.declarationTexts.termsAndCosts.replace('€ 1.500,00 exclusief btw','€ 1.815,00 inclusief btw');f.store.saveVoucher(v);ctx.teamRecord=v;
  const before=vm.runInContext('orderContractText_(teamRecord)',ctx);assert.match(before,/€ 1.815,00 inclusief btw/);confirmV2(f,r);assert.equal(f.store.fullVoucher(r.id).order.outbox.some(e=>e.type==='internal_order'),false);ctx.teamRecord=f.store.fullVoucher(r.id);assert.equal(vm.runInContext('orderContractText_(teamRecord)',ctx),before);
});

test('an accepted specialist order awaiting its first start uses the blueprint directive even when its old context requested only a specialist result',()=>{
  const f=setupV2(),r=draftV2(f,{productId:'specialist',moduleType:'scenarios'});confirmV2(f,r);mail(f,r.id);const v=f.store.fullVoucher(r.id);v.order.researchContext='OLD — generate only a specialist module';f.store.saveVoucher(v);const reserved=f.o.reserve(r.id),sent=[];
  const host=vm.createContext({console,Date,JSON,Intl,PortalError_:Error});new vm.Script(files.join('\n\n')).runInContext(host);host.core_=()=>f.p;host.lock_=fn=>fn();host.props_=()=>({deleteProperty:()=>{}});host.claude_=(m,path,payload)=>{sent.push(payload);return {status:201,data:{id:'sesn_blueprintOnly'}};};host.reserved=reserved;vm.runInContext('startReserved_(reserved)',host);
  const blocks=sent[0].initial_events[0].content;assert.match(blocks[0].text,/Genereer altijd het volledige bedrijfsplan/);assert.match(blocks[0].text,/Scenariovergelijker/);assert.ok(!blocks[0].text.includes('OLD'));assert.equal(blocks[1].text,input.description);
  host.reserved=f.o.reserve(r.id);vm.runInContext('startReserved_(reserved)',host);assert.equal(sent.length,1);
});

test('checkout reveals the net price only inside the final terms and payment checkbox while receipts and invoice VAT remain correct',async()=>{
  const f=setupV2(),catalog=f.o.catalog(false),r=draftV2(f,{productId:'specialist',moduleType:'scenarios',packageId:'mkb'});confirmV2(f,r);
  let output='';const ui=vm.createContext({console,Date,JSON,Intl,uid:()=> 'synthetic',home:()=>{},admin:()=>{},document:{addEventListener:()=>{},querySelector:()=>null},html:s=>output=s,esc:s=>String(s),field:()=>'',checkField:(name,text)=>'<label>'+text+'</label>',orderCatalog:catalog});
  const source=(await readFile(new URL('OrderUI.js',import.meta.url),'utf8')).replace('/* CHECKOUT_UI */',await readFile(new URL('CheckoutUI.js',import.meta.url),'utf8'));new vm.Script(source).runInContext(ui);ui.catalog=catalog;ui.record=r;ui.details={description:input.description};
  vm.runInContext('orderCatalog=catalog;checkoutChoice={packageId:"mkb",productId:"specialist",moduleType:null};orderInput=details;orderProducts()',ui);
  assert.ok(!output.includes('€'));assert.ok(output.includes('Marktanalyses'));assert.ok(output.includes('Bedrijfsplan / blauwdruk'));
  vm.runInContext('checkoutChoice.moduleType="scenarios";orderInput=null;orderDetails()',ui);assert.ok(!output.includes('€'));
  vm.runInContext('orderConceptInput=details;orderSummary(record)',ui);
  const [summary,acceptance]=output.split('<h2>Klaar om te starten?</h2>');assert.ok(!summary.includes('€'));
  const priceCheckbox=acceptance.match(/<label[^>]*><input type="checkbox" name="termsAndCosts" required>([\s\S]*?)<\/label>/);assert.ok(priceCheckbox);assert.ok(priceCheckbox[1].includes('Algemene voorwaarden'));
  assert.ok(priceCheckbox[1].replace(/<[^>]*>/g,'').includes('Ik ben mij ervan bewust dat ik een dienst ter waarde van € 3.500,00 exclusief btw afneem en ga akkoord met het betalen hiervan.'),priceCheckbox[1]);
  assert.equal((output.match(/€/g)||[]).length,1);assert.ok(output.includes('Start '+r.offer.product));assert.ok(output.includes('<small class="order-submit-obligation">met betalingsverplichting</small>'));assert.ok(output.includes('De uitvoering start direct.'));assert.ok(!output.includes('inclusief btw'));assert.ok(!output.includes('€ 735,00'));
  ui.record=f.o.status({orderId:r.id,accessToken:r.accessToken});await vm.runInContext('orderReceipt(record)',ui);assert.ok(output.includes('€ 3.500,00 exclusief btw'));assert.ok(!output.includes('€ 4.235,00'));
  const v=f.store.fullVoucher(r.id);assert.equal(v.order.offer.vatCents,73500);assert.equal(v.order.invoiceTask.amountCents,423500);assert.match(v.order.consents.declarationTexts.termsAndCosts,/€ 3.500,00 exclusief btw/);
});

test('new orders use the fixed VAT calculation without requesting or inventing a customer VAT declaration',()=>{
  const f=setupV2(),r=draftV2(f);assert.equal(r.invoice.standardVat,true);assert.equal(r.invoice.standardVatDeclared,false);assert.equal(r.offer.vatCents,31500);confirmV2(f,r);ctx.vatRecord=f.store.fullVoucher(r.id);
  const internal=vm.runInContext("orderMailPayload_(vatRecord,'internal_order')",ctx);assert.match(internal.text,/Btw-behandeling: 21% \(systeeminstelling; geen afzonderlijk klantakkoord gevraagd\)/);assert.ok(!internal.text.includes('Nederlandse btw-behandeling (21%): bevestigd'));
  assert.throws(()=>draftV2(f,{invoice:{...invoice,standardVat:false}}));assert.throws(()=>draftV2(f,{invoice:{...invoice,country:'BE'}}));
  const old=setup();assert.throws(()=>draft(old,{invoice:{...invoice,standardVat:undefined}}));
});

test('concept-first browser flow sends the exact earlier question with the later invoice fields and creates only an unaccepted draft',async()=>{
  const f=setupV2(false),handlers={},calls=[],clock={description:input.description,title:'  Productnaam exact  '};let output='';
  class FormDataFixture{constructor(form){this.values=form.values;}[Symbol.iterator](){return Object.entries(this.values)[Symbol.iterator]();}get(k){return this.values[k]??null;}has(k){return Object.hasOwn(this.values,k);}}
  const ui=vm.createContext({console,Date,JSON,Intl,FormData:FormDataFixture,portalLanguage:()=>'nl',uid:cryptoAdapter.id,home:()=>{},admin:()=>{},browser,token:f.admin,save:()=>{},google:{script:{history:{replace:()=>{}}}},message:()=>{},document:{addEventListener:(type,fn)=>{(handlers[type]??=[]).push(fn);},querySelector:()=>null},html:s=>output=s,esc:s=>String(s),field:(name,label,type,attrs)=>'<label>'+label+'<input name="'+name+'" '+attrs+' required></label>',api:async payload=>{calls.push(payload);assert.equal(payload.action,'orderDraft');return f.o.draft(payload);}});
  const source=(await readFile(new URL('OrderUI.js',import.meta.url),'utf8')).replace('/* CHECKOUT_UI */',await readFile(new URL('CheckoutUI.js',import.meta.url),'utf8'));new vm.Script(source).runInContext(ui);ui.catalog=f.o.catalog(true,f.admin);vm.runInContext('orderCatalog=catalog;orderPreview=true;checkoutChoice={packageId:"mkb"}',ui);
  async function submit(action,values){const button={disabled:false,isConnected:false},form={dataset:{orderForm:action},values,querySelector:()=>button};await handlers.submit[0]({target:form,preventDefault:()=>{}});}
  await submit('product',{productId:'blueprint'});assert.ok(output.includes('Beschrijf uitsluitend het product of de dienst'));assert.ok(output.includes('data-order-form="concept"'));assert.ok(!output.includes('Naam contactpersoon'));
  await submit('concept',clock);assert.ok(output.includes('data-order-form="draft"'));assert.ok(output.includes('Je naam'));assert.ok(!output.includes('textarea'));assert.ok(!output.includes('Factuurland:'));assert.ok(!output.includes('name="standardVat"'));assert.equal(calls.length,0);
  await submit('draft',{...invoice,standardVat:undefined});assert.equal(calls.length,1);assert.equal(calls[0].input.title,clock.title);assert.equal(calls[0].input.description,clock.description);assert.equal(calls[0].invoice.name,invoice.name);assert.equal(calls[0].invoice.standardVat,undefined);assert.ok(output.includes(clock.description));assert.equal(f.vouchers.length,1);assert.equal(f.vouchers[0].order.acceptedAt,undefined);assert.equal(f.vouchers[0].order.outbox.length,0);
  ui.intake=clock;vm.runInContext('orderConceptInput=intake;checkoutChoice.productId="analyses";orderConcept()',ui);assert.ok(output.includes('doelgroepen, behoeften, problemen en oplossingen, het team'));
  vm.runInContext('checkoutChoice.productId="specialist";orderConcept()',ui);assert.ok(output.includes('Je concrete vraag'));assert.ok(output.includes('zo veel mogelijk informatie over je situatie'));
});

test('all nine English purchases retain the exact displayed policy, declarations and unchanged original input',()=>{
  for(const packageId of ['startup_scaleup','mkb','enterprise'])for(const productId of ['analyses','blueprint','specialist']){
    const f=setupV2(),r=draftV2(f,{packageId,productId,...(productId==='specialist'?{moduleType:'other',moduleName:'Specifieke vraag'}:{})});
    const accepted=f.o.confirm({orderId:r.id,accessToken:r.accessToken,policyHash:r.policy.hash,token:f.admin,consents:{termsAndCosts:true,directWaiver:true},language:'en',translationVersion:'variana-en-1'});
    const saved=f.store.fullVoucher(r.id),o=saved.order;
    assert.equal(o.language,'en');assert.equal(o.localeVersion,1);
    assert.equal(o.policy.hash,r.policy.hash);assert.equal(o.policy.version,r.policy.version);
    assert.equal(o.policy.terms,english(r.policy.terms));assert.equal(o.policy.privacy,english(r.policy.privacy));
    assert.equal(o.consents.declarationTexts.termsAndCosts,english(r.consentTexts.termsAndCosts));
    assert.equal(o.consents.declarationTexts.directWaiver,english(r.consentTexts.directWaiver));
    assert.equal(o.offerText.product,english(r.offer.product));assert.equal(o.offerText.targetGroup,english(r.offer.targetGroup));
    assert.equal(o.offer.netCents,r.offer.netCents);assert.equal(o.offer.grossCents,r.offer.grossCents);
    assert.equal(saved.description,input.description);assert.equal(o.input.title,input.title);
    assert.equal(accepted.acceptedAt,f.o.now);assert.equal(o.invoiceTask.amountCents,r.offer.grossCents);
    assert.equal(o.outbox.filter(e=>e.type==='confirmation').length,1);assert.equal(o.outbox.filter(e=>e.type==='internal_order').length,1);
    const contract=ctx.orderContractText_(saved);assert.ok(contract.startsWith('VARIANA ORDER CONFIRMATION'));assert.ok(contract.includes(input.description));assert.ok(contract.includes(o.policy.terms));
    const metadata=clone(saved);delete metadata.description;assert.ok(JSON.stringify(metadata).length<45000,'English snapshot must fit the existing metadata limit');
  }
});

test('an outdated English summary is rejected before recording consent or changing the order',()=>{
  const f=setupV2(),r=draftV2(f),before=JSON.stringify(f.store.fullVoucher(r.id));
  for(const translationVersion of [undefined,'older-version'])assert.throws(()=>f.o.confirm({orderId:r.id,accessToken:r.accessToken,policyHash:r.policy.hash,consents:{termsAndCosts:true,directWaiver:true},language:'en',translationVersion}),/oudere vertaling/);
  assert.equal(JSON.stringify(f.store.fullVoucher(r.id)),before);
});

test('English mail and confirmation text remain stable after acceptance; a language switch never rewrites an existing Dutch order',()=>{
  const f=setupV2(),r=draftV2(f);confirmV2(f,r);const original=f.store.fullVoucher(r.id),dutch=ctx.orderContractText_(original);
  f.o.confirm({orderId:r.id,accessToken:r.accessToken,language:'en',translationVersion:'variana-en-1'});
  assert.equal(ctx.orderContractText_(f.store.fullVoucher(r.id)),dutch);assert.equal(f.store.fullVoucher(r.id).order.language,undefined);
  const s=draftV2(f);f.o.confirm({orderId:s.id,accessToken:s.accessToken,policyHash:s.policy.hash,consents:{termsAndCosts:true,directWaiver:true},language:'en',translationVersion:'variana-en-1'});
  const saved=f.store.fullVoucher(s.id),host=vm.createContext({console,Date,JSON,Intl});new vm.Script(files.join('\n\n')).runInContext(host);host.ScriptApp={getService:()=>({getUrl:()=> 'https://script.google.com/macros/s/test/exec'})};host.orderCore_=()=>f.o;
  const mailBefore=JSON.stringify(host.orderMailPayload_(saved,'confirmation'));
  const originalEnglishDocuments=host.varianaPolicyDocumentsEn_;
  try{
    host.varianaPolicyDocumentsEn_=()=>({terms:'future translation',privacy:'future translation'});f.c.merchant.name='Changed later';
    assert.equal(JSON.stringify(host.orderMailPayload_(f.store.fullVoucher(s.id),'confirmation')),mailBefore);
  }finally{host.varianaPolicyDocumentsEn_=originalEnglishDocuments;}
  const mail=JSON.parse(mailBefore);assert.match(mail.subject,/order confirmation/);assert.ok(mail.text.includes('?lang=en#order='));assert.ok(mail.text.includes(input.description));
  assert.equal(mail.to[0],invoice.email);assert.ok(!mail.text.includes('INTERNE UITVOERING'));
  saved.case={id:'VAR-local-test',startedAt:f.o.now};assert.match(host.orderMailPayload_(saved,'started').subject,/case started/);
  saved.order.withdrawal={reference:'W-local-test',receivedAt:f.o.now,reviewRequired:false};assert.match(host.orderMailPayload_(saved,'withdrawal').text,/We have received your withdrawal request/);
});
