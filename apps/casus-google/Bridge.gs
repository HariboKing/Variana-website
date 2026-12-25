// Optional customer-only HTTP bridge for the native Variana frontend.
// Disabled unless CASUS_BRIDGE_SECRET is configured in private Script Properties.
// The existing HtmlService doGet/rpc, owner login and all order processing remain unchanged.
const CASUS_CUSTOMER_ACTIONS_ = Object.freeze([
  'boot','claim','submit','status','orderCatalog','orderDraft','orderConfirm',
  'orderStatus','orderContract','orderWithdraw'
]);
function casusBridgeJson_(value){
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function casusBridgeEqual_(a,b){
  if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
function doPost(e){
  const denied=()=>casusBridgeJson_({ok:false,error:'De casusverbinding is niet beschikbaar.'});
  try{
    const key=props_().getProperty('CASUS_BRIDGE_SECRET');
    if(!/^[a-f0-9]{64}$/.test(key||''))return denied();
    const raw=e&&e.postData&&e.postData.contents;
    if(typeof raw!=='string'||raw.length>900000)return denied();
    const packet=JSON.parse(raw);
    if(!packet||packet.version!==1||!Number.isSafeInteger(packet.ts)||
       Math.abs(Date.now()-packet.ts)>120000||!/^[a-f0-9-]{36}$/.test(packet.nonce||'')||
       typeof packet.payload!=='string'||packet.payload.length>220000||
       !/^[a-f0-9]{64}$/.test(packet.signature||''))return denied();
    const message='variana-casus-v1\n'+packet.ts+'\n'+packet.nonce+'\n'+packet.payload;
    const expected=Utilities.computeHmacSha256Signature(message,key,Utilities.Charset.UTF_8)
      .map(x=>((x+256)%256).toString(16).padStart(2,'0')).join('');
    if(!casusBridgeEqual_(expected,packet.signature))return denied();
    const data=JSON.parse(packet.payload);
    if(!data||Array.isArray(data)||typeof data!=='object'||
       !CASUS_CUSTOMER_ACTIONS_.includes(data.action)||data.preview===true)return denied();
    // Signed requests are short-lived. The replay cache is an additional guard;
    // the existing order/voucher idempotency and authorization remain authoritative.
    const fresh=lock_(()=>{
      const cache=CacheService.getScriptCache(),k='casus-bridge:'+packet.nonce;
      if(cache.get(k))return false;
      cache.put(k,'1',300);
      return true;
    });
    if(!fresh)return denied();
    delete data.token;data.preview=false;
    const result=rpc(data);
    if(data.action==='boot'&&result&&result.ok&&result.data){
      const b=result.data;
      return casusBridgeJson_({ok:true,data:{
        ready:b.ready===true,canSetup:false,canOwnerLogin:false,
        ordersAvailable:b.ordersAvailable===true,ordersDelayed:b.ordersDelayed===true,
        url:'https://variana.nl/casus/'
      }});
    }
    return casusBridgeJson_(result);
  }catch(_){return denied();}
}
