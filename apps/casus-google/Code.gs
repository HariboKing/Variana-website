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
