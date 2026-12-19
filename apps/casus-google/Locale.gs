// Presentation only. Canonical catalogue, research input and existing accepted orders retain their wording.
const PORTAL_TRANSLATION_VERSION_='variana-en-1';
const PORTAL_ENGLISH_OFFERS_={audiences:{enterprise:'Enterprise',mkb:'SME',startup_scaleup:'Start-up, scale-up or individual'},products:{analyses:{name:'Market analyses',scope:['SWOT analysis','Competitor analysis','Stakeholder analysis','External environment analysis','Overall market analysis']},blueprint:{name:'Business plan / blueprint',scope:['The entire business landscape','The organisation needed to respond to it','Detailed business plan and organisational blueprint']},specialist:{name:'Specific question',scope:[]}},modules:{advice:'Advisory report',scenarios:'Scenario comparison',other:'Another specialist module'}};
function englishEuro_(cents){return new Intl.NumberFormat('en-GB',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100);}
function englishConsentTexts_(offer){return {
  termsAndCosts:'I agree to the Terms and conditions and Privacy notice. I understand that I am purchasing a service worth '+englishEuro_(offer.netCents)+' excluding VAT and agree to pay this amount. I understand that Variana incurs costs immediately after submission. Payment is afterwards by invoice, within '+offer.paymentTermDays+' calendar days after the invoice date.',
  directWaiver:'I want Variana to start work immediately after submission and therefore voluntarily waive my statutory right of withdrawal.'
};}
function acceptEnglishOrder_(order){
  const policy=varianaPolicyDocumentsEn_(),p=order.offer,labels=PORTAL_ENGLISH_OFFERS_;
  order.language='en';order.localeVersion=1;order.translationVersion=PORTAL_TRANSLATION_VERSION_;
  // The checked hash identifies the canonical source policy. Preserve the exact displayed English text at acceptance.
  order.policy={...order.policy,terms:policy.terms,privacy:policy.privacy};
  order.declarationTexts=englishConsentTexts_(p);
  order.consents.declarationTexts=order.declarationTexts;
  order.offerText={targetGroup:labels.audiences[p.packageId],product:labels.products[p.productId].name,scope:p.productId==='specialist'?[p.moduleType==='other'?(p.moduleName==='Specifieke vraag'?'Specific question':p.moduleName):labels.modules[p.moduleType]]:labels.products[p.productId].scope.slice()};
}
// v1 rendering stays stable for queued mail and accepted confirmations, even when the website dictionary changes.
function englishOrderContract_(v){
  const o=v.order,b=o.invoice,p=o.offer,a=o.consents,label=o.offerText;
  const price=o.priceDisplay==='net'?'Price '+englishEuro_(p.netCents)+' excluding VAT.':'Total '+englishEuro_(p.grossCents)+' including VAT. Excluding VAT '+englishEuro_(p.netCents)+'. VAT (21%) '+englishEuro_(p.vatCents)+'.';
  return [
    o.mode==='test'?'TEST — no payment obligation, invoice or actual research.':'VARIANA ORDER CONFIRMATION',
    'Order: '+v.id,'Accepted: '+new Date(o.acceptedAt).toISOString(),
    'Complexity level: '+label.targetGroup+'\nOutput: '+label.product+'\nScope: '+label.scope.join('; '),price,
    'Invoiced afterwards. Payment term: '+p.paymentTermDays+' calendar days after the invoice date. There is no online payment or direct debit.',
    'Invoice details:\n'+[b.name,b.company,b.email,b.street,b.postalCode+' '+b.city,'The Netherlands',b.kvk?'Chamber of Commerce '+b.kvk:'',b.vatId?'VAT ID '+b.vatId:''].filter(Boolean).join('\n'),
    'Start: immediate performance requested following submission and confirmation.',
    'Delivery: '+(p.deliveryWorkingDays?'within two working days':'within '+p.deliveryHours+' hours after the start')+'.',
    'Customer declarations actively checked on '+new Date(o.acceptedAt).toISOString()+':\n1. '+a.declarationTexts.termsAndCosts+'\n2. '+a.declarationTexts.directWaiver,
    'Original case:\n'+o.input.title+'\n\n'+v.description,o.policy.terms,o.policy.privacy
  ].join('\n\n');
}
function englishOrderMail_(v,type){
  const o=v.order,base={from:o.sender,to:[o.invoice.email]},label=o.offerText;
  if(type==='confirmation')return {...base,subject:'Variana — order confirmation '+v.id,text:englishOrderContract_(v)+'\n\nOrder status and withdrawal:\n'+orderStatusUrl_(v)};
  if(type==='started')return {...base,subject:'Variana — case started '+v.id,text:'Your Variana case has started.\n\nOrder: '+v.id+'\nComplexity level: '+label.targetGroup+'\nOutput: '+label.product+'\nScope: '+label.scope.join('; ')+'\nCase: '+v.case.id+'\nStart: '+new Date(v.case.startedAt).toISOString()+'\nDelivery '+(o.offer.deliveryWorkingDays?'within two working days':'within '+o.offer.deliveryHours+' hours after the start')+'. The result is checked internally first.\n\nOrder status:\n'+orderStatusUrl_(v)};
  if(type==='withdrawal')return {...base,subject:'Variana — withdrawal request received '+v.id,text:'We have received your withdrawal request.\n\nOrder: '+v.id+'\nReference: '+o.withdrawal.reference+'\nReceived: '+new Date(o.withdrawal.receivedAt).toISOString()+'\n'+(o.withdrawal.reviewRequired?'Variana will assess the request and any costs personally. The full amount is not automatically charged as cancellation costs.':'Work that has not started is blocked. The invoice task is on hold.')+'\n\nContact: '+o.policy.contact};
  throw Error('unknown_order_event');
}
