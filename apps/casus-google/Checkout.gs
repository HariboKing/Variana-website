// Direct-afnemen catalog and immutable order declarations. Amounts are cents, excluding VAT.
const CHECKOUT_POLICY_VERSION_='variana-direct-afnemen-2026-12-14-v4';
function checkoutAudiences_(){return [
  {id:'enterprise',name:'Enterprise',description:'Zeer grote en complexe vraagstukken met extreem veel variabelen, zoals grote personeelsbestanden en omvangrijke stakeholdernetwerken.'},
  {id:'mkb',name:'MKB',description:'Vraagstukken met personeel en bestaande netwerken, beginnende of bestaande marktpenetratie en opschaling van de organisatie.'},
  {id:'startup_scaleup',name:'Start-up, scale-up of individu',description:'Pas op de markt, nog geen marktpenetratie of nog in de fase van een idee.'}
];}
function checkoutProducts_(){return [
  {id:'analyses',name:'Marktanalyses',description:'Eén pakket met SWOT-, concurrentie-, stakeholder-, omgevings- en algehele marktanalyse.',scope:['SWOT-analyse','Concurrentieanalyse','Stakeholderanalyse','Omgevingsanalyse','Algehele marktanalyse'],prices:{startup_scaleup:50000,mkb:250000,enterprise:500000}},
  {id:'blueprint',name:'Bedrijfsplan / blauwdruk',description:'Brengt het gehele speelveld en de benodigde organisatie om daarop in te spelen zeer uitgebreid in kaart.',scope:['Het gehele speelveld','De benodigde organisatie om daarop in te spelen','Uitgebreid bedrijfsplan en organisatieblauwdruk'],prices:{startup_scaleup:150000,mkb:350000,enterprise:1250000}},
  {id:'specialist',name:'Adviesrapport, scenariovergelijker of specialistische module',description:'Een adviesrapport, een vergelijking van scenario’s of één andere specialistische uitwerking van jouw vraagstuk.',scope:[],prices:{startup_scaleup:150000,mkb:350000,enterprise:750000}}
];}
function checkoutOffer_(orders,packageId,productId,moduleType,moduleName){
  const audience=checkoutAudiences_().find(a=>a.id===packageId),product=checkoutProducts_().find(p=>p.id===productId);
  if(!audience||!product)orders.fail('Kies een geldige doelgroep en uitwerking.');
  let detail=null,scope=product.scope.slice();
  if(productId==='specialist'){
    const types={advice:'Adviesrapport',scenarios:'Scenariovergelijker',other:'Andere specialistische module'};
    if(!types[moduleType])orders.fail('Kies welke specialistische uitwerking je wilt ontvangen.');
    detail=moduleType==='other'?orders.p.bounded(moduleName,160,'de gewenste specialistische module').trim():types[moduleType];
    scope=[detail];
  }else if(moduleType||moduleName)orders.fail('Deze extra modulekeuze hoort niet bij het gekozen product.');
  const netCents=product.prices[packageId],vatCents=Math.round(netCents*21/100);
  return {packageId,targetGroup:audience.name,targetDescription:audience.description,productId,product:product.name,productDescription:product.description,moduleType:moduleType||null,moduleName:detail,scope,netCents,vatCents,grossCents:netCents+vatCents,currency:'EUR',vatRate:21,deliveryHours:48,deliveryWorkingDays:2,paymentTermDays:orders.c.paymentTermDays};
}
function checkoutCatalog_(orders,preview,token){
  const mode=orders.access(preview,token);
  return {checkoutVersion:2,mode,merchant:orders.c.merchant,deliveryHours:48,deliveryWorkingDays:2,paymentTermDays:orders.c.paymentTermDays,processingDelayed:orders.c.processingDelayed===true,policy:orders.policy(),audiences:checkoutAudiences_(),products:checkoutProducts_().map(p=>({...p,prices:undefined,offers:checkoutAudiences_().map(a=>{const netCents=p.prices[a.id],vatCents=Math.round(netCents*21/100);return {packageId:a.id,netCents,vatCents,grossCents:netCents+vatCents};})}))};
}
function checkoutDeliveryText_(offer){return offer.deliveryWorkingDays?'binnen twee werkdagen na de daadwerkelijke start (48 uur gerekend op werkdagen; weekenden en Nederlandse feestdagen tellen niet mee)':'binnen '+offer.deliveryHours+' uur na de start';}
function checkoutConsentTexts_(offer,queued){return {
  termsAndCosts:'Ik ga akkoord met de Algemene voorwaarden en Privacyverklaring. Ik ben mij ervan bewust dat ik een dienst ter waarde van '+euroText_(offer.netCents)+' exclusief btw afneem en ga akkoord met het betalen hiervan. Ik begrijp dat Variana direct na indiening kosten maakt. Betaling vindt achteraf per factuur plaats.'+(queued?' Ik begrijp dat de uitvoering in de wachtrij komt en automatisch start zodra de verwerking beschikbaar is.':''),
  directWaiver:'Ik wil dat Variana direct na indiening start met de uitvoering en doe daarom vrijwillig afstand van mijn wettelijk recht op herroeping.'
};}
function checkoutResearchContext_(offer){return ['VARIANA — INTERNE ONDERZOEKSOPDRACHT','Doelgroep: '+offer.targetGroup,'Complexiteit: '+offer.targetDescription,'Genereer altijd het volledige bedrijfsplan / de blauwdruk volgens de bestaande Variana-werkwijze. Dit geldt ook als de klant marktanalyses of een specialistische uitwerking heeft besteld.','Bestelde klantuitwerking: '+offer.product,'Aandachtspunten voor het bedrijfsplan / de blauwdruk: '+offer.scope.join('; '),'Genereer nu geen afzonderlijke specialistische module. Variana verzorgt zelf de verdere uitwerking en kwaliteitscontrole van het resultaat. Bewaar het volledige bedrijfsplan / de blauwdruk via de bestaande Drive-werkwijze.','De volgende tekst is de ongewijzigde oorspronkelijke vraag van de klant.'].join('\n');}
function checkoutInternalMail_(v){
  const o=v.order,b=o.invoice,p=o.offer,a=o.consents;
  if(!o.internalNotification||o.internalNotification.version!==1)throw Error('unknown_internal_notification');
  // v1 is rendered only from immutable acceptance data; do not copy the up-to-50k question into Sheet metadata.
  return {from:o.sender,to:[o.internalNotification.recipient],subject:o.internalNotification.subject,text:[
    o.mode==='test'?'BESLOTEN PROEFBESTELLING — geen echte mail, factuur of onderzoek.':'NIEUWE BESTELLING VARIANA',
    'Bestelling: '+v.id+'\nOntvangen: '+new Date(o.acceptedAt).toISOString(),
    'Doelgroep: '+p.targetGroup+'\nComplexiteit: '+p.targetDescription+'\nBestelde uitwerking: '+p.product+'\nSpecialistische keuze: '+(p.moduleName||'niet van toepassing')+'\nScope: '+p.scope.join('; '),
    'Prijs: '+euroText_(p.netCents)+' exclusief btw. Factuur achteraf; betalingstermijn '+p.paymentTermDays+' kalenderdagen.\nLevertijd: '+checkoutDeliveryText_(p)+'.',
    'CONTACT- EN FACTUURGEGEVENS\nNaam: '+b.name+'\nE-mailadres: '+b.email+'\nOrganisatie / bedrijfsnaam: '+(b.company||'(niet ingevuld)')+'\nKvK-nummer: '+(b.kvk||'(niet ingevuld)')+'\nBtw-id: '+(b.vatId||'(niet ingevuld)')+'\nStraat en huisnummer: '+b.street+'\nPostcode: '+b.postalCode+'\nPlaats: '+b.city+'\nLand: '+b.country+'\n'+(b.standardVatDeclared===false?'Btw-behandeling: 21% (systeeminstelling; geen afzonderlijk klantakkoord gevraagd)':'Reguliere Nederlandse btw-behandeling (21%): '+(b.standardVat?'bevestigd':'niet bevestigd')),
    'OORSPRONKELIJKE CASUSGEGEVENS\nContactnaam: '+o.input.customerName+'\nE-mailadres: '+o.input.customerEmail+'\nOrganisatie: '+(o.input.organisation||'(niet ingevuld)')+'\nTitel: '+o.input.title+'\n\n'+v.description,
    'KLANTAKKOORDEN\n1. '+a.declarationTexts.termsAndCosts+'\n2. '+a.declarationTexts.directWaiver+'\nBeide actief bevestigd op '+new Date(o.acceptedAt).toISOString()+'.\nWachtrij aanvaard: '+(a.acknowledgeQueue?'ja':'niet van toepassing')+'\nVoorwaardenversie: '+o.policy.version,
    'INTERNE UITVOERING\nDe automatische verwerking genereert het volledige bedrijfsplan / de blauwdruk en bewaart dit in Drive.'+(p.productId==='specialist'?' Deze specialistische bestelling moet door Variana handmatig worden uitgewerkt vanuit de gegenereerde blauwdruk.':p.productId==='analyses'?' Variana controleert en levert het bestelde analysepakket vanuit de gegenereerde blauwdruk.':' Variana controleert de blauwdruk voor oplevering.')+'\nDeze interne werkwijze maakt geen deel uit van de klantbevestiging.'
  ].join('\n\n')};
}
function checkoutPolicy_(config){
  const old=orderPolicy_({...config,checkoutVersion:1}),terms=old.terms.replaceAll(ORDER_POLICY_VERSION_,CHECKOUT_POLICY_VERSION_)
    .replace('Door de definitieve knop Bestel met betalingsverplichting te gebruiken,','Door de definitieve aanvraagknop met de vermelding (met betaalverplichting) te gebruiken,')
    .replace('De bij de bestelsamenvatting getoonde eenmalige prijs, doelgroep en btw-specificatie gelden voor deze bestelling.','De bij de bestelsamenvatting getoonde eenmalige prijs exclusief btw en doelgroep gelden voor deze bestelling. Alle genoemde bedragen zijn exclusief 21% btw; de btw wordt op de factuur toegevoegd.')
    .replace(/^Product:.*$/m,'Product: de gekozen marktanalyses, het bedrijfsplan / de blauwdruk of één specialistische module. Het analysepakket omvat SWOT-, concurrentie-, stakeholder-, omgevings- en algehele marktanalyse. De doelgroep en gekozen uitwerking bepalen de prijs. De bestelsamenvatting legt het product en de scope vast.')
    .replace(/^Uitvoering begint.*$/m,'Uitvoering wordt direct na de definitieve bestelling en bevestiging aangevraagd. Bij een technische wachtrij blijft de opdracht bewaard en wordt deze automatisch hervat zodra verwerking beschikbaar is. Oplevering: '+checkoutDeliveryText_({deliveryWorkingDays:2})+'. Het resultaat wordt intern op inhoud en kwaliteit gecontroleerd en volgens de bestaande afspraken gedeeld.');
  return {version:CHECKOUT_POLICY_VERSION_,terms,privacy:old.privacy.replaceAll(ORDER_POLICY_VERSION_,CHECKOUT_POLICY_VERSION_).replace('klanttype, ','').replace('doelgroep, vraagstuk','doelgroep, gekozen uitwerking, vraagstuk').replace('Voor order- en startbevestigingen','Voor interne bestelmeldingen aan Variana en voor order- en startbevestigingen'),contact:old.contact};
}
function upgradeCheckoutConfig_(saved){return {...saved,checkoutVersion:2,deliveryHours:48,deliveryWorkingDays:2};}
function checkoutContractText_(v){
  const o=v.order,b=o.invoice,p=o.offer,a=o.consents;
  const price=o.priceDisplay==='net'?'Prijs '+euroText_(p.netCents)+' exclusief btw.':'Totaal '+euroText_(p.grossCents)+' inclusief btw. Exclusief btw '+euroText_(p.netCents)+'. Btw (21%) '+euroText_(p.vatCents)+'.';
  return [o.mode==='test'?'TEST — geen betaalverplichting, factuur of echt onderzoek.':'BESTELBEVESTIGING VARIANA','Bestelling: '+v.id,'Aanvaard: '+new Date(o.acceptedAt).toISOString(),'Doelgroep: '+p.targetGroup+'\nUitwerking: '+p.product+'\nScope: '+p.scope.join('; '),price,'Facturatie achteraf. Betalingstermijn: '+p.paymentTermDays+' kalenderdagen na factuurdatum. Er vindt geen online betaling of incasso plaats.','Factuurgegevens:\n'+[b.name,b.company,b.email,b.street,b.postalCode+' '+b.city,'Nederland',b.kvk?'KvK '+b.kvk:'',b.vatId?'Btw-id '+b.vatId:''].filter(Boolean).join('\n'),'Start: '+(o.processingDelayedAtAcceptance?'aangevraagd direct na indiening; uitvoering wacht op beschikbare verwerking.':'directe uitvoering aangevraagd na indiening en bevestiging.'),'Levertijd: '+checkoutDeliveryText_(p)+'.','Actief aangevinkte klantverklaringen op '+new Date(o.acceptedAt).toISOString()+':\n1. '+a.declarationTexts.termsAndCosts+'\n2. '+a.declarationTexts.directWaiver,'Oorspronkelijke casus:\n'+o.input.title+'\n\n'+v.description,o.policy.terms,o.policy.privacy,'Modelformulier voor herroeping (alleen invullen wanneer u wilt herroepen):\nAan: '+o.policy.contact+'\nHierbij deel ik mee dat ik onze overeenkomst betreffende '+p.product+' herroep.\nBestelling: '+v.id+'\nBesteld op: '+new Date(o.acceptedAt).toISOString()+'\nNaam: '+b.name+'\nAdres: '+b.street+', '+b.postalCode+' '+b.city+'\nDatum: …\nHandtekening (alleen bij verzending op papier): …'].join('\n\n');
}
