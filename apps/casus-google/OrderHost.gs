function boot_() {
  const boot=legacyBoot_();let available=false;
  if(boot.ready)try{available=orderCore_().ready();}catch(_){console.error('order_configuration_unavailable');}
  return Object.assign(boot,{ordersAvailable:available,ordersDelayed:props_().getProperty('ORDER_CLAUDE_CREDIT_HOLD')==='true',canOwnerLogin:boot.ready&&owner_()});
}
function ownerLogin_() {
  return lock_(()=>{
    if(!owner_())throw new PortalError_('Gebruik je bestaande Variana-login.');
    const p=core_(),u=p.s.users().find(x=>x.email==='randy@variana.nl'&&x.role==='admin'&&x.active);
    if(!u)throw new PortalError_('Het bestaande beheerdersaccount is niet beschikbaar.');
    return p.session(u);
  });
}
// Apps Script's trigger picker lists public function names. Browser invocations must still be owner-authenticated.
function orderQueueTrigger(event) {
  if(!owner_())throw new PortalError_('Alleen de bestaande Google-eigenaar kan de achtergrondtaak uitvoeren.');
  return processInvoiceQueue_(event);
}
function orderInfrastructure_() {
  return !!props_().getProperty('ORDER_MAIL_API_KEY')&&queueHealth_().ready;
}
function queueHealth_() {
  const lastOk=Number(props_().getProperty('ORDER_QUEUE_LAST_OK')||0);
  return {ready:lastOk>0&&Date.now()-lastOk>=0&&Date.now()-lastOk<1200000,lastOk:lastOk||null};
}
function orderCore_() {
  const c=orderConfig_();
  c.processingDelayed=props_().getProperty('ORDER_CLAUDE_CREDIT_HOLD')==='true';
  // Availability follows the owner's explicit switch; infrastructure health never turns it off.
  return new OrderCore_(core_(),c);
}
function orderContractText_(v) {
  if(v.order.language==='en'&&v.order.localeVersion===1)return englishOrderContract_(v);
  if(v.order.checkoutVersion===2)return checkoutContractText_(v);
  const o=v.order,b=o.invoice,a=o.consents,p=o.offer;
  return [
    o.mode==='test'?'TEST — geen betaalverplichting, factuur of echt onderzoek.':'BESTELBEVESTIGING VARIANA',
    'Bestelling: '+v.id,
    'Aanvaard: '+new Date(o.acceptedAt).toISOString(),
    'Product: '+p.product+'\nDoelgroep: '+p.targetGroup,
    'Totaal '+euroText_(p.grossCents)+' inclusief btw. Exclusief btw '+euroText_(p.netCents)+'. Btw (21%) '+euroText_(p.vatCents)+'.',
    'Facturatie achteraf. Betalingstermijn: '+p.paymentTermDays+' kalenderdagen na factuurdatum.',
    'Factuurgegevens:\n'+[b.name,b.company,b.email,b.street,b.postalCode+' '+b.city,'Nederland',b.kvk?'KvK '+b.kvk:'',b.vatId?'Btw-id '+b.vatId:''].filter(Boolean).join('\n'),
    'Startkeuze: '+(a.startChoice==='immediate'?(o.processingDelayedAtAcceptance?'uitvoering zodra de verwerking weer beschikbaar is (wachtrij uitdrukkelijk aanvaard)':'directe uitvoering'):'na de bedenktijd, niet voor '+new Date(o.startAfter).toISOString()+(o.processingDelayedAtAcceptance?'; eventuele wachtrij uitdrukkelijk aanvaard':''))+'. Levertijd: binnen '+p.deliveryHours+' uur na de start.',
    'Akkoord met voorwaarden en betalingsverplichting: ja.',
    b.customerType==='business'?'Bevoegdheid en definitieve zakelijke opdracht tot directe uitvoering, met uitsluiting van annulering behoudens wettelijke rechten: bevestigd.':'Verzoek om direct te starten: '+(a.requestImmediate?'ja':'nee')+'. Informatie over evenredige kosten bij herroeping: '+(a.acknowledgeCosts?'bevestigd':'uitvoering na bedenktijd')+'. Erkenning verval herroepingsrecht na volledige uitvoering: '+(a.acknowledgeFullPerformance?'ja':'nee')+'.',
    'Oorspronkelijke casus:\n'+o.input.title+'\n\n'+v.description,
    o.policy.terms,o.policy.privacy,
    'Modelformulier voor herroeping (alleen invullen wanneer u wilt herroepen):\nAan: '+o.policy.contact+'\nHierbij deel ik mee dat ik onze overeenkomst betreffende het bedrijfsplan / de blauwdruk herroep.\nBestelling: '+v.id+'\nBesteld op: '+new Date(o.acceptedAt).toISOString()+'\nNaam consument: '+b.name+'\nAdres: '+b.street+', '+b.postalCode+' '+b.city+'\nDatum: …\nHandtekening (alleen bij verzending op papier): …'
  ].join('\n\n');
}
function orderStatusUrl_(v) {
  return ScriptApp.getService().getUrl()+(v.order.language==='en'?'?lang=en':'')+'#order='+encodeURIComponent(v.id)+'&token='+orderCore_().accessToken(v);
}
function orderMailPayload_(v,type) {
  const o=v.order,base={from:o.sender,to:[o.invoice.email]};
  if(type==='internal_order')return checkoutInternalMail_(v);
  if(o.language==='en'&&o.localeVersion===1)return englishOrderMail_(v,type);
  if(type==='started'&&o.checkoutVersion===2)return Object.assign(base,{subject:'Variana — casus gestart '+v.id,text:'Je Variana-casus is gestart.\n\nBestelling: '+v.id+'\nDoelgroep: '+o.offer.targetGroup+'\nUitwerking: '+o.offer.product+'\nScope: '+o.offer.scope.join('; ')+'\nCasus: '+v.case.id+'\nStart: '+new Date(v.case.startedAt).toISOString()+'\nOplevering '+checkoutDeliveryText_(o.offer)+'. Het resultaat wordt eerst intern gecontroleerd.\n\nBestelstatus:\n'+orderStatusUrl_(v)});
  if(type==='confirmation')return Object.assign(base,{subject:'Variana — bestelbevestiging '+v.id,text:orderContractText_(v)+'\n\nBestelstatus en Koop ongedaan maken:\n'+orderStatusUrl_(v)});
  if(type==='started')return Object.assign(base,{subject:'Variana — casus gestart '+v.id,text:'Je Variana-casus is gestart.\n\nBestelling: '+v.id+'\nCasus: '+v.case.id+'\nStart: '+new Date(v.case.startedAt).toISOString()+'\nOplevering binnen '+o.offer.deliveryHours+' uur na de start. Het resultaat wordt eerst intern gecontroleerd.\n\nBestelstatus en Koop ongedaan maken:\n'+orderStatusUrl_(v)});
  if(type==='withdrawal')return Object.assign(base,{subject:'Variana — ontvangst herroepingsverzoek '+v.id,text:'Wij hebben je herroepingsverzoek ontvangen.\n\nBestelling: '+v.id+'\nReferentie: '+o.withdrawal.reference+'\nOntvangen: '+new Date(o.withdrawal.receivedAt).toISOString()+'\n'+(o.withdrawal.reviewRequired?'Variana beoordeelt het verzoek en eventuele kosten persoonlijk. Er wordt niet automatisch het gehele bedrag in rekening gebracht als annuleringskosten.':'Nog niet gestart werk is geblokkeerd. De factuurtaak staat stil.')+'\n\nContact: '+o.policy.contact});
  throw Error('unknown_order_event');
}
function sendOrderMail_(claim) {
  if(claim.mode==='test')return {accepted:true,id:'test-'+claim.event.type};
  const key=props_().getProperty('ORDER_MAIL_API_KEY');if(!key)return {accepted:false,permanent:true};
  const payload=lock_(()=>{
    const orders=orderCore_(),v=orders.s.fullVoucher(claim.id);
    if(v.order.adminCancellation)return null;
    const message=orderMailPayload_(v,claim.event.type),digest=hash_('mail-payload',JSON.stringify(message)),e=v.order.outbox.find(x=>x.type===claim.event.type);
    if(e.messageHash&&e.messageHash!==digest)throw Error('mail_payload_changed');
    e.messageHash=digest;orders.s.saveVoucher(v);return message;
  });
  if(!payload)return {accepted:false};
  try{
    const response=UrlFetchApp.fetch('https://api.resend.com/emails',{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+key,'Idempotency-Key':claim.event.key},payload:JSON.stringify(payload),muteHttpExceptions:true,followRedirects:false});
    const status=response.getResponseCode();let body={};try{body=JSON.parse(response.getContentText());}catch(_){}
    return {accepted:status>=200&&status<300&&typeof body.id==='string',id:body.id||null,permanent:status>=400&&status<500&&![408,409,429].includes(status)};
  }catch(_){return {accepted:false,permanent:false};}
}
function processOrderMail_(id,type) {
  const claim=lock_(()=>orderCore_().mailClaim(id,type));if(!claim)return;
  const result=sendOrderMail_(claim);
  lock_(()=>orderCore_().mailFinish(id,type,result));
}
function processOneOrder_(id) {
  // Only short acceptance/start work; Claude's research does not run inside this execution.
  processOrderMail_(id,'confirmation');
  processOrderMail_(id,'internal_order');
  const reservation=lock_(()=>orderCore_().reserve(id));
  if(reservation)startReserved_(reservation);
  lock_(()=>orderCore_().sync(id));
  const pending=lock_(()=>{
    const order=orderCore_().find(id).order;
    if(order.adminCancellation)return [];
    return order.outbox.filter(e=>!['confirmation','internal_order'].includes(e.type)&&!['accepted','manual_review'].includes(e.state)).map(e=>e.type);
  });
  for(const type of pending)processOrderMail_(id,type);
}
function processInvoiceQueue_(event) {
  // One shared five-minute job, at most one order per run. Never replay a reserved Claude POST.
  const id=lock_(()=>{
    const p=orderCore_(),now=Date.now();
    const candidates=p.all().filter(v=>{
      const o=v.order;if(!o.acceptedAt||o.adminCancellation)return false;
      const mail=o.outbox.some(e=>!['accepted','manual_review'].includes(e.state)&&(!e.lastAttempt||now-e.lastAttempt>=120000));
      const start=!v.case&&!o.withdrawal&&o.startAfter<=now&&(o.mode==='test'||p.ready())&&o.outbox.some(e=>e.type==='confirmation'&&e.state==='accepted');
      const credit=v.case&&v.case.state==='waiting_credit'&&v.case.creditRecovery&&v.case.creditRecovery.active&&v.case.creditRecovery.nextAttemptAt<=now&&o.mode==='live'&&p.p.c.live&&!o.withdrawal&&!o.fulfilledAt;
      const needsStartEvent=v.case&&v.case.state==='started'&&!o.outbox.some(e=>e.type==='started');
      return mail||start||credit||needsStartEvent;
    });
    candidates.sort((a,b)=>(a.order.lastProcessedAt||0)-(b.order.lastProcessedAt||0));
    if(!candidates.length)return null;
    const v=candidates[0];v.order.lastProcessedAt=now;p.s.saveVoucher(v);return v.id;
  });
  if(id)processOneOrder_(id);
  // Only an actual scheduled execution reports health. Ordinary browser/status calls cannot do so.
  const uid=event&&event.triggerUid;
  if(['string','number'].includes(typeof uid)&&/^\d+$/.test(String(uid)))props_().setProperty('ORDER_QUEUE_LAST_OK',String(Date.now()));
}
function orderMailProof_(data) {
  const reserved=lock_(()=>{
    const p=core_();p.actor(data.token,true);p.id(data.proofId,'prf');
    const c=orderConfig_(),key=props_().getProperty('ORDER_MAIL_API_KEY');
    if(!key)throw new PortalError_('Sla eerst de mailverzendsleutel op.');
    let attempts=JSON.parse(props_().getProperty('ORDER_MAIL_PROOFS')||'[]').filter(x=>x.createdAt>Date.now()-86400000);
    const old=attempts.find(x=>x.id===data.proofId);
    if(old)return {old:true,reference:old.id,state:old.state};
    if(attempts.filter(x=>x.createdAt>Date.now()-900000).length>=3)throw new PortalError_('Er zijn al drie proefmails aangevraagd. Wacht vijftien minuten.');
    const a={id:data.proofId,state:'sending',createdAt:Date.now(),recipient:c.merchant.email};attempts.push(a);
    props_().setProperty('ORDER_MAIL_PROOFS',JSON.stringify(attempts));
    return {old:false,reference:a.id,key,from:c.mailFrom,to:a.recipient};
  });
  if(reserved.old)return reserved;
  let state='uncertain';
  try{
    const response=UrlFetchApp.fetch('https://api.resend.com/emails',{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+reserved.key,'Idempotency-Key':reserved.reference},payload:JSON.stringify({from:reserved.from,to:[reserved.to],subject:'Variana — controle bevestigingsmail',text:'Dit is een technische controle van de Variana-mailverbinding. Er is geen bestelling geplaatst, geen factuur gemaakt en geen Claude-onderzoek gestart.\n\nReferentie: '+reserved.reference}),muteHttpExceptions:true,followRedirects:false});
    const status=response.getResponseCode();let body={};try{body=JSON.parse(response.getContentText());}catch(_){}
    if(status>=200&&status<300&&typeof body.id==='string')state='accepted';else if(status>=400&&status<500&&![408,409,429].includes(status))state='rejected';
  }catch(_){}
  lock_(()=>{const attempts=JSON.parse(props_().getProperty('ORDER_MAIL_PROOFS')||'[]'),a=attempts.find(x=>x.id===reserved.reference);if(a){a.state=state;props_().setProperty('ORDER_MAIL_PROOFS',JSON.stringify(attempts));}});
  return {reference:reserved.reference,state,recipient:reserved.to};
}
function orderSettings_(data) {
  return lock_(()=>{
    core_().actor(data.token,true);const old=orderConfig_(),c=copy_(old);
    // Fixed product and server prices; owner supplies only the missing business facts here.
    const p=core_();c.merchant={name:p.bounded(data.name,200,'de juridische bedrijfsnaam').trim(),address:p.bounded(data.address,300,'het vestigingsadres').trim(),kvk:p.bounded(data.kvk,8,'het KvK-nummer').trim(),vat:p.bounded(data.vat,20,'het btw-id',data.enable===true).trim(),email:p.email(data.email),confirmed:data.companyConfirmed===true};
    if(!/^\d{8}$/.test(c.merchant.kvk)||c.merchant.vat&&!/^NL\d{9}B\d{2}$/.test(c.merchant.vat))p.fail('Controleer KvK-nummer en Nederlands btw-id.');
    c.paymentTermDays=Number(data.paymentTermDays);c.dailyLimit=Number(data.dailyLimit);
    if(!Number.isInteger(c.paymentTermDays)||c.paymentTermDays<1||c.paymentTermDays>60||!Number.isInteger(c.dailyLimit)||c.dailyLimit<1||c.dailyLimit>20)p.fail('Controleer de betalingstermijn en het dagmaximum.');
    c.mailFrom='Variana <'+c.merchant.email+'>';
    const key=String(data.mailKey||'').trim();if(key&&!/^re_[A-Za-z0-9_\-]{10,250}$/.test(key))p.fail('Controleer de volledige mail-API-sleutel.');
    // Enabling is a separate action against the exact policy hash displayed by the last saved preview.
    c.enabled=old.enabled;c.mode=old.mode;c.approvedPolicyHash=old.approvedPolicyHash; // Preserve activation unless explicitly changed by the owner.
    const preview=new OrderCore_(p,c),policy=preview.policy();
    if(data.enable===true){
      if(data.approvePolicy!==true||!p.eq(data.policyHash,policy.hash)||data.companyConfirmed!==true||!c.merchant.vat)p.fail('Bewaar eerst de bedrijfsgegevens, controleer de conceptteksten en geef daarna akkoord op precies die versie.');
      if(!orderInfrastructure_())p.fail('De mailverbinding en periodieke verwerking moeten eerst zijn ingericht en getest.');
      if(data.mailVerified!==true)p.fail('Bevestig dat een echte proefmail is ontvangen en het afzenderdomein is geverifieerd.');
      c.enabled=true;c.mode='live';c.approvedPolicyHash=policy.hash;
    }
    if(key)props_().setProperty('ORDER_MAIL_API_KEY',key);
    props_().setProperty('ORDER_CONFIG',JSON.stringify(c));return orderAdminSettings_(data.token);
  });
}
function orderAdminSettings_(token) {
  core_().actor(token,true);const c=orderConfig_(),policy=new OrderCore_(core_(),c).policy();
  return {config:c,policy,hasMailKey:!!props_().getProperty('ORDER_MAIL_API_KEY'),triggerReady:queueHealth_().ready,queueLastOk:queueHealth_().lastOk,creditHold:props_().getProperty('ORDER_CLAUDE_CREDIT_HOLD')==='true',available:orderCore_().ready()};
}
function orderRpc_(data) {
  try{
    if(JSON.stringify(data).length>220000)throw new PortalError_('Deze aanvraag is te groot.');
    lock_(publicLimit_);let value;
    if(data.action==='orderConfirm'){
      value=lock_(()=>orderCore_().confirm(data));
      // Persistence comes first. The scheduled job recovers even if the browser disconnects here.
      try{processOneOrder_(value.id);}catch(_){console.error('order_pending:'+value.id);}
      value=lock_(()=>orderCore_().status(data));
    }else if(data.action==='orderWithdraw'){
      value=lock_(()=>orderCore_().withdraw(data));
      try{processOrderMail_(value.id,'withdrawal');}catch(_){console.error('withdrawal_mail_pending:'+value.id);}
    }else if(data.action==='orderSettings')value=orderSettings_(data);
    else if(data.action==='orderQueueCheck')value=lock_(()=>{core_().actor(data.token,true);return queueHealth_();});
    else if(data.action==='orderOwnerLogin')value=ownerLogin_();
    else if(data.action==='orderMailProof')value=orderMailProof_(data);
    else value=lock_(()=>{
      const p=orderCore_();switch(data.action){
        case 'orderCatalog':return Object.assign(p.catalog(data.preview,data.token),{processingDelayed:props_().getProperty('ORDER_CLAUDE_CREDIT_HOLD')==='true'});
        case 'orderDraft':return p.draft(data);
        case 'orderStatus':return p.status(data);
        case 'orderContract':{const v=p.s.fullVoucher(p.authorized(data.orderId,data.accessToken).id);return {text:orderContractText_(v)};}
        case 'orderAdmin':return {orders:p.admin(data.token),settings:orderAdminSettings_(data.token)};
        case 'orderAdminDetail':p.p.actor(data.token,true);{const v=p.s.fullVoucher(data.orderId);if(!v||v.source!=='internet')p.fail('Deze bestelling bestaat niet.');return {order:p.view(v),canCancel:p.canCancel(v),description:v.description,contract:v.order.acceptedAt?orderContractText_(v):null,internalNotification:v.order.internalNotification?checkoutInternalMail_(v):null,case:v.case};}
        case 'orderAdminAction':{const result=p.adminAction(data);if(data.operation==='creditRecovery')props_().setProperty('ORDER_CLAUDE_CREDIT_HOLD','true');return result;}
        default:throw new PortalError_('Deze bestelfunctie bestaat niet.');
      }
    });
    return {ok:true,data:value};
  }catch(error){
    if(error instanceof PortalError_)return {ok:false,error:error.message};
    const ref=id_('ERR');console.error(ref);return {ok:false,error:'De verwerking is niet bevestigd. Bestel niet opnieuw. Bewaar je statuslink en laat Variana de aanvraag controleren. Referentie: '+ref};
  }
}
