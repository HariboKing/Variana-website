// Domain logic: no network or Apps Script dependencies. All mutations run under the shared lock.
function nlDate_(time) {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(time));
  const v = Object.fromEntries(parts.map(p=>[p.type,p.value]));
  return v.year+'-'+v.month+'-'+v.day;
}
function dayPlus_(day, n) { const d=new Date(day+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); }
function easter_(y) {
  const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),month=Math.floor((h+l-7*m+114)/31),day=(h+l-7*m+114)%31+1;
  return new Date(Date.UTC(y,month-1,day,12)).toISOString().slice(0,10);
}
function nlClosedDay_(day) {
  const y=Number(day.slice(0,4)),dow=new Date(day+'T12:00:00Z').getUTCDay(),e=easter_(y),king=y+'-04-27';
  return [0,6].includes(dow)||[y+'-01-01',y+'-05-05',y+'-12-25',y+'-12-26',new Date(king+'T12:00:00Z').getUTCDay()===0?y+'-04-26':king,dayPlus_(e,-2),dayPlus_(e,1),dayPlus_(e,39),dayPlus_(e,50)].includes(day);
}
function nlMidnight_(day) {
  const base=Date.parse(day+'T00:00:00Z'),y=Number(day.slice(0,4));
  const lastSunday=month=>{const d=new Date(Date.UTC(y,month+1,0,1)); d.setUTCDate(d.getUTCDate()-d.getUTCDay()); return d.getTime();};
  const guess=base-3600000,summer=guess>=lastSunday(2)&&guess<lastSunday(9);
  return base-(summer?7200000:3600000);
}
function withdrawalEnd_(acceptedAt) {
  let day=dayPlus_(nlDate_(acceptedAt),14);
  while(nlClosedDay_(day))day=dayPlus_(day,1);
  return nlMidnight_(dayPlus_(day,1)); // exclusive end: midnight after the final permissible day
}

class OrderCore_ {
  constructor(portal, config) { this.p=portal; this.s=portal.s; this.c=config; this.now=portal.now; }
  fail(text) { this.p.fail(text); }
  policy() { const policy=orderPolicy_(this.c); return Object.assign(policy,{hash:this.p.hash('order-policy',JSON.stringify(policy))}); }
  ready() {
    const m=this.c.merchant||{};
    return (this.c.checkoutVersion===2||this.p.c.live===true)&&this.c.enabled===true&&this.c.mode==='live'&&m.confirmed===true&&/^NL\d{9}B\d{2}$/.test(m.vat||'')&&!!m.name&&!!m.address&&/^\d{8}$/.test(m.kvk||'')&&(this.c.checkoutVersion===2||this.p.eq(this.c.approvedPolicyHash,this.policy().hash));
  }
  access(preview, token) {
    if(preview===true){this.p.actor(token,true);return 'test';}
    if(!this.ready())this.fail('Direct bestellen is nog niet beschikbaar. Je kunt je bestaande toegangscode gebruiken of contact opnemen met Variana.');
    return 'live';
  }
  catalog(preview,token) {
    if(this.c.checkoutVersion===2)return checkoutCatalog_(this,preview,token);
    const mode=this.access(preview,token),policy=this.policy();
    return {mode,merchant:this.c.merchant,deliveryHours:this.c.deliveryHours,paymentTermDays:this.c.paymentTermDays,processingDelayed:this.c.processingDelayed===true,policy,packages:this.c.packages.map(p=>this.offer(p.id))};
  }
  offer(packageId,productId,moduleType,moduleName) {
    if(this.c.checkoutVersion===2)return checkoutOffer_(this,packageId,productId,moduleType,moduleName);
    const p=this.c.packages.find(x=>x.id===packageId);
    if(!p||!Number.isSafeInteger(p.netCents)||p.netCents<=0||p.netCents>20000000)this.fail('Kies een geldige doelgroep.');
    const vatCents=Math.round(p.netCents*21/100);
    return {packageId:p.id,targetGroup:p.name,product:'Bedrijfsplan / blauwdruk',netCents:p.netCents,vatCents,grossCents:p.netCents+vatCents,currency:'EUR',vatRate:21,deliveryHours:this.c.deliveryHours,paymentTermDays:this.c.paymentTermDays};
  }
  invoice(data) {
    const newFlow=this.c.checkoutVersion===2;
    if(!newFlow&&!['business','consumer'].includes(data.customerType))this.fail('Kies of je zakelijk of als particulier bestelt.');
    if(data.country!=='NL'||(!newFlow&&data.standardVat!==true)||(newFlow&&![undefined,true].includes(data.standardVat)))this.fail('Voor een buitenlands factuuradres of een afwijkende btw-behandeling: vraag Variana om een persoonlijke offerte.');
    const b=(v,n,label,required=true)=>this.p.bounded(v,n,label,required).trim();
    const result={customerType:newFlow?'unspecified':data.customerType,name:b(data.name,120,'de factuurnaam'),email:this.p.email(data.email),company:b(data.company,200,'de bedrijfsnaam',!newFlow&&data.customerType==='business'),kvk:b(data.kvk,8,'het KvK-nummer',false),vatId:b(data.vatId,20,'het btw-id',false),street:b(data.street,200,'straat en huisnummer'),postalCode:b(data.postalCode,7,'de postcode').toUpperCase(),city:b(data.city,120,'de plaats'),country:'NL',standardVat:true};
    if(newFlow)result.standardVatDeclared=data.standardVat===true;
    if(result.kvk&&!/^\d{8}$/.test(result.kvk))this.fail('Het optionele KvK-nummer bestaat uit acht cijfers.');
    if(!/^[1-9]\d{3}\s?[A-Z]{2}$/.test(result.postalCode))this.fail('Controleer de Nederlandse postcode.');
    return result;
  }
  all() { return this.s.vouchers().filter(v=>v.source==='internet'); }
  find(id) { this.p.id(id,'ord'); const v=this.all().find(x=>x.id===id); if(!v)this.fail('Deze bestelling is niet beschikbaar.'); return v; }
  accessToken(v) { return this.p.hash('order-access',v.id+':'+v.order.browserHash); }
  authorized(id,secret) {
    const v=this.find(id);
    if(!/^[a-f0-9]{64}$/.test(secret||'')||!this.p.eq(v.order.accessHash,this.p.hash('order-access-token',secret)))this.fail('Deze bestelling is niet beschikbaar.');
    return v;
  }
  draft(data) {
    const mode=this.access(data.preview,data.token),browserHash=this.p.browser(data.browser);
    if(this.c.checkoutVersion===2&&data.checkoutVersion!==2)this.fail('De afneemroute is vernieuwd. Ververs de pagina en kies je doelgroep en uitwerking.');
    this.p.id(data.submissionKey,'sub');
    if(data.website)this.fail('Deze aanvraag is niet beschikbaar.');
    const invoice=this.invoice(data.invoice||{}),input=this.p.input(data.input||{}),offer=this.offer(data.packageId,data.productId,data.moduleType,data.moduleName),policy=this.policy();
    if(input.customerEmail!==invoice.email)this.fail('Gebruik hetzelfde e-mailadres voor de casus en de factuur.');
    const payload={invoice,input,packageId:data.packageId};
    if(this.c.checkoutVersion===2)Object.assign(payload,{productId:offer.productId,moduleType:offer.moduleType,moduleName:offer.moduleName});
    const payloadHash=this.p.hash('order-draft',JSON.stringify(payload));
    const old=this.all().find(v=>v.issueId===data.submissionKey);
    if(old){if(old.order.mode!==mode||!this.p.eq(old.order.browserHash,browserHash)||!this.p.eq(old.order.payloadHash,payloadHash))this.fail('Deze bestelsessie bevat al andere gegevens. Begin een nieuwe bestelsessie.');return this.view(old,true);}
    if(this.all().filter(v=>v.order.mode===mode&&v.createdAt>this.now-3600000).length>=40)this.fail('Er zijn veel bestelsessies. Neem contact op met Variana.');
    const v={id:this.p.k.id('ord'),source:'internet',sellerId:null,issueId:data.submissionKey,codeHash:null,state:'draft',createdAt:this.now,claimHash:null,claimUntil:0,case:null,description:input.description,order:{checkoutVersion:this.c.checkoutVersion===2?2:1,mode,browserHash,payloadHash,expiresAt:this.now+1800000,offer,invoice,input:{...input,description:undefined},policy,outbox:[],invoiceTask:null}};
    if(v.order.checkoutVersion===2){v.order.priceDisplay='net';v.order.researchContext=checkoutResearchContext_(offer);v.order.processingDelayedAtQuote=this.c.processingDelayed===true;v.order.declarationTexts=checkoutConsentTexts_(offer,v.order.processingDelayedAtQuote);}
    v.order.accessHash=this.p.hash('order-access-token',this.accessToken(v));
    this.s.saveVoucher(v);
    const saved=this.s.fullVoucher(v.id);
    if(!saved||saved.description!==input.description||saved.order.payloadHash!==payloadHash)throw Error('order_draft_verification_failed');
    return this.view(saved,true);
  }
  event(v,type) { if(!v.order.outbox.some(x=>x.type===type))v.order.outbox.push({type,key:v.id+':'+type,state:'queued',createdAt:this.now}); }
  confirm(data) {
    let v=this.authorized(data.orderId,data.accessToken),o=v.order;
    if(o.adminCancellation)return this.view(v);
    if(o.acceptedAt)return this.view(v);
    if(o.mode==='test')this.p.actor(data.token,true);else this.access(false);
    if(v.state!=='draft'||o.expiresAt<=this.now||!this.p.eq(data.policyHash,o.policy.hash)||!this.p.eq(o.policy.hash,this.policy().hash))this.fail('De samenvatting is verlopen of aangepast. Controleer een nieuwe samenvatting.');
    const a=data.consents||{},consumer=o.invoice.customerType!=='business',newFlow=o.checkoutVersion===2;
    if(newFlow&&data.language==='en'&&data.translationVersion!==PORTAL_TRANSLATION_VERSION_)this.fail('Deze samenvatting is in een oudere vertaling geopend. Vernieuw de pagina en controleer je aanvraag opnieuw.');
    if(newFlow){if(a.termsAndCosts!==true||a.directWaiver!==true)this.fail('Vink beide verklaringen over voorwaarden, kosten, directe uitvoering en afstand van herroeping actief aan.');}
    else if(a.terms!==true||a.obligation!==true)this.fail('Ga actief akkoord met de voorwaarden en de betalingsverplichting.');
    if(!newFlow&&this.c.processingDelayed===true&&a.acknowledgeQueue!==true)this.fail('De verwerking heeft nu een wachtrij. Controleer je bestelling opnieuw en bevestig dat de uitvoering wacht tot verwerking beschikbaar is.');
    if(!newFlow&&!consumer&&(a.authority!==true||a.businessDirect!==true))this.fail('Bevestig je bevoegdheid en de definitieve opdracht tot directe uitvoering.');
    if(!newFlow&&consumer&&!['immediate','deferred'].includes(a.startChoice))this.fail('Kies wanneer de uitvoering mag beginnen.');
    if(!newFlow&&consumer&&a.startChoice==='immediate'&&(a.requestImmediate!==true||a.acknowledgeCosts!==true||a.acknowledgeFullPerformance!==true))this.fail('Bevestig het verzoek om direct te starten, de informatie over evenredige kosten en het vervallen van het herroepingsrecht na volledige uitvoering.');
    if(o.mode==='live'&&this.all().filter(x=>x.order.mode==='live'&&x.order.acceptedAt&&nlDate_(x.order.acceptedAt)===nlDate_(this.now)).length>=this.c.dailyLimit)this.fail('Er worden vandaag geen nieuwe online opdrachten aangenomen. Neem contact op met Variana. Er is nog geen bestelling geplaatst.');
    v=this.s.fullVoucher(v.id); o=v.order;
    o.acceptedAt=this.now;
    o.processingDelayedAtAcceptance=this.c.processingDelayed===true;
    o.sender=this.c.mailFrom;
    o.consents={terms:true,obligation:true,authority:!consumer&&a.authority===true,businessDirect:!consumer&&a.businessDirect===true,startChoice:consumer?a.startChoice:'immediate',requestImmediate:consumer&&a.startChoice==='immediate'&&a.requestImmediate===true,acknowledgeCosts:consumer&&a.startChoice==='immediate'&&a.acknowledgeCosts===true,acknowledgeFullPerformance:consumer&&a.startChoice==='immediate'&&a.acknowledgeFullPerformance===true};
    if(newFlow)o.consents={terms:true,obligation:true,termsAndCosts:true,directWaiver:true,startChoice:'immediate',requestImmediate:true,acknowledgeCosts:true,waiverRequested:true,acknowledgeFullPerformance:false,declarationTexts:o.declarationTexts||checkoutConsentTexts_(o.offer,o.processingDelayedAtAcceptance)};
    if(newFlow&&data.language==='en')acceptEnglishOrder_(o);
    o.withdrawalEnd=consumer?withdrawalEnd_(this.now):null;
    o.startAfter=!newFlow&&consumer&&a.startChoice==='deferred'?o.withdrawalEnd:this.now;
    o.invoiceTask={id:'inv_'+v.id,state:o.mode==='test'?'test':'to_invoice',createdAt:this.now,amountCents:o.offer.grossCents,invoiceNumber:null};
    o.consents.acknowledgeQueue=o.processingDelayedAtAcceptance&&a.acknowledgeQueue===true;
    if(newFlow)o.consents.acknowledgeQueue=false;
    v.state='order_confirmed'; this.event(v,'confirmation');
    if(newFlow){o.internalNotification={version:1,recipient:'info@variana.nl',subject:o.offer.productId==='specialist'?'Specialistische module besteld':o.offer.productId==='analyses'?'Marktanalyses besteld':'Bedrijfsplan / blauwdruk besteld'};this.event(v,'internal_order');}
    this.s.saveVoucher(v);
    const saved=this.s.fullVoucher(v.id);
    if(!saved||saved.order.acceptedAt!==this.now||saved.description!==v.description)throw Error('order_acceptance_verification_failed');
    return this.view(saved);
  }
  view(v,includeToken=false) {
    const o=v.order;
    const result={id:v.id,mode:o.mode,state:v.state,offer:o.offer,invoice:o.invoice,input:o.input,policy:o.policy,acceptedAt:o.acceptedAt||null,startAfter:o.startAfter||null,withdrawalEnd:o.withdrawalEnd||null,withdrawal:o.withdrawal||null,fulfilledAt:o.fulfilledAt||null,caseId:v.case?v.case.id:null,mail:o.outbox.map(x=>({type:x.type,state:x.state})),invoiceState:o.invoiceTask?o.invoiceTask.state:null,canWithdraw:o.invoice.customerType==='consumer'&&!!o.acceptedAt&&!o.withdrawal};
    result.processingDelayed=o.acceptedAt?o.processingDelayedAtAcceptance===true:this.c.processingDelayed===true;
    result.checkoutVersion=o.checkoutVersion||1;
    if(result.checkoutVersion===2){if(!o.acceptedAt&&o.processingDelayedAtQuote!==undefined)result.processingDelayed=o.processingDelayedAtQuote;result.consentTexts=o.consents&&o.consents.declarationTexts||o.declarationTexts||checkoutConsentTexts_(o.offer,result.processingDelayed);}
    if(result.checkoutVersion===2)result.canWithdraw=!!o.acceptedAt&&!o.withdrawal;
    if(o.adminCancellation){
      result.cancelledAt=o.adminCancellation.at;
      result.canWithdraw=false;
    }
    if(includeToken)result.accessToken=this.accessToken(v);
    return result;
  }
  status(data) { return this.view(this.authorized(data.orderId,data.accessToken)); }
  contract(data) { const v=this.s.fullVoucher(this.authorized(data.orderId,data.accessToken).id);return {order:this.view(v),description:v.description,consents:v.order.consents||null}; }
  withdraw(data) {
    const v=this.authorized(data.orderId,data.accessToken),o=v.order;
    if(o.adminCancellation)return this.view(v);
    if(!o.acceptedAt||o.invoice.customerType==='business')this.fail('Deze functie is bestemd voor particuliere bestellingen. Neem voor deze opdracht contact op met Variana.');
    if(o.withdrawal)return this.view(v);
    const ended=this.now>=o.withdrawalEnd||!!o.fulfilledAt&&o.consents.acknowledgeFullPerformance;
    const workMayHaveStarted=!!v.case&&!['waiting_credit','rejected'].includes(v.case.state);
    o.withdrawal={receivedAt:this.now,reference:'W-'+v.id,reviewRequired:ended||workMayHaveStarted,workHadStarted:workMayHaveStarted,reason:ended?'outside_standard_right':workMayHaveStarted?'work_already_reserved':'within_cooling_off'};
    // Every request stops further automatic execution, also when the legal assessment is manual.
    if(!workMayHaveStarted)v.state='withdrawal_received';
    o.invoiceTask.state='on_hold';this.event(v,'withdrawal');this.s.saveVoucher(v);
    return this.view(v);
  }
  reserve(id) {
    let v=this.find(id),o=v.order;
    if(!o.acceptedAt||o.adminCancellation||o.withdrawal||o.fulfilledAt||o.startAfter>this.now)return null;
    if(!o.outbox.some(x=>x.type==='confirmation'&&x.state==='accepted'))return null;
    if(v.case){
      const c=v.case,recovery=c.creditRecovery;
      if(c.state!=='waiting_credit'||!recovery||recovery.active!==true)return {fresh:false,receipt:this.p.receipt(v)};
      if(o.mode!=='live'||!this.p.c.live||recovery.nextAttemptAt>this.now)return null;
      if(!recovery.verified&&!recovery.authorizedAt)this.fail('Deze hervatting is niet bevestigd.');
      v=this.s.fullVoucher(v.id);
      v.case.state='submitting';v.state='submitting';v.case.updatedAt=this.now;
      v.case.creditRecovery.attempts=(v.case.creditRecovery.attempts||0)+1;
      v.case.creditRecovery.lastAttemptAt=this.now;
      this.s.saveVoucher(v);
      const saved=this.s.fullVoucher(v.id);
      if(!saved||saved.state!=='submitting'||saved.case.id!==c.id||saved.case.creditRecovery.attempts!==v.case.creditRecovery.attempts||saved.description!==v.description)throw Error('credit_retry_reservation_verification_failed');
      return {fresh:true,voucher:saved,receipt:this.p.receipt(saved),test:false};
    }
    if(o.mode==='live'&&!this.ready())return null;
    v=this.s.fullVoucher(v.id);
    const internalBrowser=this.p.hash('order-internal-claim',v.id);
    v.claimHash=this.p.browser(internalBrowser);v.claimUntil=this.now+3600000;v.state='claimed';this.s.saveVoucher(v);
    const data={...o.input,description:v.description};
    if(o.mode==='test')this.p.c={...this.p.c,live:true};
    const prepared=this.p.prepare(v.id,internalBrowser,'req_'+v.id.slice(4),data);
    prepared.test=o.mode==='test';return prepared;
  }
  mailClaim(id,type) {
    const v=this.find(id);
    if(v.order.adminCancellation)return null;
    const e=v.order.outbox.find(x=>x.type===type);
    if(!e||['accepted','manual_review'].includes(e.state))return null;
    if(e.lastAttempt&&this.now-e.lastAttempt<120000)return null;
    if(e.firstAttempt&&this.now-e.firstAttempt>=23*3600000){e.state='manual_review';this.s.saveVoucher(v);return null;}
    e.firstAttempt=e.firstAttempt||this.now;e.lastAttempt=this.now;e.state='sending';this.s.saveVoucher(v);
    return {id:v.id,event:{...e},mode:v.order.mode};
  }
  mailFinish(id,type,response) {
    const v=this.find(id),e=v.order.outbox.find(x=>x.type===type);
    if(!e||e.state==='accepted')return;
    // Keep an actual acceptance on record if the send was already in flight.
    if(v.order.adminCancellation&&!response.accepted)return;
    e.state=response.accepted?'accepted':response.permanent?'manual_review':'uncertain';
    if(response.accepted){e.providerId=response.id;e.acceptedAt=this.now;}
    this.s.saveVoucher(v);
  }
  sync(id) {
    const v=this.find(id);
    if(v.order.adminCancellation)return;
    if(v.case&&v.case.state==='started')this.event(v,'started');
    this.s.saveVoucher(v);
  }
  admin(token) {
    this.p.actor(token,true);
    return this.all().filter(v=>v.order.acceptedAt).map(v=>({id:v.id,mode:v.order.mode,state:v.state,title:v.order.input.title,email:v.order.invoice.email,amountCents:v.order.offer.grossCents,netCents:v.order.offer.netCents,acceptedAt:v.order.acceptedAt,invoiceTask:v.order.invoiceTask,withdrawal:v.order.withdrawal||null,mail:v.order.outbox.map(e=>({type:e.type,state:e.state})),caseId:v.case?v.case.id:null}));
  }
  canCancel(v) {
    const order=v.order,casus=v.case;
    if(!order.acceptedAt||order.adminCancellation||order.withdrawal||order.fulfilledAt)return false;
    if(!casus)return ['order_confirmed','claimed'].includes(v.state);
    // A reservation already in flight or an unknown provider result may have started work.
    return !casus.sessionId&&!casus.startedAt&&['waiting_credit','rejected'].includes(casus.state);
  }
  cancelBeforeStart(v,actor,confirmed) {
    const order=v.order;
    if(order.adminCancellation)return this.view(v);
    if(confirmed!==true)this.fail('Bevestig welke aanvraag je wilt annuleren.');
    if(!this.canCancel(v))this.fail('Deze aanvraag kan niet vóór de start worden geannuleerd. Vernieuw het overzicht om de actuele status te bekijken.');

    order.adminCancellation={at:this.now,by:actor.id,previousState:v.state};
    v.state='cancelled';
    if(v.case){
      v.case.state='cancelled';
      v.case.updatedAt=this.now;
      if(v.case.creditRecovery)v.case.creditRecovery.active=false;
    }
    if(order.invoiceTask&&!order.invoiceTask.invoiceNumber&&order.invoiceTask.state!=='issued'){
      order.invoiceTask.state='cancelled';
    }
    for(const event of order.outbox){
      if(!['accepted','manual_review'].includes(event.state))event.state='cancelled';
    }
    this.s.saveVoucher(v);
    return this.view(v);
  }
  adminAction(data) {
    const actor=this.p.actor(data.token,true);
    const v=this.find(data.orderId),o=v.order;
    if(data.operation==='cancelBeforeStart')return this.cancelBeforeStart(v,actor,data.confirmed);
    if(o.adminCancellation)this.fail('Deze aanvraag is geannuleerd.');
    if(!o.acceptedAt)this.fail('Deze bestelling is niet definitief.');
    if(data.operation==='invoiced'){
      if(o.mode!=='live'||o.withdrawal||o.invoiceTask.state==='on_hold')this.fail('Deze factuurtaak vraagt handmatige beoordeling.');
      const number=this.p.bounded(data.invoiceNumber,80,'het factuurnummer').trim();
      if(o.invoiceTask.invoiceNumber&&o.invoiceTask.invoiceNumber!==number)this.fail('Deze factuurtaak heeft al een ander factuurnummer.');
      o.invoiceTask.state='issued';o.invoiceTask.invoiceNumber=number;o.invoiceTask.issuedAt=o.invoiceTask.issuedAt||this.now;
    }else if(data.operation==='fulfilled'){
      if(!v.case||v.case.state!=='started'||o.withdrawal||data.delivered!==true)this.fail('Bevestig dat de volledige dienst werkelijk is uitgevoerd, gecontroleerd en aan de klant is geleverd.');
      o.fulfilledAt=o.fulfilledAt||this.now;
    }else if(data.operation==='creditRecovery'){
      if(o.mode!=='live'||!v.case||!o.acceptedAt||o.withdrawal||o.fulfilledAt||data.authorized!==true)this.fail('Bevestig de hervatting van deze bestaande bestelling na controle van het Claude-tegoed.');
      if(v.case.state==='waiting_credit'&&v.case.creditRecovery&&v.case.creditRecovery.active)return this.view(v);
      // Legacy records did not retain the HTTP status. An explicit owner action may authorize one verification attempt.
      if(v.case.state!=='rejected'||v.case.sessionId||v.case.providerStatus!==undefined)this.fail('Deze start kan niet veilig als tegoedwachtrij worden ingesteld.');
      v.case.creditRecovery={active:true,verified:false,authorizedAt:this.now,authorizedBy:this.p.actor(data.token,true).id,attempts:0,nextAttemptAt:this.now};
      v.case.state='waiting_credit';v.state='waiting_credit';
    }else this.fail('Deze beheeractie bestaat niet.');
    this.s.saveVoucher(v);return this.view(v);
  }
}
