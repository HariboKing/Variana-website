// Included in Page.html by build.mjs. No secrets or API keys in the public page.
let proofId=uid('prf');
let orderCatalog=null,orderPreview=false,orderDraft=null,orderInput=null,orderSubmission=null;
const money=c=>'€ '+(c/100).toLocaleString('nl-NL',{minimumFractionDigits:2,maximumFractionDigits:2});
const dateTime=t=>new Intl.DateTimeFormat('nl-NL',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(new Date(t));
const checkField=(name,text,extra='')=>'<label class="field"><input type="checkbox" name="'+name+'" '+extra+'><span class="checkbox-copy">'+text+'</span></label>';
function downloadText(name,text){const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
const processingQueueNotice='';
let confirmationFileUrl=null;
function showConfirmationFile(name,text){
  if(confirmationFileUrl)URL.revokeObjectURL(confirmationFileUrl);
  confirmationFileUrl=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  $('#detailContent').innerHTML='<h2>Jouw bestelbevestiging</h2><p>Bewaar deze bevestiging bij je administratie. Hieronder staat de volledige tekst, inclusief de voorwaarden en je oorspronkelijke vraag.</p><p><a class="button" href="'+esc(confirmationFileUrl)+'" download="'+esc(name)+'" target="_blank">Bewaar als tekstbestand</a></p><pre>'+esc(text)+'</pre>';
  $('#detail').showModal();
}
function orderLocation(orderId,accessToken){
  save('order',JSON.stringify({orderId,accessToken}));
  google.script.history.replace({}, portalLanguage()==='en'?{lang:'en'}:{}, 'order='+encodeURIComponent(orderId)+'&token='+encodeURIComponent(accessToken));
}
function savedOrder(){try{return JSON.parse(load('order')||'null');}catch{return null;}}
function orderLabel(s){return ({cancelled:'Geannuleerd door Variana',draft:'samenvatting klaar',order_confirmed:'besteld; start wordt voorbereid',claimed:'start wordt voorbereid',started:'casus gestart',submitting:'start wordt gecontroleerd',uncertain:'startstatus onzeker — niet opnieuw bestellen',rejected:'niet gestart — Variana controleert dit',waiting_credit:'aanvraag ontvangen',withdrawal_received:'herroepingsverzoek ontvangen'})[s]||s;}
/* CHECKOUT_UI */
async function orderReceipt(r){
  const pending=['submitting','uncertain','rejected'].includes(r.state);
  const cancelled=!!r.cancelledAt;
  const cancellationNotice=cancelled?'<p class="notice">Variana heeft deze aanvraag op '+dateTime(r.cancelledAt)+' geannuleerd. De aanvraag wordt niet uitgevoerd.</p>':'';
  html('<section class="card narrow"><div class="eyebrow">'+(r.mode==='test'?'Proefbestelling · geen kosten':'Bestelstatus')+'</div><h1>'+esc(orderLabel(r.state))+'</h1><p class="code">'+esc(r.id)+'</p><p>'+esc(r.offer.product)+' · '+esc(r.offer.targetGroup)+'<br><strong>'+money(r.offer.netCents)+' exclusief btw</strong> · '+(r.mode==='test'?'proef':cancelled?'geannuleerd':'aanvraag ontvangen')+'</p>'+cancellationNotice+(r.acceptedAt&&!cancelled?'<p>Besteld: '+dateTime(r.acceptedAt)+'<br>Start: '+(r.startAfter>r.acceptedAt?'niet voor '+dateTime(r.startAfter):r.state==='waiting_credit'?'aangevraagd bij indiening':'direct na de bevestiging')+'<br>Levertijd: '+deliveryCopy(r.offer)+'.</p>':'')+(pending?'<p class="notice">Variana controleert deze start. Bestel dezelfde casus niet opnieuw.</p>':'')+(r.caseId?'<p>Casusreferentie: '+esc(r.caseId)+'</p>':'')+(r.withdrawal?'<p class="notice">Herroepingsverzoek ontvangen op '+dateTime(r.withdrawal.receivedAt)+'. Referentie '+esc(r.withdrawal.reference)+'. '+(r.withdrawal.reviewRequired?'Variana beoordeelt het verzoek en eventuele kosten persoonlijk.':'Nog niet gestart werk is geblokkeerd.')+'</p>':'')+'<p>Bewaar je beveiligde statuslink. Deze geeft toegang tot je bestelling. Deel hem alleen met personen die je bestelling mogen bekijken.</p><div class="row"><button data-order-action="refresh">Status vernieuwen</button><button class="secondary" data-view="home">Andere casus starten</button><button class="secondary" data-order-action="copyStatus">Statuslink kopiëren</button>'+(r.acceptedAt?'<button class="secondary" data-order-action="downloadContract">Bestelbevestiging downloaden</button>':'')+'</div>'+(r.canWithdraw?'<p style="margin-top:24px"><button class="plain" data-order-action="withdraw">Koop ongedaan maken</button></p>':'')+'<p style="margin-top:20px">Vragen? <a href="mailto:'+esc(r.policy.contact)+'">'+esc(r.policy.contact)+'</a></p></section>');
}
function orderAdminStatus(state){
  return state==='waiting_credit'?'Wacht op Claude-tegoed':orderLabel(state);
}
function invoiceTaskLabel(state){
  return state==='cancelled'?'Vervallen':state;
}
async function ordersAdmin(){
  const data=await api({action:'orderAdmin',token}),c=data.settings.config,s=data.settings;
  html('<div class="eyebrow">Beheer · online bestellingen</div><h1>Bestellingen en factuurtaken</h1><p>De verkoperscodes blijven apart geregistreerd. Online bestellingen leveren geen verkoperscommissie op.</p><div class="row"><button data-order-action="preview">Besloten proefbestelling</button><button class="secondary" data-view="admin">Verkopers en casussen</button></div><section class="card" style="margin-top:20px"><h2>Online bestellingen</h2><div class="tablewrap"><table><thead><tr><th>Bestelling</th><th>Status</th><th>Factuurtaak</th><th>Actie</th></tr></thead><tbody>'+data.orders.slice().reverse().map(o=>'<tr><td>'+esc(o.title)+'<br><small>'+esc(o.id)+'<br>'+esc(o.email)+'</small><br>'+money(o.netCents)+' exclusief btw'+(o.mode==='test'?' · TEST':'')+'</td><td>'+esc(orderAdminStatus(o.state))+(o.withdrawal?'<br>Herroepingsverzoek ontvangen':'')+'<br><small>'+o.mail.map(e=>esc(e.type+': '+e.state)).join('<br>')+'</small></td><td>'+esc(invoiceTaskLabel(o.invoiceTask.state))+(o.invoiceTask.invoiceNumber?'<br>'+esc(o.invoiceTask.invoiceNumber):'')+'</td><td><button data-order-detail="'+o.id+'">Bekijken</button></td></tr>').join('')+'</tbody></table></div></section><section class="card"><h2>Bedrijfsgegevens en activering</h2><p class="notice">'+((s.available?'Direct bestellen staat openbaar aan.':'Direct bestellen staat uit. De bestaande verkoperscodes blijven beschikbaar.')+(s.creditHold?' De uitvoering wacht op Claude-tegoed. Bestellingen blijven bewaard en worden automatisch hervat via de vijfminutentaak.':''))+'</p><form data-order-form="settings">'+field('name','Juridische bedrijfsnaam','text','maxlength="200"')+field('address','Vestigingsadres','text','maxlength="300"')+field('kvk','KvK-nummer','text','maxlength="8"')+'<label class="field">Btw-id<input name="vat" maxlength="20"></label>'+field('email','Contact en afzender','email')+field('paymentTermDays','Betalingstermijn in kalenderdagen','number','min="1" max="60"')+field('dailyLimit','Maximum openbare bestellingen per dag','number','min="1" max="20"')+'<label class="field">Mail-API-sleutel (leeg laten om te behouden)<input type="password" name="mailKey" autocomplete="off"></label><p>Mailverbinding: '+(s.hasMailKey?'sleutel ingesteld':'nog niet ingesteld')+'. Periodieke verwerking: '+(s.triggerReady?'ingesteld':'nog niet ingesteld')+'.</p>'+checkField('companyConfirmed','Ik heb de juridische bedrijfsgegevens en fiscale gegevens gecontroleerd.')+'<details><summary>Controleer de actuele conceptvoorwaarden en privacy-informatie</summary><pre data-i18n-legal>'+esc(s.policy.terms+'\n\n'+s.policy.privacy)+'</pre></details><p>Bewaar gewijzigde gegevens eerst en controleer daarna de bijgewerkte teksten. De betalingstermijn van veertien kalenderdagen is door jou bevestigd.</p>'+checkField('approvePolicy','Ik keur precies de hierboven getoonde teksten goed voor openbaar bestellen.')+checkField('mailVerified','Ik heb het afzenderdomein geverifieerd en een echte proefmail ontvangen.')+checkField('enable','Direct bestellen openbaar activeren.')+'<button>Instellingen opslaan</button></form><p><button class="secondary" data-order-action="mailProof">Proefmail naar mijn eigen adres sturen</button> <button class="secondary" data-order-action="queueCheck">Achtergrondverwerking controleren</button> <button class="secondary" data-action="anonymousCheck">Openbare toegang controleren</button></p><p class="muted">Maak of koop geen mailabonnement vanuit deze pagina. De gratis Resend-variant is met jou afgesproken. Er wordt geen betaald abonnement afgesloten.</p></section>');
  const form=document.querySelector('[data-order-form="settings"]');
  for(const key of ['name','address','kvk','vat','email'])form.elements[key].value=c.merchant[key]||'';
  form.elements.paymentTermDays.value=c.paymentTermDays;form.elements.dailyLimit.value=c.dailyLimit;form.dataset.policy=s.policy.hash;
  form.elements.companyConfirmed.checked=c.merchant.confirmed===true;
}
function orderCancellationPanel(details){
  const r=details.order;
  if(r.cancelledAt)return '<p class="notice">Geannuleerd op '+dateTime(r.cancelledAt)+'. Deze aanvraag wordt niet meer naar Claude verstuurd.</p>';
  if(!details.canCancel)return '';
  const invoiceNote=r.invoiceState==='issued'
    ? 'De al geregistreerde factuur vraagt afzonderlijke afhandeling.'
    : 'De factuurtaak vervalt.';
  return '<details><summary>Aanvraag annuleren</summary>'+
    '<form data-order-form="cancelBeforeStart" data-id="'+esc(r.id)+'">'+
    '<p>Deze aanvraag wordt definitief stopgezet. Ook na het toevoegen van Claude-tegoed wordt ze niet meer gestart. '+invoiceNote+'</p>'+
    checkField('confirmed','Ik wil deze aanvraag annuleren.','required')+
    '<p hidden role="alert" data-cancel-error></p>'+
    '<button type="submit">Annulering bevestigen</button></form></details>';
}
async function orderAdminDetail(id){
  const d=await api({action:'orderAdminDetail',token,orderId:id}),r=d.order;
  const recovery=r.mode==='live'&&d.case&&d.case.state==='rejected'&&d.case.providerStatus===undefined&&!r.withdrawal;
  const cancellation=orderCancellationPanel(d);
  const creditInfo=d.case&&d.case.state==='waiting_credit'?'<p class="notice">Wacht op Claude-tegoed. Automatische controle via de bestaande vijfminutentaak. Bestelling, casusreferentie en factuurtaak blijven hetzelfde.</p>':'';
  $('#detailContent').innerHTML='<h2 data-i18n-skip>'+esc(r.input.title)+'</h2><p>'+esc(r.id)+' · '+esc(orderAdminStatus(r.state))+'</p>'+cancellation+creditInfo+(d.case&&d.case.providerStatus!==undefined?'<p>Claude HTTP-status: '+esc(d.case.providerStatus)+' · '+esc(d.case.providerFailure||'bevestigd')+'</p>':'')+(recovery?'<form data-order-form="creditRecovery" data-id="'+r.id+'"><p>Voor deze oudere afgewezen start is de precieze providerfout niet bewaard. Gebruik dit uitsluitend na controle dat Claude geen sessie heeft aangemaakt en het tegoed op is. Eén controlepoging stelt de actuele oorzaak vast. Daarna wordt alleen bij een expliciete tegoedafwijzing automatisch opnieuw geprobeerd.</p>'+checkField('authorized','Ik heb het tekort aan Claude-tegoed en het ontbreken van een gestarte sessie gecontroleerd en geef toestemming deze bestaande bestelling automatisch te hervatten.','required')+'<button>Wachten op Claude-tegoed instellen</button></form>':'')+'<pre>'+esc(d.contract||d.description)+'</pre>'+(d.internalNotification?'<details><summary>Interne bestelmail aan '+esc(d.internalNotification.to.join(', '))+'</summary><h3>'+esc(d.internalNotification.subject)+'</h3><pre>'+esc(d.internalNotification.text)+'</pre></details>':'')+(r.mode==='live'&&!r.withdrawal&&!r.cancelledAt?'<form data-order-form="invoiced" data-id="'+r.id+'">'+field('invoiceNumber','Werkelijk uitgereikt factuurnummer','text','maxlength="80"')+'<button>Factuurtaak als uitgevoerd registreren</button></form>':'')+(d.case&&d.case.state==='started'&&!r.fulfilledAt&&!r.withdrawal?'<form data-order-form="fulfilled" data-id="'+r.id+'">'+checkField('delivered','Ik heb het volledige resultaat gecontroleerd en de volledige dienst aan de klant geleverd.','required')+'<button>Volledige uitvoering registreren</button></form>':'')+(d.case&&['submitting','uncertain'].includes(d.case.state)?'<form data-form="reconcile" data-voucher="'+r.id+'"><p>Controleer alleen een reeds bestaande Claude-sessie. Dit start geen onderzoek.</p>'+field('sessionId','Bestaand Claude-sessienummer')+'<button>Bestaande sessie controleren</button></form>':'');
  $('#detail').showModal();
}
document.addEventListener('change',e=>{if(e.target.name==='startChoice'){
  const immediate=e.target.value==='immediate';$('#immediateConsents').hidden=!immediate;
  for(const input of $('#immediateConsents').querySelectorAll('input')){input.required=immediate;if(!immediate)input.checked=false;}
}});
document.addEventListener('submit',async e=>{
  const form=e.target;if(!form.dataset.orderForm)return;e.preventDefault();const button=form.querySelector('button');if(button.disabled)return;button.disabled=true;message('');
  const f=new FormData(form),action=form.dataset.orderForm;
  try{
    if(action==='audience'){
      const id=f.get('packageId');if(!orderCatalog.audiences.some(a=>a.id===id))throw Error('Kies de complexiteit van je vraag.');checkoutChoice.packageId=id;orderSubmission=uid('sub');orderProducts();
    }else if(action==='product'){
      checkoutChoice.productId=f.get('productId');checkoutChoice.moduleType=checkoutChoice.productId==='specialist'?'other':null;checkoutChoice.moduleName=checkoutChoice.productId==='specialist'?'Specifieke vraag':null;orderSubmission=uid('sub');orderConcept();
    }else if(action==='concept'){
      orderConceptInput=Object.fromEntries(f);orderSubmission=uid('sub');orderDetails();
    }else if(action==='draft'){
      orderInput=Object.fromEntries(f);
      const b=orderInput,result=await api({action:'orderDraft',preview:orderPreview,token,browser,submissionKey:orderSubmission,checkoutVersion:2,...checkoutChoice,website:b.website,invoice:{...b,country:'NL'},input:{customerName:b.name,customerEmail:b.email,organisation:b.company,title:orderConceptInput.title,description:orderConceptInput.description}});
      orderLocation(result.id,result.accessToken);orderSummary(result);
    }else if(action==='confirm'){
      const consents={termsAndCosts:f.has('termsAndCosts'),directWaiver:f.has('directWaiver'),acknowledgeQueue:orderDraft.processingDelayed&&f.has('termsAndCosts')};
      message('Je definitieve bestelling wordt vastgelegd. Bestel niet opnieuw als de verbinding wegvalt.');
      const result=await api({action:'orderConfirm',...savedOrder(),token,consents,policyHash:orderDraft.policy.hash});message('');await orderReceipt(result);
    }else if(action==='settings'){
      await api({action:'orderSettings',token,...Object.fromEntries(f),companyConfirmed:f.has('companyConfirmed'),approvePolicy:f.has('approvePolicy'),mailVerified:f.has('mailVerified'),enable:f.has('enable'),policyHash:form.dataset.policy});form.elements.mailKey.value='';await ordersAdmin();message('Instellingen opgeslagen.');
    }else if(action==='cancelBeforeStart'){
      const errorBox=form.querySelector('[data-cancel-error]');
      errorBox.hidden=true;
      try{
        await api({action:'orderAdminAction',token,orderId:form.dataset.id,operation:'cancelBeforeStart',confirmed:f.has('confirmed')});
      }catch(error){
        errorBox.textContent=error.message;
        errorBox.hidden=false;
        return;
      }
      $('#detail').close();
      await ordersAdmin();
      message('Aanvraag geannuleerd.');
    }else if(action==='creditRecovery'){
      await api({action:'orderAdminAction',token,orderId:form.dataset.id,operation:'creditRecovery',authorized:f.has('authorized')});$('#detail').close();await ordersAdmin();message('Deze bestaande bestelling wacht op Claude-tegoed. De vijfminutentaak hervat automatisch na een bevestigde tegoedafwijzing.');
    }else if(action==='invoiced'||action==='fulfilled'){
      await api({action:'orderAdminAction',token,orderId:form.dataset.id,operation:action,invoiceNumber:f.get('invoiceNumber'),delivered:f.has('delivered')});$('#detail').close();await ordersAdmin();
    }
  }catch(error){message(error.message,true);}finally{if(button.isConnected)button.disabled=false;}
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-order-action],[data-order-detail]');if(!b)return;
  if(b.disabled)return;if(b.tagName==='A')e.preventDefault();b.disabled=true;
  try{
    if(b.dataset.orderDetail){await orderAdminDetail(b.dataset.orderDetail);return;}
    switch(b.dataset.orderAction){
      case 'begin':await orderForm(false);break;
      case 'resumeOrder':await orderReceipt(await api({action:'orderStatus',...savedOrder()}));break;
      case 'resumeCase':intake(await api({action:'status',voucherId:load('voucher'),browser}));break;
      case 'preview':orderInput=null;await orderForm(true);break;
      case 'admin':await ordersAdmin();break;
      case 'edit':orderSubmission=uid('sub');orderDetails();break;
      case 'editConcept':orderSubmission=uid('sub');orderConcept();break;
      case 'backConcept':rememberOrderDetails();orderConcept();break;
      case 'backAudience':rememberCheckoutChoices();orderAudience();break;
      case 'backProducts':rememberCheckoutChoices();orderSubmission=uid('sub');orderProducts();break;
      case 'viewTerms':showOrderPolicy('terms');break;
      case 'viewPrivacy':showOrderPolicy('privacy');break;
      case 'downloadPolicy':downloadText('Variana-voorwaarden'+(portalLanguage()==='en'?'-en':'')+'.txt',window.VARIANA_I18N?.t(orderDraft.policy.terms+'\n\n'+orderDraft.policy.privacy)||orderDraft.policy.terms+'\n\n'+orderDraft.policy.privacy);break;
      case 'refresh':await orderReceipt(await api({action:'orderStatus',...savedOrder()}));break;
      case 'copyStatus':await navigator.clipboard.writeText('https://variana.nl/casus/'+(portalLanguage()==='en'?'?lang=en':'')+'#order='+encodeURIComponent(savedOrder().orderId)+'&token='+encodeURIComponent(savedOrder().accessToken));message('Beveiligde statuslink gekopieerd.');break;
      case 'downloadContract':{const d=await api({action:'orderContract',...savedOrder()});showConfirmationFile('Variana-'+savedOrder().orderId+'.txt',d.text);break;}
      case 'withdraw':html('<section class="card narrow"><h1>Koop ongedaan maken</h1><p>Je herroept bestelling <strong>'+esc(savedOrder().orderId)+'</strong>. Voor nog niet gestart werk wordt de uitvoering geblokkeerd. Als werk al is verricht, of de bedenktijd voorbij is, beoordeelt Variana het verzoek en eventuele kosten persoonlijk.</p><button data-order-action="withdrawConfirm">Herroeping bevestigen</button> <button class="secondary" data-order-action="refresh">Terug naar mijn bestelling</button></section>');break;
      case 'withdrawConfirm':await orderReceipt(await api({action:'orderWithdraw',...savedOrder()}));break;
      case 'ownerLogin':setSession(await api({action:'orderOwnerLogin'}));await ordersAdmin();break;
      case 'mailProof':{const r=await api({action:'orderMailProof',token,proofId});message(r.state==='accepted'?'Proefmail is door de maildienst geaccepteerd. Controleer ontvangst in je mailbox.':'Proefmail is '+r.state+'. Controleer de mailinrichting.',r.state!=='accepted');break;}
      case 'queueCheck':{const r=await api({action:'orderQueueCheck',token});await ordersAdmin();message(r.ready?'De gedeelde achtergrondtaak is actief. Laatste geslaagde uitvoering: '+dateTime(r.lastOk):'Nog geen recente geslaagde achtergrondtaak. Controleer de vijfminutentaak in het bestaande Apps Script-project.',!r.ready);break;}
    }
  }catch(error){message(error.message,true);}finally{if(b.isConnected)b.disabled=false;}
});
const originalHome=home;
home=function(){
  originalHome();
  $('#app').insertAdjacentHTML('afterbegin','<section class="portal-intro"><div class="eyebrow">Van vraag naar uitwerking</div><h1>Verken je idee of vraag.</h1><p>Laat je vraag uitwerken of gebruik je persoonlijke toegangscode.</p></section>');
  $('.portal-intro').insertAdjacentHTML('afterend','<section class="card narrow order-entry"><div class="eyebrow">Zonder toegangscode</div><h2>Van idee naar inzicht</h2><p>Vertel waar je over nadenkt en kies welke uitwerking je wilt ontvangen.</p><button data-order-action="begin"'+(boot.ordersAvailable?'':' disabled aria-describedby="orderingAvailability"')+'>Start met je idee of vraag</button>'+(boot.ordersDelayed?processingQueueNotice:'')+(boot.ordersAvailable?'':'<p id="orderingAvailability" class="notice">Online bestellen is tijdelijk niet beschikbaar. Je kunt hier nog geen opdracht indienen. Heb je al een toegangscode? Gebruik dan de code-ingang hieronder.</p>')+'</section>');
  if(savedOrder()||load('voucher'))$('#app').insertAdjacentHTML('beforeend','<section class="card narrow recent-case"><h2>Eerder begonnen op dit apparaat?</h2><p>Bekijk je eerdere traject of ga verder waar je gebleven was.</p><div class="row">'+(savedOrder()?'<button class="secondary" data-order-action="resumeOrder">Eerder traject bekijken</button>':'')+(load('voucher')?'<button class="secondary" data-order-action="resumeCase">Eerdere casus openen</button>':'')+'</div></section>');
};
const originalAdmin=admin;
admin=async function(){await originalAdmin();$('#app').insertAdjacentHTML('afterbegin','<p><button data-order-action="admin">Online bestellingen en factuurtaken</button></p>');};
async function restoreOrder(){
  const location=await new Promise(resolve=>google.script.url.getLocation(resolve)),params=new URLSearchParams(location.hash||'');
  let link=null;if(params.has('order')&&params.has('token')){link={orderId:params.get('order'),accessToken:params.get('token')};orderLocation(link.orderId,link.accessToken);}
  if(!link)return false;
  try{const r=await api({action:'orderStatus',...link});if(!r.acceptedAt)return false;await orderReceipt(r);return true;}catch(error){if(params.has('order')){message(error.message,true);return true;}return false;}
}

function showOwnerLogin(){if(boot.canOwnerLogin&&!user)$('#nav').insertAdjacentHTML('beforeend',' <button class="plain" data-order-action="ownerLogin">Beheer via mijn Google-eigenaarsaccount</button>');}
