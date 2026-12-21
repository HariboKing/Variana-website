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
