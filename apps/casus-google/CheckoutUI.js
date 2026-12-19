let checkoutChoice={},orderConceptInput=null;
function invoiceMarkup(b){const user=value=>'<span data-i18n-skip>'+esc(value)+'</span>';return '<pre data-i18n-legal>'+[b.name,b.company,b.email,b.street,b.postalCode+' '+b.city].filter(Boolean).map(user).join('\n')+'\n<span>Nederland</span>'+(b.kvk?'\n<span>KvK</span> '+user(b.kvk):'')+(b.vatId?'\n<span>Btw-id</span> '+user(b.vatId):'')+'</pre>';}
const deliveryCopy=p=>p.deliveryWorkingDays?'binnen twee werkdagen na de daadwerkelijke start (48 uur gerekend op werkdagen; weekenden en Nederlandse feestdagen tellen niet mee)':'binnen '+p.deliveryHours+' uur na de start';
function checkoutSteps(step){return '<ol class="checkout-steps" aria-label="Stappen">'+['Complexiteit','Uitwerking','Toelichting','Gegevens','Akkoord'].map((name,i)=>'<li'+(i+1===step?' aria-current="step"':'')+'>'+(i+1<step?'<button type="button" data-checkout-step="'+(i+1)+'">'+String(i+1).padStart(2,'0')+' '+name+'</button>':'<span>'+String(i+1).padStart(2,'0')+'</span> '+name)+'</li>').join('')+'</ol>';}
function checkoutTestNotice(){return orderCatalog.mode==='test'?'<p class="notice">Besloten beheertest: geen betaalverplichting, geen echte e-mail en geen echt onderzoek.</p>':'';}
function selectedProduct(){return orderCatalog.products.find(p=>p.id===checkoutChoice.productId);}
async function orderForm(preview=false){
  orderPreview=preview;orderCatalog=await api({action:'orderCatalog',preview,token});
  if(orderCatalog.checkoutVersion!==2)throw Error('De nieuwe route wordt bijgewerkt. Ververs deze pagina.');
  orderSubmission=uid('sub');orderDraft=null;orderInput=null;orderConceptInput=null;checkoutChoice={};orderAudience();
}
function orderAudience(){
  html(checkoutSteps(1)+'<section class="card"><div class="eyebrow">Stap 1 · Complexiteit</div><h1>Wat past bij jouw vraagstuk?</h1><p>Hoe omvangrijk en complex is je idee of vraag?</p>'+checkoutTestNotice()+'<form data-order-form="audience"><fieldset class="choice-list"><legend>Complexiteit</legend>'+orderCatalog.audiences.map(a=>'<label class="choice-card"><input type="radio" name="packageId" value="'+a.id+'" required '+(checkoutChoice.packageId===a.id?'checked':'')+'><span><strong>'+esc(a.name)+'</strong><span>'+esc(a.description)+'</span></span></label>').join('')+'</fieldset><button>Verder naar de uitwerking</button></form></section><button class="plain" data-view="home">Terug naar de casusomgeving</button>');
}
function orderProducts(){
  const audience=orderCatalog.audiences.find(a=>a.id===checkoutChoice.packageId);
  html(checkoutSteps(2)+'<section class="card"><div class="eyebrow">Stap 2 · Uitwerking</div><h1>Wat wil je laten uitwerken?</h1><p>Complexiteit: <strong>'+esc(audience.name)+'</strong>. Kies één uitwerking.</p>'+checkoutTestNotice()+'<form data-order-form="product"><fieldset class="choice-list"><legend>Jouw uitwerking</legend>'+orderCatalog.products.map(p=>{return '<label class="choice-card"><input type="radio" name="productId" value="'+p.id+'" required '+(checkoutChoice.productId===p.id?'checked':'')+'><span><strong>'+esc(p.id==='specialist'?'Een specifieke vraag uitwerken':p.name)+'</strong><span>'+esc(p.description)+'</span></span></label>';}).join('')+'</fieldset><button>Verder naar je toelichting</button></form></section><button class="plain" data-order-action="backAudience">Complexiteit aanpassen</button>');
}
function toggleSpecialist(){}
function checkoutIntakeCopy(productId){return {
  blueprint:{heading:'Beschrijf je product of dienst',title:'Naam van je product of dienst',label:'Je product of dienst',guide:'Beschrijf het product of de dienst die de markt moet gaan bedienen zo goed mogelijk. Beschrijf uitsluitend het product of de dienst; geef hier geen informatie over doelgroepen, organisaties of andere onderwerpen.'},
  analyses:{heading:'Geef informatie voor de vijf analyses',title:'Titel van je vraagstuk',label:'Informatie voor de vijf analyses',guide:'Geef zo veel mogelijk informatie over je dienst of product, de organisatie, doelgroepen, behoeften, problemen en oplossingen, het team en andere relevante informatie.'},
  specialist:{heading:'Licht je vraagstuk toe',title:'Je concrete vraag',label:'Je informatie en toelichting',guide:'Geef zo veel mogelijk informatie over je situatie en deel de concrete vraag waar je mee zit.'}
}[productId];}
function restoreCheckoutFields(selector,data){if(data)for(const [key,val]of Object.entries(data)){const el=document.querySelector(selector+' [name="'+key+'"]');if(el)el.value=val;}}
function rememberOrderConcept(){const form=document.querySelector('[data-order-form="concept"]');if(form)orderConceptInput=Object.fromEntries(new FormData(form));}
function rememberOrderDetails(){const form=document.querySelector('[data-order-form="draft"]');if(form)orderInput=Object.fromEntries(new FormData(form));}
function orderConcept(){
  const p=selectedProduct(),copy=checkoutIntakeCopy(p.id);
  html(checkoutSteps(3)+'<section class="card"><div class="eyebrow">Stap 3 · Toelichting</div><h1>'+esc(copy.heading)+'</h1><p id="conceptGuide">'+esc(copy.guide)+'</p>'+checkoutTestNotice()+'<form data-order-form="concept">'+field('title',copy.title,'text','maxlength="200"')+'<label class="field">'+esc(copy.label)+'<textarea name="description" maxlength="50000" aria-describedby="conceptGuide" required></textarea></label><button>Verder naar je gegevens</button></form></section><button class="plain" data-order-action="backProducts">Uitwerking aanpassen</button>');
  restoreCheckoutFields('[data-order-form="concept"]',orderConceptInput);
}
function orderDetails(){
  html(checkoutSteps(4)+'<section class="card compact-details"><div class="eyebrow">Stap 4 · Gegevens</div><h1>Naar wie kunnen we het opsturen?</h1><p>Vul je naam, e-mailadres en adres in.</p>'+checkoutTestNotice()+'<form data-order-form="draft"><div class="grid">'+field('name','Je naam','text','autocomplete="name" maxlength="120"')+field('email','Je e-mailadres','email','autocomplete="email" maxlength="254"')+field('street','Straat en huisnummer','text','autocomplete="street-address" maxlength="200"')+field('postalCode','Postcode','text','autocomplete="postal-code" maxlength="7"')+field('city','Plaats','text','autocomplete="address-level2" maxlength="120"')+'</div><details><summary>Organisatiegegevens (optioneel)</summary><div class="grid optional-company"><label class="field">Organisatienaam<input name="company" maxlength="200" autocomplete="organization"></label><label class="field">KvK-nummer<input name="kvk" maxlength="8" inputmode="numeric"></label><label class="field">Btw-id<input name="vatId" maxlength="20"></label></div></details><label class="sr" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><button>Bekijk je overzicht</button></form></section><button class="plain" data-order-action="backConcept">Terug naar je toelichting</button>');
  restoreCheckoutFields('[data-order-form="draft"]',orderInput);
}
function rememberCheckoutChoices(){
  const a=document.querySelector('[data-order-form="audience"]');if(a){const f=new FormData(a);if(f.get('packageId'))checkoutChoice.packageId=f.get('packageId');}
  const p=document.querySelector('[data-order-form="product"]');if(p){const f=new FormData(p);if(f.get('productId')){checkoutChoice.productId=f.get('productId');checkoutChoice.moduleType=checkoutChoice.productId==='specialist'?'other':null;checkoutChoice.moduleName=checkoutChoice.productId==='specialist'?'Specifieke vraag':null;}}
  rememberOrderConcept();rememberOrderDetails();
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-checkout-step]');if(!b)return;e.preventDefault();rememberCheckoutChoices();orderSubmission=uid('sub');orderDraft=null;const step=Number(b.dataset.checkoutStep);if(step===1)orderAudience();else if(step===2)orderProducts();else if(step===3)orderConcept();else if(step===4)orderDetails();});
function checkoutRequestButton(r){
  if(r.mode==='test')return '<button>Proefbestelling zonder kosten</button>';
  const product=r.offer.product;
  return '<button class="order-submit"><span class="order-submit-title">'+esc('Start '+product)+'</span><small class="order-submit-obligation">met betalingsverplichting</small></button>';
}
function orderSummary(r){
  orderDraft=r;const b=r.invoice,p=r.offer,terms=esc(r.consentTexts.termsAndCosts).replace('Algemene voorwaarden','<a href="#algemene-voorwaarden" data-order-action="viewTerms">Algemene voorwaarden</a>').replace('Privacyverklaring','<a href="#privacyverklaring" data-order-action="viewPrivacy">Privacyverklaring</a>').replace(/€\s*[\d.,]+/,amount=>'<span>'+amount+'</span>').replace(/binnen (\d+) kalenderdagen/,(_,days)=>'binnen <span>'+days+'</span> kalenderdagen');
  html(checkoutSteps(5)+'<section class="card"><div class="eyebrow">Stap 5 · Controleer en bevestig</div><h1>Jouw overzicht</h1><h2>'+esc(p.product)+'</h2><p>Complexiteit: '+esc(p.targetGroup)+'<br>Scope: '+esc(p.scope.join('; '))+'</p><p>Levertijd: twee werkdagen.</p>'+'<h2 data-i18n-skip>'+esc(r.input.title)+'</h2><pre>'+esc(orderConceptInput.description)+'</pre><h2>Jouw gegevens</h2>'+invoiceMarkup(b)+'<div class="row"><button class="secondary" data-order-action="editConcept">Toelichting aanpassen</button><button class="secondary" data-order-action="edit">Gegevens aanpassen</button></div></section><section class="card"><h2>Klaar om te starten?</h2><p>Via de links hieronder kun je de actuele bestelvoorwaarden en privacy-informatie lezen en bewaren.</p><form data-order-form="confirm">'+checkField('termsAndCosts',terms,'required')+checkField('directWaiver',esc(r.consentTexts.directWaiver),'required')+checkoutRequestButton(r)+'<p class="muted">'+(r.mode==='test'?'Deze beheertest start geen echt onderzoek en maakt geen echte factuurtaak.':'De uitvoering start direct.')+'</p></form></section>');
}
function showOrderPolicy(kind){$('#detailContent').innerHTML='<h2>'+(kind==='terms'?'Algemene voorwaarden':'Privacyverklaring')+'</h2>'+(kind==='terms'?'<p>Hier staan de actuele bestelvoorwaarden voor deze bestelling.</p>':'')+'<pre data-i18n-legal>'+esc(kind==='terms'?orderDraft.policy.terms:orderDraft.policy.privacy)+'</pre><button class="secondary" data-order-action="downloadPolicy">Voorwaarden en privacy-informatie downloaden</button>';$('#detail').showModal();}
document.addEventListener('change',e=>{if(['productId','moduleType'].includes(e.target.name))toggleSpecialist();});
