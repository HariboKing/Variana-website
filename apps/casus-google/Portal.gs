class PortalError_ extends Error {}
class PortalCore_ {
  constructor(store, config, crypto, now) { this.s=store;this.c=config;this.k=crypto;this.now=now; }
  fail(message){throw new PortalError_(message);}
  hash(kind,text){return this.k.hash(kind,String(text));}
  eq(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
  email(text){const e=String(text||'').trim().toLowerCase();if(e.length>254||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(e))this.fail('Controleer het e-mailadres.');return e;}
  bounded(value,n,label,required=true){const t=String(value||'');if((required&&!t.trim())||t.includes('\0')||Array.from(t).length>n)this.fail('Controleer '+label+' (maximaal '+n+' tekens).');return t;}
  id(value,prefix){if(typeof value!=='string'||!new RegExp('^'+prefix+'_[a-f0-9]{32}$').test(value))this.fail('Vernieuw het formulier en probeer opnieuw.');return value;}
  browser(value){if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))this.fail('Vernieuw deze pagina.');return this.hash('browser',value);}
  userByEmail(email){return this.s.users().find(u=>u.email===email);}
  saveUser(u){this.s.saveUser(u);return u;}
  throttle(u){u.loginAttempts=(u.loginAttempts||[]).filter(t=>t>this.now-900000);if(u.loginAttempts.length>=5)this.fail('Te veel aanmeldpogingen. Probeer het over vijftien minuten opnieuw.');u.loginAttempts.push(this.now);this.saveUser(u);}
  loginInfo(email){email=this.email(email);const u=this.userByEmail(email);return {salt:u?u.salt:this.hash('unknown-salt',email).slice(0,32),iterations:600000};}
  session(u){const token=this.k.random();u.sessions=(u.sessions||[]).filter(s=>s.expires>this.now).slice(-4);u.sessions.push({hash:this.hash('session',token),expires:this.now+28800000});u.loginAttempts=[];this.saveUser(u);return {token,user:{id:u.id,email:u.email,name:u.name,role:u.role}};}
  login(email,proof){const u=this.userByEmail(this.email(email));if(!u||!u.active)this.fail('E-mailadres of wachtwoord is niet geldig.');this.throttle(u);if(!u.passwordHash||!this.eq(u.passwordHash,this.hash('password',String(proof))))this.fail('E-mailadres of wachtwoord is niet geldig.');return this.session(u);}
  actor(token,admin=false){if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))this.fail('Log opnieuw in.');const h=this.hash('session',token);const u=this.s.users().find(x=>x.active&&(x.sessions||[]).some(z=>z.expires>this.now&&this.eq(z.hash,h)));if(!u)this.fail('Log opnieuw in.');if(admin&&u.role!=='admin')this.fail('Je hebt geen toegang tot deze functie.');return u;}
  logout(token){const u=this.actor(token),h=this.hash('session',token);u.sessions=u.sessions.filter(s=>!this.eq(s.hash,h));this.saveUser(u);return true;}
  invite(token,email,name){this.actor(token,true);email=this.email(email);let u=this.userByEmail(email);if(u&&u.role==='admin')this.fail('Het beheerdersaccount kan hier niet worden aangepast.');if(!u)u={id:this.k.id('usr'),email,name:this.bounded(name,120,'de naam'),role:'seller',active:true,salt:this.k.id('salt').slice(5),sessions:[]};const invite=this.k.random();u.inviteHash=this.hash('invite',invite);u.inviteUntil=this.now+604800000;u.sessions=[];u.passwordHash=null;this.saveUser(u);return {email:u.email,name:u.name,activation:invite};}
  activate(email,activation,proof){const u=this.userByEmail(this.email(email));if(!u||!u.active)this.fail('Deze activatie is niet beschikbaar.');this.throttle(u);if(u.inviteUntil<this.now||!u.inviteHash||!this.eq(u.inviteHash,this.hash('invite',String(activation))))this.fail('Deze activatie is niet beschikbaar.');if(!/^[a-f0-9]{64}$/.test(proof||''))this.fail('Kies een nieuw wachtwoord.');u.passwordHash=this.hash('password',proof);u.inviteHash=null;u.inviteUntil=0;return this.session(u);}
  toggleSeller(token,id,active){this.actor(token,true);const u=this.s.users().find(x=>x.id===id);if(!u||u.role!=='seller')this.fail('Deze verkoper bestaat niet.');u.active=active===true;u.sessions=[];this.saveUser(u);return true;}
  code(v){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';const bytes=this.k.bytes('voucher-code',v.id);let out='';for(let i=0;i<24;i++)out+=alphabet[bytes[i]&31];return out.match(/.{6}/g).join('-');}
  normalized(code){const s=String(code||'').toUpperCase().replace(/[-\s]/g,'');if(!/^[A-HJ-NP-Z2-9]{24}$/.test(s))this.fail('Deze toegangscode is niet geldig.');return s;}
  sellerVoucher(token,id){const u=this.actor(token),v=this.s.vouchers().find(x=>x.id===id);if(!v||(v.sellerId!==u.id&&u.role!=='admin'))this.fail('Deze code is niet beschikbaar.');return {id:v.id,createdAt:v.createdAt,state:v.state,code:['available','claimed'].includes(v.state)?this.code(v):null};}
  issue(token,issueId){const u=this.actor(token);this.id(issueId,'iss');let old=this.s.vouchers().find(v=>v.issueId===issueId);if(old){if(old.sellerId!==u.id)this.fail('Deze aanvraag is niet beschikbaar.');return this.sellerVoucher(token,old.id);}const recent=this.s.vouchers().filter(v=>v.sellerId===u.id&&v.createdAt>this.now-3600000);if(recent.length>=30)this.fail('Er zijn dit uur al dertig codes gemaakt.');const v={id:this.k.id('vch'),sellerId:u.id,issueId,state:'available',createdAt:this.now,claimHash:null,claimUntil:0,case:null};v.codeHash=this.hash('voucher',this.normalized(this.code(v)));this.s.saveVoucher(v);return this.sellerVoucher(token,v.id);}
  claim(code,browser){const bh=this.browser(browser),ch=this.hash('voucher',this.normalized(code));const v=this.s.vouchers().find(x=>this.eq(x.codeHash,ch));if(!v||v.state==='revoked')this.fail('Deze toegangscode is niet beschikbaar.');if(v.case){if(this.eq(v.claimHash,bh))return this.receipt(v);this.fail('Deze code is al in gebruik. Neem contact op met Variana.');}if(v.state==='claimed'&&v.claimUntil>this.now&&!this.eq(v.claimHash,bh))this.fail('Deze code is al geopend in een andere browser.');v.claimHash=bh;v.claimUntil=this.now+86400000;v.state='claimed';this.s.saveVoucher(v);return {voucherId:v.id,state:v.state};}
  claimed(voucherId,browser){const v=this.s.vouchers().find(x=>x.id===voucherId),bh=this.browser(browser);if(!v||!this.eq(v.claimHash,bh)||(!v.case&&v.claimUntil<this.now))this.fail('Open je toegangscode opnieuw.');return v;}
  input(data){return {customerName:this.bounded(data.customerName,120,'je naam'),customerEmail:this.email(data.customerEmail),organisation:this.bounded(data.organisation,200,'de organisatie',false),title:this.bounded(data.title,200,'de titel'),description:this.bounded(data.description,50000,'de casusomschrijving')};}
  receipt(v){return {voucherId:v.id,id:v.case.id,state:v.case.state,createdAt:v.case.createdAt};}
  status(voucherId,browser){const v=this.claimed(voucherId,browser);return v.case?this.receipt(v):{voucherId:v.id,state:v.state};}
  prepare(voucherId,browser,requestId,data){this.id(requestId,'req');const input=this.input(data),v=this.claimed(voucherId,browser),payloadHash=this.hash('payload',JSON.stringify(input));if(v.case){if(v.case.requestId===requestId&&!this.eq(v.case.payloadHash,payloadHash))this.fail('Deze aanvraag is eerder met andere gegevens verstuurd. Neem contact op met Variana.');return {fresh:false,receipt:this.receipt(v)};}if(v.state!=='claimed')this.fail('Deze toegangscode is niet beschikbaar.');if(!this.c.live)this.fail('Nieuwe casussen zijn tijdelijk uitgeschakeld. Je code is niet verbruikt.');v.case={id:this.k.id('VAR'),requestId,payloadHash,state:'submitting',createdAt:this.now,updatedAt:this.now,agentId:this.c.agentId,agentVersion:this.c.agentVersion,customerName:input.customerName,customerEmail:input.customerEmail,organisation:input.organisation,title:input.title,sessionId:null};v.description=input.description;v.state='submitting';this.s.saveVoucher(v);const saved=this.s.fullVoucher(v.id);if(!saved||!saved.case||saved.case.requestId!==requestId||saved.case.payloadHash!==payloadHash||saved.description!==input.description)throw Error('reservation_verification_failed');return {fresh:true,voucher:v,receipt:this.receipt(v)};}
  finish(voucherId,response){
    const v=this.s.vouchers().find(x=>x.id===voucherId);if(!v||!v.case)throw Error('missing_reservation');
    if(v.case.state==='started')return this.receipt(v);
    if(!['submitting','uncertain'].includes(v.case.state))this.fail('Deze aanvraag kan niet worden bevestigd.');
    const c=v.case,session=response.data&&response.data.id,error=response.data&&response.data.error;
    // Keep diagnostics without persisting provider messages that could echo private input.
    c.providerStatus=Number.isInteger(response.status)?response.status:0;
    c.providerErrorType=error&&/^[a-z_]{1,60}$/.test(error.type||'')?error.type:null;
    c.providerFailure=null;
    if(response.status>=200&&response.status<300&&typeof session==='string'&&/^sesn_[A-Za-z0-9]+$/.test(session)){
      const collision=this.s.vouchers().find(x=>x.id!==v.id&&x.case&&x.case.sessionId===session);if(collision)throw Error('session_already_registered');
      c.state='started';c.sessionId=session;c.startedAt=this.now;
      if(c.creditRecovery){c.creditRecovery.active=false;c.creditRecovery.resolvedAt=this.now;}
    }else{
      // Only this explicit pre-execution HTTP rejection is safe to retry automatically.
      const lowCredit=v.source==='internet'&&!session&&!c.sessionId&&response.status===400&&error&&error.type==='invalid_request_error'&&/^Your credit balance is too low to access the (?:Anthropic|Claude) API(?:[.!]|$)/i.test(String(error.message||'').trim());
      c.state=lowCredit?'waiting_credit':[400,401,403,404,413,422,429].includes(response.status)?'rejected':'uncertain';
      c.providerFailure=lowCredit?'insufficient_credit':c.state==='rejected'?'http_rejection':'unconfirmed';
      if(lowCredit)c.creditRecovery={...(c.creditRecovery||{}),active:true,verified:true,firstRejectedAt:c.creditRecovery&&c.creditRecovery.firstRejectedAt||this.now,nextAttemptAt:this.now+300000};
      else if(c.creditRecovery)c.creditRecovery.active=false;
    }
    v.state=c.state;c.updatedAt=this.now;c.providerRequestId=response.requestId||null;this.s.saveVoucher(v);return this.receipt(v);
  }
  revoke(token,id,release){this.actor(token,true);const v=this.s.vouchers().find(x=>x.id===id);if(!v||v.case||!['available','claimed'].includes(v.state))this.fail('Deze code heeft al een aanvraag of is ingetrokken.');v.state=release?'available':'revoked';v.claimHash=null;v.claimUntil=0;this.s.saveVoucher(v);return true;}
  reconcile(token,id,response){this.actor(token,true);const v=this.s.vouchers().find(x=>x.id===id);if(!v||!v.case||response.status!==200||!response.data||!/^sesn_[A-Za-z0-9]+$/.test(response.data.id||'')||(response.data.metadata||{}).portal_request_id!==v.case.id)this.fail('De bestaande Claude-sessie komt niet overeen met deze aanvraag.');return this.finish(id,response);}
  isSellerCase(voucher) {
    return Boolean(voucher?.case) && voucher.source !== 'internet';
  }
  cancelSale(token, id, confirmed) {
    const admin = this.actor(token, true);
    const voucher = this.s.vouchers().find(v => v.id === id);
    if (!this.isSellerCase(voucher)) this.fail('Deze verkoop is niet beschikbaar.');
    if (confirmed !== true) this.fail('Bevestig de annulering van deze verkoop.');

    // Keep the recorded provider status for work that was or may have been started.
    if (!voucher.saleCancellation) {
      voucher.saleCancellation = { at: this.now, by: admin.id };
      this.s.saveVoucher(voucher);
    }
    return voucher.saleCancellation;
  }
  admin(token) {
    this.actor(token, true);
    const users = this.s.users().map(u => ({id:u.id,email:u.email,name:u.name,role:u.role,active:u.active}));
    const vouchers = this.s.vouchers().filter(v => v.source !== 'internet');
    const sales = users.map(u => ({
      id: u.id,
      name: u.name,
      count: vouchers.filter(v => v.sellerId === u.id && v.case?.state === 'started' && !v.saleCancellation).length
    }));
    return {
      users,
      sales,
      vouchers: vouchers.map(v => ({
        id: v.id,
        sellerId: v.sellerId,
        state: v.state,
        createdAt: v.createdAt,
        saleCancelled: Boolean(v.saleCancellation),
        canCancelSale: this.isSellerCase(v) && !v.saleCancellation,
        case: v.case ? {
          id: v.case.id,
          state: v.case.state,
          title: v.case.title,
          customerName: v.case.customerName,
          customerEmail: v.case.customerEmail,
          createdAt: v.case.createdAt,
          sessionId: v.case.sessionId
        } : null
      }))
    };
  }
  detail(token, id) {
    this.actor(token, true);
    const voucher = this.s.fullVoucher(id);
    if (!voucher || !voucher.case) this.fail('Deze aanvraag bestaat niet.');
    return {
      id: voucher.id,
      sellerId: voucher.sellerId,
      sellerName: this.s.users().find(u => u.id === voucher.sellerId)?.name || '',
      case: voucher.case,
      description: voucher.description,
      canCancelSale: this.isSellerCase(voucher) && !voucher.saleCancellation,
      saleCancellation: voucher.saleCancellation || null
    };
  }
}


const OWNER_GOOGLE_='randykok@outlook.com';
const AGENT_ID_='agent_015htfm3CssfGBoqBjmYtA5J';
// VARIANA IFRAME PATCH START
function doGet(e){
  const p=e&&e.parameter||{};
  if(p.probe)return ContentService.createTextOutput(JSON.stringify({application:'variana-casusportaal',probe:String(p.probe).slice(0,80),googleOwner:owner_()})).setMimeType(ContentService.MimeType.JSON);
  const en=p.lang==='en',page=HtmlService.createHtmlOutputFromFile('Page');
  if(en)page.setContent(page.getContent().replace('<html lang="nl">','<html lang="en" data-initial-language="en">'));
  // Preserve Google's ordinary framing protection unless the explicit embedded
  // presentation is requested. No change to RPC, settings, orders or triggers.
  if(p.embed==='variana-v1'&&/^[a-f0-9]{32}$/.test(p.frame_nonce||'')){
    const embedded=varianaIframeHtml_(page.getContent(),p.frame_nonce);
    if(!embedded)return HtmlService.createHtmlOutput('<!doctype html><html lang="nl"><head><title>Casusomgeving</title></head><body><main><p>Insluiting is niet beschikbaar. Open de casusomgeving rechtstreeks.</p></main></body></html>').setTitle('Variana');
    page.setContent(embedded).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return page.setTitle(en?'Variana · Case portal':'Variana · Casusomgeving').setFaviconUrl('https://variana.nl/assets/images/variana-mark.png').addMetaTag('viewport','width=device-width, initial-scale=1');
}

function varianaIframeHtml_(content,nonce){
  if(!/^[a-f0-9]{32}$/.test(nonce||'')||!content.includes('</head>')||!content.includes('<body>'))return null;
  const scripts=Array.from(content.matchAll(/<script>([\s\S]*?)<\/script>/g));
  if(scripts.length!==1||!scripts[0][1].includes('google.script.url.getLocation')||
     !scripts[0][1].includes('google.script.history.replace'))return null;
  const original=scripts[0][1];
  // The actual application runs only after a verified message from the real
  // top-level variana.nl window. The body is hidden/inert until that point.
  const js=original.replace(/google\.script\.url\.getLocation/g,'frameLocation.getLocation')
    .replace(/google\.script\.history\.replace/g,'frameLocation.replace');
  const wrapped='('+varianaIframeGate_.toString()+')('+JSON.stringify(nonce)+',function(frameLocation){\n'+js+'\n});';
  return content.replace(/<html\b/, '<html data-variana-iframe-pending')
    .replace('</head>','<style>html[data-variana-iframe-pending] body{display:none!important}</style></head>')
    .replace('<body>','<body inert>')
    .replace(scripts[0][0],()=>'<script>'+wrapped+'</script>');
}

function varianaIframeGate_(nonce,start){
  'use strict';
  const origin='https://variana.nl',host=window.top;
  if(host===window)return;
  function cleanState(value){
    const params=new URLSearchParams(value&&typeof value.hash==='string'?value.hash:'');
    const order=params.get('order'),token=params.get('token');
    return {lang:value&&value.lang==='en'?'en':'nl',
      hash:/^ord_[a-f0-9]{32}$/.test(order||'')&&/^[a-f0-9]{64}$/.test(token||'')
        ?new URLSearchParams({order,token}).toString():''};
  }
  let state={lang:'nl',hash:''},approved=false;
  const frameLocation={
    getLocation(callback){callback({parameter:state.lang==='en'?{lang:'en'}:{},hash:state.hash});},
    replace(_data,params,hash){
      if(!approved)return;
      state=cleanState({lang:params&&params.lang,hash});
      host.postMessage({type:'variana-iframe-state',nonce,state},origin);
    }
  };
  function authorize(event){
    const data=event.data;
    if(approved||event.origin!==origin||event.source!==host||!data||
       data.type!=='variana-iframe-permit'||data.nonce!==nonce)return;
    approved=true;state=cleanState(data.state);
    window.removeEventListener('message',authorize);
    try{
      start(frameLocation);
      document.documentElement.removeAttribute('data-variana-iframe-pending');
      document.body.removeAttribute('inert');
      host.postMessage({type:'variana-iframe-ready',nonce},origin);
    }catch(_){
      // Stay hidden if the original application cannot initialize.
      host.postMessage({type:'variana-iframe-error',nonce},origin);
    }
  }
  window.addEventListener('message',authorize);
  host.postMessage({type:'variana-iframe-hello',nonce},origin);
}
// VARIANA IFRAME PATCH END
function props_(){return PropertiesService.getScriptProperties();}
function random_(){return (Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'');}
function id_(prefix){return prefix+'_'+Utilities.getUuid().replace(/-/g,'');}
function lock_(fn){const lock=LockService.getScriptLock();if(!lock.tryLock(25000))throw new PortalError_('Het systeem is even bezet. Probeer straks opnieuw; verstuur geen andere casus.');try{return fn();}finally{lock.releaseLock();}}
function secret_(){let key=props_().getProperty('APP_SECRET');if(!key){key=random_();props_().setProperty('APP_SECRET',key);}return key;}
function bytes_(kind,value){return Utilities.computeHmacSha256Signature(kind+':'+value,secret_()).map(b=>(b+256)%256);}
function hash_(kind,value){return bytes_(kind,value).map(b=>b.toString(16).padStart(2,'0')).join('');}
function config_(){return {live:props_().getProperty('LIVE')==='true',agentId:AGENT_ID_,agentVersion:Number(props_().getProperty('AGENT_VERSION')||9)};}
function anonymousCheck_(token){if(props_().getProperty('INSTALLED')==='true')lock_(()=>core_().actor(token,true));else if(!owner_())throw new PortalError_('Alleen Randy kan deze controle uitvoeren.');const probe=id_('probe');try{const response=UrlFetchApp.fetch(ScriptApp.getService().getUrl()+'?probe='+encodeURIComponent(probe),{method:'get',followRedirects:true,muteHttpExceptions:true});const value=JSON.parse(response.getContentText());return {anonymous:response.getResponseCode()===200&&value.application==='variana-casusportaal'&&value.probe===probe&&value.googleOwner===false};}catch(_){return {anonymous:false};}}
function owner_(){return String(Session.getActiveUser().getEmail()||'').toLowerCase()===OWNER_GOOGLE_;}
function copy_(value){return JSON.parse(JSON.stringify(value));}
class SheetStore_ {
  constructor(){const id=props_().getProperty('REGISTER_ID');if(!id)throw new PortalError_('De casusomgeving wordt nog ingericht.');this.book=SpreadsheetApp.openById(id);this.cache={};}
  rows_(name){if(!this.cache[name]){const sheet=this.book.getSheetByName(name);if(!sheet)return [];const last=sheet.getLastRow();if(last>5001)throw new PortalError_('Het register vraagt onderhoud door Randy.');this.cache[name]=last<2?[]:sheet.getRange(2,1,last-1,2).getValues().map((r,i)=>r[0]&&r[1]?Object.assign(JSON.parse(r[1]),{$row:i+2}):null).filter(Boolean);}return this.cache[name];}
  users(){return this.rows_('Gebruikers').map(copy_);}
  vouchers(){return this.rows_('Codes').concat(this.rows_('Bestellingen')).map(copy_);}
  saveUser(u){this.save_('Gebruikers',u,false);}
  saveVoucher(v){const name=v.source==='internet'?'Bestellingen':'Codes';if(name==='Bestellingen'&&!this.book.getSheetByName(name)){this.book.insertSheet(name).getRange(1,1,1,10).setValues([['ID','Registratie','Vraag 1','Vraag 2','Vraag 3','Vraag 4','Vraag 5','Vraag 6','Vraag 7','Vraag 8']]);this.book.getSheetByName(name).setFrozenRows(1);}this.save_(name,v,Object.prototype.hasOwnProperty.call(v,'description'));}
  save_(name,item,description){const rows=this.rows_(name),old=rows.find(x=>x.id===item.id),sheet=this.book.getSheetByName(name),row=old?old.$row:sheet.getLastRow()+1;const clean=copy_(item);delete clean.$row;delete clean.description;const json=JSON.stringify(clean);if(json.length>45000)throw Error('record_too_large');let values=[clean.id,json];if(description){const chars=Array.from(item.description);for(let n=0;n<8;n++)values.push(JSON.stringify(chars.slice(n*7000,(n+1)*7000).join('')));}sheet.getRange(row,1,1,values.length).setValues([values]);SpreadsheetApp.flush();const saved=Object.assign(clean,{$row:row});if(old)rows.splice(rows.findIndex(x=>x.id===item.id),1,saved);else rows.push(saved);}
  fullVoucher(id){const v=this.vouchers().find(x=>x.id===id);if(!v)return null;const row=this.book.getSheetByName(v.source==='internet'?'Bestellingen':'Codes').getRange(v.$row,2,1,9).getValues()[0];const fresh=JSON.parse(row[0]);fresh.description=row.slice(1).map(s=>s?JSON.parse(s):'').join('');return fresh;}
}
function core_(){return new PortalCore_(new SheetStore_(),config_(),{hash:hash_,bytes:bytes_,random:random_,id:id_},Date.now());}
function publicLimit_(){const c=CacheService.getScriptCache(),key='rpc:'+Math.floor(Date.now()/60000);const n=Number(c.get(key)||0);if(n>=160)throw new PortalError_('Er zijn veel aanvragen. Probeer het over een minuut opnieuw.');c.put(key,String(n+1),90);}
function legacyBoot_(){return lock_(()=>{secret_();let salt=props_().getProperty('SETUP_SALT');if(!salt){salt=id_('salt').slice(5);props_().setProperty('SETUP_SALT',salt);}const ready=props_().getProperty('INSTALLED')==='true';return {ready,canSetup:!ready&&owner_(),setupSalt:!ready&&owner_()?salt:null,iterations:600000,live:config_().live,url:'https://variana.nl/casus/'};});}
function setup_(data){return lock_(()=>{if(!owner_()||props_().getProperty('INSTALLED')==='true')throw new PortalError_('Deze inrichting is niet beschikbaar.');if(!/^[a-f0-9]{64}$/.test(data.proof||''))throw new PortalError_('Kies een nieuw beheerderswachtwoord.');let registerId=props_().getProperty('REGISTER_ID');if(!registerId){const book=SpreadsheetApp.create('Variana – casus- en verkoopregister');book.getSheets()[0].setName('Gebruikers');book.getSheetByName('Gebruikers').getRange(1,1,1,2).setValues([['ID','Registratie']]);book.insertSheet('Codes').getRange(1,1,1,10).setValues([['ID','Registratie','Vraag 1','Vraag 2','Vraag 3','Vraag 4','Vraag 5','Vraag 6','Vraag 7','Vraag 8']]);book.getSheets().forEach(s=>s.setFrozenRows(1));registerId=book.getId();props_().setProperty('REGISTER_ID',registerId);}const store=new SheetStore_();if(store.users().length)throw new PortalError_('De inrichting bevat al accounts. Laat deze eerst controleren.');const salt=props_().getProperty('SETUP_SALT');store.saveUser({id:id_('usr'),email:'randy@variana.nl',name:'Randy',role:'admin',active:true,salt,passwordHash:hash_('password',data.proof),sessions:[]});store.saveUser({id:id_('usr'),email:'simone@variana.nl',name:'Simone',role:'seller',active:true,salt:id_('salt').slice(5),passwordHash:null,sessions:[]});props_().setProperties({INSTALLED:'true',LIVE:'false',AGENT_VERSION:'9'});return core_().login('randy@variana.nl',data.proof);});}
function claude_(method,path,body,keyOverride){const key=keyOverride||props_().getProperty('CLAUDE_API_KEY');if(!key)return {status:0,data:null,requestId:null};try{const options={method,headers:{Authorization:'Bearer '+key,'anthropic-version':'2026-10-21','anthropic-beta':'managed-agents-2026-04-01'},contentType:'application/json',muteHttpExceptions:true,followRedirects:false};if(body!==undefined)options.payload=JSON.stringify(body);const response=UrlFetchApp.fetch('https://api.anthropic.com'+path,options);let data=null;try{data=JSON.parse(response.getContentText());}catch(_){}const headers=response.getAllHeaders();return {status:response.getResponseCode(),data,requestId:headers['request-id']||headers['Request-Id']||null};}catch(_){return {status:0,data:null,requestId:null};}}
function submit_(data){const reserved=lock_(()=>core_().prepare(data.voucherId,data.browser,data.requestId,data.input||{}));return startReserved_(reserved);}
function startReserved_(reserved){if(!reserved.fresh)return reserved.receipt;const v=reserved.voucher,c=v.case;const response=reserved.test?{status:201,data:{id:'sesn_TEST'+c.id.slice(4)}}:claude_('post','/v1/sessions',{agent:{type:'agent',id:c.agentId,version:c.agentVersion},environment_id:'env_01QH9WHg6xpZEaqVaWR1PRWU',vault_ids:['vlt_011Chr7o3bG2EgHR9LsGv94M'],title:c.title,initial_events:[{type:'user.message',content:v.order&&v.order.checkoutVersion===2?[{type:'text',text:checkoutResearchContext_(v.order.offer)},{type:'text',text:v.description}]:[{type:'text',text:v.description}]}],metadata:{portal_request_id:c.id}});return lock_(()=>{const receipt=core_().finish(v.id,response);if(v.source==='internet'&&!reserved.test){if(receipt.state==='waiting_credit')props_().setProperty('ORDER_CLAUDE_CREDIT_HOLD','true');else if(receipt.state==='started')props_().deleteProperty('ORDER_CLAUDE_CREDIT_HOLD');}return receipt;});}
function settings_(data){lock_(()=>core_().actor(data.token,true));const version=Number(data.version);if(!Number.isInteger(version)||version<1||version>999)throw new PortalError_('Controleer de agentversie.');const supplied=String(data.apiKey||'').trim();if(supplied&&(!/^[!-~]{20,500}$/.test(supplied)||supplied.includes('...')))throw new PortalError_('Voer de volledige API-sleutel in.');const key=supplied||props_().getProperty('CLAUDE_API_KEY');const result=claude_('get','/v1/agents/'+encodeURIComponent(AGENT_ID_)+'?version='+version,undefined,key);if(result.status!==200||!result.data||result.data.id!==AGENT_ID_)throw new PortalError_('De verbinding met deze agentversie is niet bevestigd. De instellingen zijn niet gewijzigd.');return lock_(()=>{core_().actor(data.token,true);if(supplied)props_().setProperty('CLAUDE_API_KEY',supplied);props_().setProperties({AGENT_VERSION:String(version),LIVE:data.live===true?'true':'false'});return {checked:true,version,live:data.live===true};});}
function rpc(data){if(data&&typeof data.action==='string'&&data.action.startsWith('order'))return orderRpc_(data);try{if(!data||typeof data!=='object'||JSON.stringify(data).length>220000)throw new PortalError_('Deze aanvraag is te groot.');lock_(publicLimit_);let value;if(data.action==='boot')value=boot_();else if(data.action==='anonymousCheck')value=anonymousCheck_(data.token);else if(data.action==='setup')value=setup_(data);else if(data.action==='submit')value=submit_(data);else if(data.action==='settings')value=settings_(data);else if(data.action==='reconcile'){lock_(()=>core_().actor(data.token,true));if(!/^sesn_[A-Za-z0-9]+$/.test(data.sessionId||''))throw new PortalError_('Controleer het Claude-sessienummer.');const response=claude_('get','/v1/sessions/'+data.sessionId);value=lock_(()=>core_().reconcile(data.token,data.voucherId,response));}else value=lock_(()=>{const p=core_();switch(data.action){case 'loginInfo':return p.loginInfo(data.email);case 'login':return p.login(data.email,data.proof);case 'activate':return p.activate(data.email,data.activation,data.proof);case 'logout':return p.logout(data.token);case 'me':{const u=p.actor(data.token);return {id:u.id,email:u.email,name:u.name,role:u.role};}case 'issue':return p.issue(data.token,data.issueId);case 'voucher':return p.sellerVoucher(data.token,data.voucherId);case 'claim':return p.claim(data.code,data.browser);case 'status':return p.status(data.voucherId,data.browser);case 'admin':return Object.assign(p.admin(data.token),{settings:{version:p.c.agentVersion,live:p.c.live,hasKey:!!props_().getProperty('CLAUDE_API_KEY')}});case 'detail':return p.detail(data.token,data.voucherId);
case 'cancelSale':return p.cancelSale(data.token,data.voucherId,data.confirmed);
case 'invite':return p.invite(data.token,data.email,data.name);case 'sellerActive':return p.toggleSeller(data.token,data.userId,data.active);case 'revoke':return p.revoke(data.token,data.voucherId,data.release===true);default:throw new PortalError_('Deze functie bestaat niet.');}});return {ok:true,data:value};}catch(error){if(error instanceof PortalError_)return {ok:false,error:error.message};const ref=id_('ERR');console.error(ref);return {ok:false,error:'De verwerking is niet bevestigd. Bewaar je gegevens en laat Randy deze aanvraag controleren. Referentie: '+ref};}}


// Shared published documents; generated by beheer/sync-legal.mjs.
function varianaPolicyDocuments_(){return {
  "version": "variana-direct-afnemen-2026-12-21-v8",
  "terms": "Algemene voorwaarden Variana\n\nVersie 21 december 2026\n\nDeze algemene voorwaarden zijn van toepassing op de diensten van Variana, aangeboden door TWOC B.V.\n\nArtikel 1 — Definities\n\n1.1 Variana: TWOC B.V. (The Wind Of Change), handelend onder de naam Variana, gevestigd aan Domburglaan 28, 2554 AR Den Haag, ingeschreven in het Handelsregister onder KvK-nummer 54288509, btw-id NL858804335B01. E-mailadres: info@variana.nl. Website: https://variana.nl.\n\n1.2 Klant: iedere natuurlijke persoon of rechtspersoon met wie Variana een overeenkomst heeft gesloten of beoogt te sluiten.\n\n1.3 Consument: een natuurlijke persoon die niet handelt in de uitoefening van een beroep of bedrijf. Zakelijke klant: een klant die handelt in de uitoefening van een beroep of bedrijf.\n\n1.4 Partijen: Variana en de klant gezamenlijk.\n\n1.5 Overeenkomst: iedere overeenkomst in het kader waarvan Variana zich jegens de klant verbindt tot het onderzoeken van een casus en het maken van de gekozen uitwerking.\n\n1.6 Dienst: het gekozen marktanalyses-pakket, bedrijfsplan of blauwdruk, of de gekozen specifieke vraag of specialistische module, zoals omschreven in het aanbod en de bestelsamenvatting.\n\n1.7 Website: https://variana.nl, met de casusomgeving bereikbaar via https://variana.nl/casus/.\n\n1.8 Schriftelijk: communicatie op schrift, per e-mail of op een andere daarmee gelijk te stellen wijze.\n\nArtikel 2 — Algemene bepalingen\n\n2.1 Deze algemene voorwaarden zijn van toepassing op ieder aanbod van Variana en iedere tot stand gekomen overeenkomst.\n\n2.2 Vóór het sluiten van de overeenkomst stelt Variana de voorwaarden beschikbaar, zodat de klant deze eenvoudig kan opslaan en later raadplegen.\n\n2.3 Afwijkingen gelden uitsluitend wanneer partijen deze uitdrukkelijk en schriftelijk zijn overeengekomen. Specifieke schriftelijke afspraken over een opdracht gaan bij tegenstrijdigheid voor.\n\n2.4 Vernietiging of nietigheid van een bepaling laat de geldigheid van de overige bepalingen onverlet. Partijen bespreken zo nodig een vervangende regeling die zoveel mogelijk aansluit bij het doel en de strekking van de oorspronkelijke bepaling.\n\n2.5 Inkoopvoorwaarden van een zakelijke klant zijn uitsluitend van toepassing wanneer Variana deze uitdrukkelijk schriftelijk heeft aanvaard.\n\nArtikel 3 — Aanbod en totstandkoming van de overeenkomst\n\n3.1 Variana biedt onderzoek en uitwerking van ideeën en vraagstukken met ondersteuning van AI en software. Er zijn drie diensten: marktanalyses; bedrijfsplannen en blauwdrukken; en specifieke vragen en specialistische modules.\n\n3.2 Het marktanalyses-pakket omvat SWOT-, concurrentie-, stakeholder-, omgevings- en algehele marktanalyse. De blauwdruk brengt het speelveld en de benodigde organisatie in samenhang in kaart. Een specifieke vraag of module richt zich op de gekozen concrete uitwerking. De bestelsamenvatting legt vast welke dienst en scope worden afgenomen.\n\n3.3 De gekozen aanvraagcomplexiteit en dienst bepalen het tarief. De klant controleert de ingevoerde gegevens, omschrijving en prijs vóór het definitieve akkoord.\n\n3.4 De overeenkomst komt tot stand wanneer de klant de opdracht definitief verzendt met de knop START, gevolgd door de gekozen dienst, met daaronder de vermelding met betalingsverplichting. Variana bevestigt de overeenkomst zo spoedig mogelijk per e-mail.\n\n3.5 Variana kan een opdracht weigeren wanneer deze niet kan worden uitgevoerd of buiten de aangeboden dienstverlening valt. Variana deelt dit zo spoedig mogelijk per e-mail mee. Voor een door Variana geweigerde en niet uitgevoerde opdracht wordt geen betaling in rekening gebracht.\n\n3.6 Wie namens een organisatie bestelt, verklaart bevoegd te zijn die organisatie te vertegenwoordigen. Een bericht via het gewone contactformulier is geen betaalde opdracht, tenzij vervolgens een concreet aanbod met betalingsverplichting wordt aanvaard.\n\nArtikel 4 — Inhoud en uitvoering van de overeenkomst\n\n4.1 Na het definitieve akkoord start Variana direct met de uitvoering. De klant is zich ervan bewust dat Variana vanaf dat moment werkzaamheden verricht en kosten maakt. Variana mag AI, software en externe dienstverleners inzetten.\n\n4.2 De klant verstrekt de benodigde gegevens en informatie juist en volledig. Blijkt noodzakelijke informatie onjuist of onvolledig, dan vraagt Variana de klant per e-mail om aanvulling. De klant verstrekt deze zo spoedig mogelijk en uiterlijk binnen vijf werkdagen na het verzoek. Gevolgen voor de uitvoering en de overeengekomen planning worden met de klant afgestemd.\n\n4.3 Variana levert het resultaat binnen twee werkdagen na de start van de uitvoering, tenzij vooraf uitdrukkelijk anders is afgesproken. Weekenden en Nederlandse feestdagen tellen niet mee. Het resultaat wordt vóór oplevering op inhoud en kwaliteit gecontroleerd en per e-mail of op de afgesproken wijze aan de klant verstrekt.\n\n4.4 Wanneer Variana verwacht een afgesproken termijn niet te kunnen halen of de opdracht niet te kunnen uitvoeren, informeert zij de klant zo spoedig mogelijk en bespreekt zij de vervolgstappen.\n\n4.5 De inhoud en diepgang sluiten aan op de opdracht en de beschikbare informatie. Bevindingen kunnen aannames, onzekerheden en onvolledigheden bevatten. De uitwerking ondersteunt de besluitvorming van de klant en geeft geen garantie op financiering, omzet, winst of een ander specifiek bedrijfsresultaat. De klant blijft verantwoordelijk voor eigen beslissingen en voor eventueel benodigde specialistische toetsing.\n\n4.6 De klant mag het geleverde resultaat gebruiken, aanpassen en delen voor eigen zakelijke of persoonlijke doeleinden, waaronder delen met banken, investeerders en adviseurs. Rechten op vooraf bestaande software, methodieken, modellen en materialen blijven bij de rechthebbende. Variana garandeert geen exclusiviteit van AI-gegenereerde inhoud.\n\n4.7 Werkzaamheden buiten de afgesproken scope en eventuele aanvullende kosten worden eerst met de klant overeengekomen.\n\nArtikel 5 — Herroepingsrecht en termijnen\n\n5.1 De uitvoering wordt na totstandkoming van de overeenkomst meteen in gang gezet. De klant kan de overeenkomst na totstandkoming daarvan niet annuleren, mits de nakoming is begonnen met uitdrukkelijke voorafgaande instemming van de klant en de klant heeft verklaard daarmee afstand te doen van zijn recht van ontbinding.\n\n5.2 De klant bevestigt de instemming met de directe uitvoering en de verklaring over het herroepingsrecht afzonderlijk bij het definitieve akkoord. Variana legt de verklaringen samen met de geaccepteerde voorwaarden vast en neemt deze op in de bestelbevestiging.\n\n5.3 Vragen of een verklaring over annulering of herroeping kunnen schriftelijk worden gestuurd naar info@variana.nl, met vermelding van de bestel- of casusreferentie. Variana beoordeelt het verzoek aan de hand van de overeenkomst, de uitvoering en de toepasselijke regels.\n\nArtikel 6 — Prijs en betaling\n\n6.1 Vóór het definitieve akkoord wordt de overeengekomen prijs uitdrukkelijk vermeld. Bedragen worden exclusief btw gecommuniceerd, tenzij anders vermeld. Op de factuur wordt de toepasselijke btw toegevoegd.\n\n6.2 Er vindt bij het plaatsen van de opdracht geen online betaling of automatische incasso plaats. De klant betaalt achteraf per factuur, binnen veertien kalenderdagen na de factuurdatum, via de op de factuur vermelde betaalwijze.\n\n6.3 Wanneer tijdige betaling achterwege blijft, kan Variana de toepasselijke wettelijke rente in rekening brengen vanaf het moment waarop de klant in verzuim is.\n\n6.4 Redelijke kosten ter verkrijging van verschuldigde bedragen komen voor rekening van de klant, met inachtneming van de toepasselijke regels. Bij een consument worden buitengerechtelijke incassokosten pas in rekening gebracht nadat een kosteloze aanmaning met de vereiste termijn en informatie is verstrekt en betaling daarna uitblijft. Ten nadele van de consument wordt niet afgeweken van de Wet Incassokosten.\n\nArtikel 7 — Aansprakelijkheid\n\n7.1 Behoudens opzet of bewuste roekeloosheid van Variana draagt Variana geen aansprakelijkheid in direct of indirect verband met de verleende dienst, voor zover een dergelijke beperking is toegestaan.\n\n7.2 Variana is niet aansprakelijk voor schade die ontstaat doordat zij is uitgegaan van door de klant verstrekte onjuiste of onvolledige gegevens.\n\n7.3 Variana draagt geen aansprakelijkheid voor fouten of tekortkomingen van derden waarop de inhoudelijke beslissingen van de klant betrekking hebben. De uitwerking neemt de eigen verantwoordelijkheid van de klant en diens adviseurs niet over.\n\n7.4 Indien Variana ondanks deze voorwaarden aansprakelijk is, is die aansprakelijkheid beperkt tot ten hoogste de factuurwaarde van de betreffende opdracht, althans tot het gedeelte waarop de aansprakelijkheid betrekking heeft, voor zover deze beperking is toegestaan.\n\n7.5 De klant stelt Variana waar mogelijk eerst in de gelegenheid de dienst alsnog deugdelijk te verlenen. Is herstel niet mogelijk, dan geldt de beperking van lid 4 voor zover deze van toepassing is.\n\n7.6 De klant meldt een veronderstelde tekortkoming zo spoedig mogelijk en bij voorkeur binnen veertien dagen na ontvangst van het resultaat schriftelijk en gemotiveerd. Dwingende wettelijke rechten blijven onverlet.\n\nArtikel 8 — Klachten\n\n8.1 Klachten over de uitvoering worden volledig en duidelijk omschreven schriftelijk ingediend bij Variana via info@variana.nl.\n\n8.2 Variana beantwoordt een klacht binnen zeven dagen na ontvangst. Wanneer meer tijd nodig is, ontvangt de klant binnen die termijn een ontvangstbevestiging en een indicatie van wanneer een uitgebreider antwoord volgt.\n\n8.3 Partijen proberen een klacht in onderling overleg op te lossen. Lukt dit niet, dan kan het geschil worden voorgelegd aan de bevoegde rechter zoals beschreven in artikel 9.\n\nArtikel 9 — Slotbepalingen\n\n9.1 Variana kan rechten en verplichtingen uit de overeenkomst aan een derde overdragen voor zover dit volgens de overeenkomst en de toepasselijke regels mogelijk is.\n\n9.2 Op iedere overeenkomst en de daaruit voortvloeiende rechtsverhoudingen is Nederlands recht van toepassing, met behoud van dwingende rechten die van toepassing zijn.\n\n9.3 Voordat partijen een beroep doen op de rechter, spannen zij zich in het geschil in onderling overleg te beslechten.\n\n9.4 Voor gerechtelijke geschillen wordt in eerste aanleg de bevoegde rechter binnen het arrondissement Den Haag aangewezen, onverminderd wettelijke bevoegdheidsregels. Een consument kan binnen een maand nadat Variana schriftelijk heeft aangekondigd bij de aangewezen rechter te willen procederen, kiezen voor de volgens de wet bevoegde rechter.\n\n9.5 Op een overeenkomst blijft de versie van deze voorwaarden van toepassing die de klant bij het sluiten van de overeenkomst heeft aanvaard.",
  "privacy": "Privacyverklaring Variana\n\nVersie 21 december 2026\n\nIn deze privacyverklaring leggen wij uit welke persoonsgegevens wij via onze website en dienstverlening verwerken en waarvoor wij die gebruiken. Variana respecteert je privacy en houdt zich aan de eisen van de Algemene Verordening Gegevensbescherming (AVG).\n\n1. Wie zijn wij?\n\nTWOC B.V. (The Wind Of Change), handelend onder de naam Variana, is verwerkingsverantwoordelijke voor de hier beschreven verwerkingen. Adres: Domburglaan 28, 2554 AR Den Haag. KvK-nummer: 54288509. Btw-id: NL858804335B01. Website: https://variana.nl. Voor algemene vragen en privacyverzoeken kun je mailen naar info@variana.nl.\n\nWij vermelden waarvoor wij gegevens gebruiken, beperken de verwerking tot wat nodig is, vragen toestemming waar die is vereist en nemen passende beveiligingsmaatregelen. Je kunt ons vragen om inzage, correctie of verwijdering van je persoonsgegevens.\n\n2. Onze dienstverlening\n\nVariana onderzoekt ideeën en vraagstukken en levert marktanalyses, bedrijfsplannen en blauwdrukken, en specifieke uitwerkingen of specialistische modules. Wij gebruiken daarbij AI en software. Deze verklaring geldt voor websitebezoekers, klanten, contactpersonen, verkopers en personen van wie gegevens in een casus voorkomen.\n\n3. Welke gegevens verwerken wij?\n\nContactgegevens: naam, e-mailadres en de organisatie en het telefoonnummer voor zover je die doorgeeft.\n\nBestel- en factuurgegevens: contact- en factuuradres, eventuele bedrijfsnaam, KvK- en btw-nummer, gekozen complexiteit en dienst, prijs, bestelreferentie, akkoordverklaringen en de bijbehorende datum en tijd. Betaling vindt achteraf per factuur plaats; de casusomgeving vraagt geen machtiging voor automatische incasso.\n\nCasusgegevens en resultaten: jouw oorspronkelijke toelichting, idee, vraagstuk en aanvullende informatie, en de analyses, plannen en andere uitwerkingen die daarbij ontstaan. Als je daarin persoonsgegevens opneemt, kunnen die onderdeel worden van het onderzoek en resultaat.\n\nCommunicatiegegevens: contactberichten, correspondentie over een opdracht, vragen, klachten en privacyverzoeken.\n\nAccount- en toegangsgegevens: voor verkopers en beheerders verwerken we onder meer naam, e-mailadres, rol en gegevens voor beveiligde toegang. Bij een toegangscode registreren we het gebruik en de gekoppelde verkoper en casus. Voor een bestelstatus gebruiken we een persoonlijke beveiligde link.\n\nTechnische gegevens: onze hosting- en systeemleveranciers kunnen verbindings- en loggegevens verwerken voor het aanbieden en beveiligen van hun diensten. Op de publieke Variana-website wordt je cookievoorkeur in lokale browseropslag bewaard.\n\nWij ontvangen deze gegevens meestal van jou, van de verkoper die jouw toegang faciliteert of van een contactpersoon die namens de klant optreedt. Bij onderzoek kan relevante informatie uit openbare bronnen worden gebruikt.\n\nLever alleen informatie aan die voor de opdracht nodig is. Verstrek gegevens van anderen alleen wanneer je die rechtmatig mag delen. Neem vooraf contact op voordat je medische informatie of andere bijzondere of gevoelige persoonsgegevens aanlevert.\n\n4. Waarvoor gebruiken wij gegevens?\n\nUitvoering van de opdracht: een aanvraag registreren, de gekozen dienst uitvoeren, het resultaat maken, op inhoud en kwaliteit controleren en met de klant delen. Wij gebruiken gegevens voor de voorbereiding en uitvoering van de overeenkomst. Bij contactpersonen van een zakelijke klant gebruiken wij gegevens voor ons gerechtvaardigde belang bij uitvoering en beheer van die klantrelatie.\n\nFinanciële afhandeling: de prijs en factuurtaak registreren, factureren, betaling administreren en voldoen aan wettelijke administratieverplichtingen.\n\nCommunicatie: bestel- en startbevestigingen versturen, intern de opdracht verwerken en vragen of klachten beantwoorden. Dit gebeurt voor de dienstverlening en het onderhouden van de klantrelatie.\n\nVerkopers en beheer: toegangscodes eenmalig beschikbaar stellen, casussen registreren, verkopen aan de juiste verkoper koppelen en de administratie daarvan voeren.\n\nBeveiliging en continuïteit: toegang controleren, misbruik en dubbele verwerking voorkomen en technische fouten onderzoeken. Wij hebben een gerechtvaardigd belang bij een veilige en werkende dienstverlening.\n\nWij gebruiken bestel- en casusgegevens niet voor marketing zonder een afzonderlijke passende grondslag of het vereiste akkoord. De publieke website laadt momenteel geen analytische of marketingsoftware.\n\n5. AI en gebruikte dienstverleners\n\nVoor het onderzoek gebruikt Variana Claude van Anthropic. Informatie uit de casus kan daarbij worden doorgegeven aan de AI-dienst, waaronder persoonsgegevens wanneer die in de aangeleverde tekst voorkomen. De output kan eveneens persoonsgegevens bevatten. Variana controleert de inhoud en kwaliteit voor oplevering; de klant blijft verantwoordelijk voor eigen beslissingen.\n\nGoogle Apps Script en Google Sheets ondersteunen de casusomgeving en registratie. Onderzoeksresultaten worden in Google Drive opgeslagen. De publieke website wordt aangeboden via GitHub Pages.\n\nResend verzorgt bestel- en startbevestigingen en interne bestelmeldingen aan Variana. Die interne meldingen bevatten de ingevulde contact- en factuurgegevens, de gekozen uitwerking, de oorspronkelijke casus en de akkoordverklaringen, zodat Variana de opdracht kan behandelen.\n\nHet contactformulier verstuurt berichten via Formspree. Voor de Variana-mailadressen en de gewone e-mailafhandeling gebruiken we Strato. Resultaten worden na controle per e-mail of op de afgesproken wijze gedeeld.\n\nWij delen gegevens met dienstverleners voor zover nodig voor hun functie en werkzaamheden. Ook kunnen gegevens worden verstrekt wanneer de wet of een gerechtelijk bevel dat verlangt, of wanneer dit nodig is voor de behandeling van een rechtsvordering. Voor informatie over de op jouw opdracht toepasselijke verwerking kun je contact opnemen met Variana.\n\n6. Verwerking buiten de EER\n\nGebruikte dienstverleners kunnen gegevens verwerken of toegankelijk maken buiten de Europese Economische Ruimte. Je kunt via info@variana.nl informatie vragen over de betreffende verwerking en de daarbij gebruikte afspraken en waarborgen.\n\n7. Bewaartermijnen\n\nWij bewaren persoonsgegevens zolang dat nodig is voor het doel waarvoor ze worden gebruikt, tenzij een wettelijke bewaarplicht of andere geldige reden voor langer bewaren geldt.\n\nCasusinformatie en resultaten bewaren wij voor de uitvoering, kwaliteitscontrole, afgesproken nazorg en afhandeling van vragen of geschillen. Daarbij beoordelen wij of de opdracht is afgerond, of nog vervolgafspraken gelden en of de gegevens nog nodig zijn voor een klacht of rechtsvordering.\n\nContactgegevens en correspondentie bewaren wij zolang het contact of de klantrelatie loopt en daarna voor zover nodig voor de afhandeling van dat contact, klachten of verplichtingen. Verkopersregistraties en bestelakkoorden worden bewaard voor de bijbehorende administratie en verantwoording.\n\nFacturen en gegevens die deel uitmaken van de fiscale basisadministratie bewaren wij in beginsel zeven jaar. Die termijn geldt niet automatisch voor alle inhoudelijke casusinformatie.\n\nDe publieke website onthoudt de cookievoorkeur gedurende 180 dagen. Termijnen voor technische gegevens bij leveranciers hangen af van de betrokken dienst en toepasselijke afspraken. Je kunt bij ons navragen welke bewaartermijn of criteria voor jouw gegevens gelden of een verwijderverzoek indienen. Een verzoek kan ook betrekking hebben op de relevante opslag- en back-upomgevingen.\n\n8. Beveiliging\n\nWij treffen passende technische en organisatorische maatregelen om persoonsgegevens te beschermen tegen verlies, onbevoegde toegang en ongewenste openbaarmaking. De website en casusomgeving gebruiken versleutelde HTTPS-verbindingen. De casusomgeving controleert rollen en sessies voor verkopers en beheerders en gebruikt persoonlijke toegangscodes en beveiligde statuslinks.\n\nDe casusregistratie en onderzoeksresultaten worden niet via een openbaar websiteoverzicht aangeboden. Bewaar een persoonlijke statuslink zorgvuldig en deel deze alleen met personen die de betreffende bestelling mogen bekijken.\n\nBij een vermoeden van een datalek beoordelen wij de situatie en nemen wij de benodigde maatregelen en meldingen volgens de toepasselijke regels.\n\n9. Jouw rechten\n\nAfhankelijk van de situatie kun je vragen om informatie en inzage, correctie, verwijdering, beperking van de verwerking of overdracht van je persoonsgegevens. Je kunt bezwaar maken tegen verwerking op basis van gerechtvaardigd belang en toestemming intrekken wanneer een verwerking daarop is gebaseerd. Intrekking heeft geen gevolgen voor eerdere rechtmatige verwerking.\n\nStuur een verzoek naar info@variana.nl. Wij kunnen aanvullende informatie vragen wanneer dat nodig is om je identiteit vast te stellen. Wij reageren in beginsel binnen één maand. Wanneer de regels verlenging toestaan, laten wij dat binnen die eerste maand weten.\n\nDeze rechten gelden voor zover zij op de situatie van toepassing zijn. Als wij niet volledig aan een verzoek kunnen voldoen, leggen wij uit waarom. Je kunt een klacht indienen bij de Autoriteit Persoonsgegevens via https://autoriteitpersoonsgegevens.nl.\n\n10. Cookies en lokale browseropslag\n\nDe publieke website gebruikt momenteel geen analytische of marketingcookies en laadt geen trackingsoftware. Lettertypes, afbeeldingen, video en voorbeeldrapporten worden vanuit de website zelf aangeboden. Wij onthouden je cookievoorkeur op je apparaat. Je kunt deze aanpassen via Cookievoorkeuren in de footer.\n\nDe casusomgeving opent via Google Apps Script en gebruikt functionele browseropslag voor onder meer een geopende casus, een beveiligde bestelstatus en een verkopers- of beheerderssessie. Google kan voor de werking en beveiliging van zijn eigen omgeving cookies gebruiken. Het gebruik daarvan kan mede afhangen van je Google-aanmelding en browserinstellingen.\n\nMeer informatie staat in onze Cookieverklaring: https://variana.nl/cookieverklaring/.\n\n11. Websites van derden\n\nDeze verklaring geldt voor de verwerking door Variana. Externe links, waaronder klantlogo’s en LinkedIn, openen de betreffende website pas wanneer je daarop klikt. Voor die websites gelden de privacy-informatie en instellingen van de betreffende aanbieder.\n\n12. Wijzigingen en contact\n\nWij kunnen deze privacyverklaring aanpassen wanneer de dienstverlening of verwerking verandert. De actuele versie staat op https://variana.nl/privacyverklaring/. Bij belangrijke wijzigingen informeren wij betrokkenen aanvullend wanneer dat nodig is.\n\nVoor vragen over deze verklaring of jouw persoonsgegevens kun je contact opnemen met TWOC B.V. / Variana via info@variana.nl of Domburglaan 28, 2554 AR Den Haag.",
  "contact": "info@variana.nl"
};}
function varianaPolicyDocumentsEn_(){return {
  "version": "variana-direct-afnemen-2026-12-21-v8",
  "terms": "Variana Terms and conditions\n\nVersion 21 December 2026\n\nThese terms and conditions apply to Variana's services, offered by TWOC B.V.\n\nArticle 1 — Definitions\n\n1.1 Variana: TWOC B.V. (The Wind Of Change), trading as Variana, with its registered office at Domburglaan 28, 2554 AR The Hague, registered in the Dutch Trade Register under Chamber of Commerce number 54288509, VAT ID NL858804335B01. Email address: info@variana.nl. Website: https://variana.nl.\n\n1.2 Client: any natural person or legal entity with whom Variana has entered into, or intends to enter into, an agreement.\n\n1.3 Consumer: a natural person acting outside their trade, business or profession. Business client: a client acting in the course of their trade, business or profession.\n\n1.4 Parties: Variana and the client jointly.\n\n1.5 Agreement: any agreement under which Variana undertakes towards the client to investigate a case and produce the selected output.\n\n1.6 Service: the selected market analysis package, business plan or blueprint, or the selected specific question or specialist module, as described in the offer and order summary.\n\n1.7 Website: https://variana.nl, with the case portal accessible via https://variana.nl/casus/.\n\n1.8 In writing: communication in writing, by email or by another equivalent method.\n\nArticle 2 — General provisions\n\n2.1 These terms and conditions apply to every offer made by Variana and every agreement concluded.\n\n2.2 Before the agreement is concluded, Variana makes the terms available so that the client can easily save and consult them later.\n\n2.3 Deviations apply only where the parties have expressly agreed to them in writing. In the event of a conflict, specific written agreements concerning an assignment take precedence.\n\n2.4 The annulment or invalidity of a provision does not affect the validity of the remaining provisions. Where necessary, the parties will discuss a replacement arrangement that reflects the purpose and intent of the original provision as closely as possible.\n\n2.5 A business client's purchasing terms apply only where Variana has expressly accepted them in writing.\n\nArticle 3 — Offer and formation of the agreement\n\n3.1 Variana offers research and development of ideas and questions with the support of AI and software. There are three services: market analyses; business plans and blueprints; and specific questions and specialist modules.\n\n3.2 The market analysis package includes SWOT, competitor, stakeholder, external environment and overall market analyses. The blueprint brings together the business landscape and the organisation needed to respond to it. A specific question or module focuses on the selected concrete output. The order summary records the service and scope being purchased.\n\n3.3 The selected request complexity and service determine the price. The client checks the information entered, the description and the price before giving final approval.\n\n3.4 The agreement is concluded when the client definitively submits the assignment using the START button, followed by the selected service, with the statement 'with an obligation to pay' below it. Variana confirms the agreement by email as soon as possible.\n\n3.5 Variana may decline an assignment where it cannot be carried out or falls outside the services offered. Variana will communicate this by email as soon as possible. No payment is charged for an assignment that Variana has declined and not carried out.\n\n3.6 A person ordering on behalf of an organisation declares that they are authorised to represent it. A message sent through the ordinary contact form is not a paid assignment, unless a specific offer with an obligation to pay is subsequently accepted.\n\nArticle 4 — Content and performance of the agreement\n\n4.1 After final approval, Variana starts work immediately. The client acknowledges that Variana carries out work and incurs costs from that point. Variana may use AI, software and external service providers.\n\n4.2 The client supplies the required data and information accurately and in full. If necessary information proves incorrect or incomplete, Variana asks the client by email to provide additional information. The client supplies this as soon as possible and no later than five working days after the request. The consequences for performance and the agreed schedule will be discussed with the client.\n\n4.3 Variana delivers the result within two working days after work begins, unless expressly agreed otherwise in advance. Weekends and Dutch public holidays do not count. The content and quality of the result are checked before delivery, and it is provided to the client by email or in the agreed manner.\n\n4.4 If Variana expects to be unable to meet an agreed deadline or carry out the assignment, it informs the client as soon as possible and discusses the next steps.\n\n4.5 The content and depth reflect the assignment and the available information. Findings may contain assumptions, uncertainties and omissions. The output supports the client's decision-making and does not guarantee funding, revenue, profit or any other specific business result. The client remains responsible for their own decisions and any specialist review that may be required.\n\n4.6 The client may use, adapt and share the delivered result for their own business or personal purposes, including sharing it with banks, investors and advisers. Rights to pre-existing software, methods, models and materials remain with the rights holder. Variana does not guarantee exclusivity of AI-generated content.\n\n4.7 Work outside the agreed scope and any additional costs are agreed with the client in advance.\n\nArticle 5 — Right of withdrawal and time limits\n\n5.1 Performance begins immediately after the agreement is concluded. The client cannot cancel the agreement after its conclusion, provided that performance has begun with the client's express prior consent and the client has declared that they thereby waive their right to withdraw.\n\n5.2 The client separately confirms consent to immediate performance and the declaration concerning the right of withdrawal when giving final approval. Variana records the declarations together with the accepted terms and includes them in the order confirmation.\n\n5.3 Questions or a statement concerning cancellation or withdrawal may be sent in writing to info@variana.nl, stating the order or case reference. Variana assesses the request in light of the agreement, the work performed and the applicable rules.\n\nArticle 6 — Price and payment\n\n6.1 The agreed price is expressly stated before final approval. Amounts are communicated excluding VAT, unless stated otherwise. The applicable VAT is added on the invoice.\n\n6.2 No online payment or direct debit takes place when the assignment is placed. The client pays afterwards by invoice, within fourteen calendar days after the invoice date, using the payment method stated on the invoice.\n\n6.3 If payment is not made on time, Variana may charge the applicable statutory interest from the time the client is in default.\n\n6.4 Reasonable costs of recovering amounts due are borne by the client, subject to the applicable rules. For a consumer, extrajudicial collection costs are charged only after a free payment reminder containing the required time limit and information has been provided and payment remains outstanding. No deviation from the Dutch Collection Costs Act to the consumer's detriment is permitted.\n\nArticle 7 — Liability\n\n7.1 Except in cases of intent or conscious recklessness on Variana's part, Variana accepts no liability in direct or indirect connection with the service provided, insofar as such a limitation is permitted.\n\n7.2 Variana is not liable for damage resulting from its reliance on incorrect or incomplete information supplied by the client.\n\n7.3 Variana accepts no liability for errors or shortcomings of third parties to which the client's substantive decisions relate. The output does not replace the responsibilities of the client and their advisers.\n\n7.4 If Variana is nevertheless liable under these terms, that liability is limited to no more than the invoice value of the assignment concerned, or to the part to which the liability relates, insofar as this limitation is permitted.\n\n7.5 Where possible, the client first gives Variana the opportunity to perform the service properly after all. If rectification is not possible, the limitation in paragraph 4 applies insofar as applicable.\n\n7.6 The client reports an alleged shortcoming in writing, with reasons, as soon as possible and preferably within fourteen days after receiving the result. Mandatory statutory rights remain unaffected.\n\nArticle 8 — Complaints\n\n8.1 Complaints about performance must be described fully and clearly and submitted to Variana in writing via info@variana.nl.\n\n8.2 Variana responds to a complaint within seven days of receipt. If more time is required, the client receives an acknowledgement within that period and an indication of when a more detailed response can be expected.\n\n8.3 The parties attempt to resolve a complaint by mutual agreement. If this is unsuccessful, the dispute may be submitted to the competent court as described in Article 9.\n\nArticle 9 — Final provisions\n\n9.1 Variana may transfer rights and obligations under the agreement to a third party insofar as permitted by the agreement and the applicable rules.\n\n9.2 Every agreement and the legal relationships arising from it are governed by Dutch law, without prejudice to applicable mandatory rights.\n\n9.3 Before resorting to court, the parties endeavour to settle the dispute by mutual agreement.\n\n9.4 For court disputes, the competent court in the district of The Hague is designated at first instance, without prejudice to statutory jurisdiction rules. Within one month after Variana has announced in writing its intention to bring proceedings before the designated court, a consumer may choose the court having jurisdiction under the law.\n\n9.5 The version of these terms accepted by the client when concluding the agreement continues to apply to that agreement.",
  "privacy": "Variana Privacy notice\n\nVersion 21 December 2026\n\nThis privacy notice explains which personal data we process through our website and services and how we use it. Variana respects your privacy and complies with the requirements of the General Data Protection Regulation (GDPR).\n\n1. Who are we?\n\nTWOC B.V. (The Wind Of Change), trading as Variana, is the controller for the processing described here. Address: Domburglaan 28, 2554 AR The Hague. Chamber of Commerce number: 54288509. VAT ID: NL858804335B01. Website: https://variana.nl. For general questions and privacy requests, email info@variana.nl.\n\nWe state why we use data, limit processing to what is necessary, request consent where required and take appropriate security measures. You can ask us to access, correct or delete your personal data.\n\n2. Our services\n\nVariana researches ideas and questions and delivers market analyses, business plans and blueprints, and specific outputs or specialist modules. We use AI and software for this. This notice applies to website visitors, clients, contact persons, sellers and people whose data appears in a case.\n\n3. What data do we process?\n\nContact details: name, email address, and organisation and phone number insofar as you provide them.\n\nOrder and invoicing data: contact and billing address, any company name, Chamber of Commerce and VAT numbers, selected complexity and service, price, order reference, consent declarations and the corresponding date and time. Payment is made afterwards by invoice; the case portal does not request direct-debit authorisation.\n\nCase data and results: your original explanation, idea, question and additional information, and the resulting analyses, plans and other outputs. If you include personal data, it may become part of the research and result.\n\nCommunication data: contact messages, correspondence about an assignment, questions, complaints and privacy requests.\n\nAccount and access data: for sellers and administrators, we process information including name, email address, role and secure-access data. For an access code, we record its use and the associated seller and case. We use a personal secure link for order status.\n\nTechnical data: our hosting and system providers may process connection and log data to provide and secure their services. Your cookie preference is saved in local browser storage on the public Variana website.\n\nWe usually receive this data from you, from the seller facilitating your access or from a contact person acting on the client's behalf. Relevant information from public sources may be used during research.\n\nProvide only information necessary for the assignment. Supply other people's data only where you may lawfully share it. Contact us before providing medical information or other special-category or sensitive personal data.\n\n4. What do we use data for?\n\nPerforming the assignment: registering a request, carrying out the selected service, producing the result, checking its content and quality and sharing it with the client. We use data to prepare and perform the agreement. For contact persons of a business client, we use data for our legitimate interest in performing and managing that client relationship.\n\nFinancial administration: recording the price and invoicing task, invoicing, recording payments and complying with statutory record-keeping obligations.\n\nCommunication: sending order and start confirmations, processing the assignment internally and answering questions or complaints. This is done to provide the service and maintain the client relationship.\n\nSellers and administration: making access codes available for one-time use, registering cases, attributing sales to the correct seller and keeping the corresponding records.\n\nSecurity and continuity: checking access, preventing abuse and duplicate processing, and investigating technical errors. We have a legitimate interest in providing a secure, functioning service.\n\nWe do not use order and case data for marketing without a separate appropriate legal basis or the required consent. The public website currently loads no analytics or marketing software.\n\n5. AI and service providers used\n\nVariana uses Anthropic's Claude for research. Information from the case may be passed to the AI service, including personal data where it appears in the supplied text. The output may also contain personal data. Variana checks the content and quality before delivery; the client remains responsible for their own decisions.\n\nGoogle Apps Script and Google Sheets support the case portal and registration. Research results are stored in Google Drive. The public website is served through GitHub Pages.\n\nResend handles order and start confirmations and internal order notifications to Variana. Those internal notifications contain the contact and invoicing details entered, the selected output, the original case and the consent declarations so that Variana can handle the assignment.\n\nThe contact form sends messages through Formspree. We use Strato for Variana email addresses and ordinary email handling. Results are shared by email or in the agreed manner after review.\n\nWe share data with service providers insofar as necessary for their role and work. Data may also be provided where required by law or a court order, or where necessary to handle a legal claim. Contact Variana for information about the processing applicable to your assignment.\n\n6. Processing outside the EEA\n\nService providers used may process data or make it accessible outside the European Economic Area. You can request information about the processing concerned and the arrangements and safeguards used by emailing info@variana.nl.\n\n7. Retention periods\n\nWe retain personal data for as long as needed for the purpose for which it is used, unless a statutory retention obligation or another valid reason requires longer retention.\n\nWe retain case information and results for performance, quality control, agreed aftercare and handling questions or disputes. We assess whether the assignment is complete, whether follow-up arrangements still apply and whether the data is still needed for a complaint or legal claim.\n\nWe retain contact details and correspondence while contact or the client relationship continues, and afterwards insofar as needed to handle that contact, complaints or obligations. Seller records and order approvals are retained for the corresponding administration and accountability.\n\nWe generally retain invoices and data forming part of the basic tax records for seven years. That period does not automatically apply to all substantive case information.\n\nThe public website remembers the cookie preference for 180 days. Retention periods for technical data held by providers depend on the service concerned and applicable arrangements. You can ask us which retention period or criteria apply to your data or submit a deletion request. A request may also cover the relevant storage and backup environments.\n\n8. Security\n\nWe take appropriate technical and organisational measures to protect personal data against loss, unauthorised access and unwanted disclosure. The website and case portal use encrypted HTTPS connections. The case portal checks seller and administrator roles and sessions and uses personal access codes and secure status links.\n\nCase records and research results are not made available through a public website overview. Keep a personal status link secure and share it only with people authorised to view the order concerned.\n\nIf a data breach is suspected, we assess the situation and take the measures and make the notifications required under the applicable rules.\n\n9. Your rights\n\nDepending on the circumstances, you may request information and access, correction, deletion, restriction of processing or transfer of your personal data. You may object to processing based on legitimate interests and withdraw consent where processing relies on it. Withdrawal does not affect earlier lawful processing.\n\nSend a request to info@variana.nl. We may ask for additional information where necessary to establish your identity. We generally respond within one month. Where the rules permit an extension, we inform you within that first month.\n\nThese rights apply insofar as relevant to the situation. If we cannot fully comply with a request, we explain why. You may submit a complaint to the Dutch Data Protection Authority via https://autoriteitpersoonsgegevens.nl.\n\n10. Cookies and local browser storage\n\nThe public website currently uses no analytics or marketing cookies and loads no tracking software. Fonts, images, video and sample reports are served from the website itself. We remember your cookie preference on your device. You can change it through Cookie preferences in the footer.\n\nThe case portal opens through Google Apps Script and uses functional browser storage for, among other things, an open case, secure order status and a seller or administrator session. Google may use cookies for the operation and security of its own environment. This may also depend on your Google sign-in and browser settings.\n\nMore information is provided in our Cookie notice: https://variana.nl/cookieverklaring/.\n\n11. Third-party websites\n\nThis notice applies to processing by Variana. External links, including client logos and LinkedIn, open the relevant website only when you click them. Those websites are subject to the provider's privacy information and settings.\n\n12. Changes and contact\n\nWe may update this Privacy notice when our services or processing change. The current version is available at https://variana.nl/privacyverklaring/. Where necessary, we will also inform those affected of significant changes.\n\nFor questions about this notice or your personal data, contact TWOC B.V. / Variana via info@variana.nl or Domburglaan 28, 2554 AR The Hague.",
  "contact": "info@variana.nl"
};}


const ORDER_POLICY_VERSION_ = 'variana-bestelling-2026-12-12-v1';

function defaultOrderConfig_() {
  return {
    enabled: false,
    checkoutVersion: 2,
    mode: 'test',
    approvedPolicyHash: '',
    deliveryHours: 48,
    deliveryWorkingDays: 2,
    paymentTermDays: 14,
    dailyLimit: 3,
    merchant: {
      name: 'TWOC B.V. (The Wind Of Change)',
      address: 'Domburglaan 28, 2554 AR Den Haag',
      kvk: '54288509',
      vat: 'NL858804335B01',
      email: 'randy@variana.nl',
      confirmed: true
    },
    mailFrom: 'Variana <randy@variana.nl>',
    packages: [
      {id:'startup_scaleup', name:'Start-ups en Scale-ups', netCents:150000},
      {id:'mkb', name:'(Groot)-MKB', netCents:350000},
      {id:'enterprise', name:'Enterprise', netCents:1250000}
    ]
  };
}

function euroText_(cents) {
  return '€ ' + (cents / 100).toLocaleString('nl-NL', {minimumFractionDigits:2, maximumFractionDigits:2});
}

function orderPolicy_(config) {
  if(config.checkoutVersion===2)return checkoutPolicy_(config);
  const m = config.merchant;
  const terms = [
    'BESTELVOORWAARDEN VARIANA — ' + ORDER_POLICY_VERSION_,
    'Dienstverlener: ' + m.name + ', ' + m.address + '. KvK ' + m.kvk + '. Btw-id ' + (m.vat || '[nog bevestigen]') + '. Contact: ' + m.email + '.',
    'Product: één bedrijfsplan en organisatieblauwdruk op basis van het ingediende vraagstuk. De doelgroep bepaalt de complexiteit, omvang van de uitwerking en prijs. Er worden geen interviews, revisierondes, paginatallen of financieringsgaranties toegezegd.',
    'De bij de bestelsamenvatting getoonde eenmalige prijs, doelgroep en btw-specificatie gelden voor deze bestelling. Online bestellen is in deze eerste inrichting uitsluitend beschikbaar voor een Nederlands factuuradres onder de reguliere Nederlandse btw-behandeling.',
    'Door de definitieve knop Bestel met betalingsverplichting te gebruiken, geeft de klant opdracht en verplicht de klant zich de getoonde prijs te betalen. Er vindt geen online betaling of automatische incasso plaats. De factuur volgt achteraf en heeft een betalingstermijn van ' + config.paymentTermDays + ' kalenderdagen na factuurdatum.',
    'Zakelijke opdrachtgevers geven een definitieve opdracht tot directe uitvoering. Annulering na aanvaarding is niet mogelijk, behoudens dwingend recht en andere wettelijke mogelijkheden om de overeenkomst te beëindigen. De klant verklaart bevoegd te zijn namens de opgegeven organisatie te bestellen. Een particuliere opdrachtgever wordt niet door de keuze van een doelgroep als zakelijke opdrachtgever aangemerkt.',
    'Uitvoering begint na de overeengekomen startkeuze. Oplevering vindt plaats binnen ' + config.deliveryHours + ' uur na de start. Bij uitgestelde uitvoering geldt deze termijn vanaf de op de bevestiging vermelde startdatum. Het resultaat wordt intern op inhoud en kwaliteit gecontroleerd en volgens de bestaande afspraken gedeeld.',
    'De klant levert een juiste onderzoeksvraag, juiste contact- en factuurgegevens en de benodigde informatie. De oorspronkelijke vraag wordt bewaard. Bevindingen en plannen ondersteunen besluitvorming; de klant blijft verantwoordelijk voor besluiten en voor toetsing van relevante aannames.',
    'Voor consumenten geldt in beginsel veertien dagen bedenktijd na het sluiten van de overeenkomst. De klant kan zonder reden herroepen via Koop ongedaan maken in de casusomgeving, het modelformulier of een bericht aan ' + m.email + '. Een account is daarvoor niet nodig.',
    'Een consument kan afzonderlijk verzoeken om uitvoering tijdens de bedenktijd. Bij herroeping tijdens de uitvoering kan uitsluitend een evenredige vergoeding voor daadwerkelijk verrichte dienstverlening verschuldigd zijn, voor zover aan de wettelijke voorwaarden is voldaan. Deze vergoeding wordt bepaald naar het werkelijk uitgevoerde deel van de afgesproken dienst in verhouding tot de overeengekomen totaalprijs. De start van een Claude-sessie maakt niet automatisch het hele bedrag verschuldigd als annuleringskosten.',
    'Het herroepingsrecht kan na volledige uitvoering van de dienst vervallen wanneer de consument vooraf uitdrukkelijk met de uitvoering tijdens de bedenktijd heeft ingestemd en heeft erkend dat het recht na volledige uitvoering vervalt. Zonder die verklaringen wordt niet tijdens de bedenktijd gestart.',
    'Een herroepingsverzoek wordt met datum, tijd en orderreferentie bevestigd. Nog niet begonnen werk wordt geblokkeerd. Verzoeken tijdens uitvoering, eventuele kosten en correctie van de factuur worden door Variana beoordeeld; het systeem neemt daarover geen automatische financiële beslissing.',
    'Bij een onzekere technische start blijft de bestelling bewaard en onderzoekt Variana de bestaande aanvraag. De klant hoeft niet opnieuw te bestellen. Bij niet of niet tijdig kunnen leveren neemt Variana contact op over een passende oplossing. Wettelijke rechten van consumenten blijven gelden.',
    'Op de overeenkomst is Nederlands recht van toepassing, zonder afbreuk te doen aan dwingende rechten. Vragen of klachten kunnen naar ' + m.email + '.'
  ].join('\n\n');
  const privacy = [
    'PRIVACY-INFORMATIE VARIANA — ' + ORDER_POLICY_VERSION_,
    m.name + ' verwerkt naam, contactmail, factuuradres, klanttype, eventuele bedrijfsgegevens, doelgroep, vraagstuk en bestelakkoorden voor de bestelling, uitvoering, contact, facturatie en wettelijke administratie.',
    'De website wordt aangeboden via GitHub Pages. De afgeschermde aanvraag- en factuurregistratie gebruikt Google Apps Script en Google Sheets. Het onderzoek wordt uitgevoerd via de bestaande Claude-koppeling; de resultaten worden in de bestaande Google Drive-omgeving opgeslagen. Voor order- en startbevestigingen gebruikt de toepassing de geconfigureerde mailverzenddienst Resend. Bestelgegevens worden niet voor marketing gebruikt zonder een afzonderlijk verzoek.',
    'Het orderregister en de Drive-bestanden worden niet openbaar gemaakt voor deze bestelroute. Voor een beveiligde bestelstatus wordt een geheim, ordergebonden toegangstoken gebruikt. Deel die statuslink alleen met personen die de bestelling mogen bekijken.',
    'Factuurgegevens worden bewaard volgens de wettelijke administratieplicht. Overige gegevens worden bewaard zolang nodig voor de uitvoering, kwaliteitscontrole, afhandeling en eventuele geschillen; de verantwoordelijke stelt de concrete bewaartermijn vast. Voor vragen, inzage of andere privacyrechten: ' + m.email + '.'
  ].join('\n\n');
  return {version:ORDER_POLICY_VERSION_, terms, privacy,contact:m.email};
}

function orderConfig_() {
  const saved = props_().getProperty('ORDER_CONFIG');
  return saved ? upgradeCheckoutConfig_(JSON.parse(saved)) : defaultOrderConfig_();
}


// Direct-afnemen catalog and immutable order declarations. Amounts are cents, excluding VAT.
const CHECKOUT_POLICY_VERSION_='variana-direct-afnemen-2026-12-21-v8';
function checkoutAudiences_(){return [
  {id:'enterprise',name:'Enterprise',description:'Zeer grote en complexe vraagstukken met extreem veel variabelen, zoals grote personeelsbestanden en omvangrijke stakeholdernetwerken.'},
  {id:'mkb',name:'MKB',description:'Vraagstukken met personeel en bestaande netwerken, beginnende of bestaande marktpenetratie en opschaling van de organisatie.'},
  {id:'startup_scaleup',name:'Start-up, scale-up of individu',description:'Pas op de markt, nog geen marktpenetratie of nog in de fase van een idee.'}
];}
function checkoutProducts_(){return [
  {id:'analyses',name:'Marktanalyses',description:'Eén pakket met SWOT-, concurrentie-, stakeholder-, omgevings- en algehele marktanalyse.',scope:['SWOT-analyse','Concurrentieanalyse','Stakeholderanalyse','Omgevingsanalyse','Algehele marktanalyse'],prices:{startup_scaleup:50000,mkb:250000,enterprise:500000}},
  {id:'blueprint',name:'Bedrijfsplan / blauwdruk',description:'Brengt het gehele speelveld en de benodigde organisatie om daarop in te spelen zeer uitgebreid in kaart.',scope:['Het gehele speelveld','De benodigde organisatie om daarop in te spelen','Uitgebreid bedrijfsplan en organisatieblauwdruk'],prices:{startup_scaleup:150000,mkb:350000,enterprise:1250000}},
  {id:'specialist',name:'Specifieke vraag',description:'Leg een concrete vraag voor en geef de informatie die nodig is om die zorgvuldig te beantwoorden.',scope:[],prices:{startup_scaleup:150000,mkb:350000,enterprise:750000}}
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
function checkoutDeliveryText_(offer){return offer.deliveryWorkingDays?'binnen twee werkdagen':'binnen '+offer.deliveryHours+' uur na de start';}
function checkoutConsentTexts_(offer,queued){return {
  termsAndCosts:'Ik ga akkoord met de Algemene voorwaarden en Privacyverklaring. Ik ben mij ervan bewust dat ik een dienst ter waarde van '+euroText_(offer.netCents)+' exclusief btw afneem en ga akkoord met het betalen hiervan. Ik begrijp dat Variana direct na indiening kosten maakt. Betaling vindt achteraf per factuur plaats, binnen '+offer.paymentTermDays+' kalenderdagen na factuurdatum.',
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
function checkoutPolicy_(config){return varianaPolicyDocuments_();}
function upgradeCheckoutConfig_(saved){return {...saved,checkoutVersion:2,deliveryHours:48,deliveryWorkingDays:2};}
function checkoutContractText_(v){
  const o=v.order,b=o.invoice,p=o.offer,a=o.consents;
  const price=o.priceDisplay==='net'?'Prijs '+euroText_(p.netCents)+' exclusief btw.':'Totaal '+euroText_(p.grossCents)+' inclusief btw. Exclusief btw '+euroText_(p.netCents)+'. Btw (21%) '+euroText_(p.vatCents)+'.';
  return [o.mode==='test'?'TEST — geen betaalverplichting, factuur of echt onderzoek.':'BESTELBEVESTIGING VARIANA','Bestelling: '+v.id,'Aanvaard: '+new Date(o.acceptedAt).toISOString(),'Doelgroep: '+p.targetGroup+'\nUitwerking: '+p.product+'\nScope: '+p.scope.join('; '),price,'Facturatie achteraf. Betalingstermijn: '+p.paymentTermDays+' kalenderdagen na factuurdatum. Er vindt geen online betaling of incasso plaats.','Factuurgegevens:\n'+[b.name,b.company,b.email,b.street,b.postalCode+' '+b.city,'Nederland',b.kvk?'KvK '+b.kvk:'',b.vatId?'Btw-id '+b.vatId:''].filter(Boolean).join('\n'),'Start: '+(o.processingDelayedAtAcceptance?'directe uitvoering aangevraagd na indiening en bevestiging.':'directe uitvoering aangevraagd na indiening en bevestiging.'),'Levertijd: '+checkoutDeliveryText_(p)+'.','Actief aangevinkte klantverklaringen op '+new Date(o.acceptedAt).toISOString()+':\n1. '+a.declarationTexts.termsAndCosts+'\n2. '+a.declarationTexts.directWaiver,'Oorspronkelijke casus:\n'+o.input.title+'\n\n'+v.description,o.policy.terms,o.policy.privacy,...(['variana-direct-afnemen-2026-12-15-v7','variana-direct-afnemen-2026-12-21-v8'].includes(o.policy.version)?[]:['Modelformulier voor herroeping (alleen invullen wanneer u wilt herroepen):\nAan: '+o.policy.contact+'\nHierbij deel ik mee dat ik onze overeenkomst betreffende '+p.product+' herroep.\nBestelling: '+v.id+'\nBesteld op: '+new Date(o.acceptedAt).toISOString()+'\nNaam: '+b.name+'\nAdres: '+b.street+', '+b.postalCode+' '+b.city+'\nDatum: …\nHandtekening (alleen bij verzending op papier): …'])].join('\n\n');
}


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
