// Build the native customer portal from the same authoritative Google UI.
import '../casus-google/build.mjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const here=new URL('./',import.meta.url);
let page=(await readFile(new URL('../casus-google/Page.html',here),'utf8')).replace(/\r\n?/g,'\n');
function replaceOne(old,next){
  if(page.split(old).length!==2)throw new Error('Native portal source changed: '+old.slice(0,100));
  page=page.replace(old,()=>next);
}
replaceOne('<meta charset="utf-8">','<meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer">');
replaceOne('<nav id="nav" aria-label="Verkopers en beheer"><button class="plain" data-view="login">Verkoper inloggen</button></nav>',
  '<nav id="nav" aria-label="Verkopers en beheer"><a class="plain" href="https://script.google.com/macros/s/AKfycby_B5t4GbOEywmI3WuxYAeD4h6KTdUQxLnMtrefWLZ6ZKjF8HC2ZlH0jRP2fF7pVLi4/exec" rel="noreferrer">Verkoper inloggen</a></nav>');
replaceOne('<div id="app"><section class="card narrow"><h1>Even laden</h1><p>De casusomgeving wordt geopend.</p></section></div></main>',
  '<div id="app"><section class="card narrow"><h1>Even laden</h1><p>De casusomgeving wordt geopend.</p></section></div><p class="muted"><a href="https://script.google.com/macros/s/AKfycby_B5t4GbOEywmI3WuxYAeD4h6KTdUQxLnMtrefWLZ6ZKjF8HC2ZlH0jRP2fF7pVLi4/exec" rel="noreferrer">Eerder gestart in de Google-omgeving? Open die omgeving om verder te gaan.</a> Bestel dezelfde casus niet opnieuw.</p></main>');
// Avoid storing new customer credentials in long-lived origin-wide localStorage.
page=page.replaceAll("localStorage.getItem('variana_", "sessionStorage.getItem('variana_casus_")
  .replaceAll("localStorage.setItem('variana_", "sessionStorage.setItem('variana_casus_")
  .replaceAll("localStorage.removeItem('variana_", "sessionStorage.removeItem('variana_casus_")
  .replaceAll("'variana_draft'", "'variana_casus_draft'");
replaceOne("let token=load('session'),user=null,boot=null,issueId=uid('iss'),lastVoucher=null,activation=null;",
  "let token=null,user=null,boot=null,issueId=uid('iss'),lastVoucher=null,activation=null;");
const rpcStart=page.indexOf('const api=data=>new Promise((resolve,reject)=>google.script.run');
const rpcEnd=page.indexOf('\n',rpcStart);
if(rpcStart<0||rpcEnd<0)throw new Error('Missing original RPC client');
page=page.slice(0,rpcStart)+`const api=async data=>{
  const result=await fetch('/casus/api',{method:'POST',credentials:'omit',cache:'no-store',
    redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...data,language:portalLanguage(),translationVersion:'variana-en-1'})})
    .then(async r=>{if(!r.ok)throw Error('http');return await r.json();})
    .catch(()=>{throw Error('De verbinding is onderbroken. Verstuur dezelfde casus niet opnieuw; laat Randy de aanvraag controleren.');});
  if(!result||!result.ok)throw Error(result?.error||'De aanvraag is niet bevestigd.');
  return result.data;
};`+page.slice(rpcEnd);
const nativeLocation=`
const portalLocation={
  getLocation(callback){
    const u=new URL(window.location.href),f=new URLSearchParams(u.hash.slice(1));
    const order=f.get('order'),token=f.get('token');
    const hash=/^ord_[a-f0-9]{32}$/.test(order||'')&&/^[a-f0-9]{64}$/.test(token||'')
      ?new URLSearchParams({order,token}).toString():'';
    callback({parameter:u.searchParams.get('lang')==='en'?{lang:'en'}:{},hash});
  },
  replace(_state,params,hash){
    const u=new URL('/casus/',window.location.origin),f=new URLSearchParams(hash||'');
    if(params&&params.lang==='en')u.searchParams.set('lang','en');
    const order=f.get('order'),token=f.get('token');
    if(/^ord_[a-f0-9]{32}$/.test(order||'')&&/^[a-f0-9]{64}$/.test(token||''))u.hash=new URLSearchParams({order,token}).toString();
    window.history.replaceState({},'',u.pathname+u.search+u.hash);
  }
};
`;
page=page.replaceAll('google.script.url.getLocation','portalLocation.getLocation')
  .replaceAll('google.script.history.replace','portalLocation.replace');
replaceOne("const portalLanguage=()=>window.VARIANA_I18N?.language||document.documentElement.dataset.initialLanguage||'nl';",nativeLocation+"const portalLanguage=()=>window.VARIANA_I18N?.language||(new URLSearchParams(location.search).get('lang')==='en'?'en':'nl');");
if(page.includes('google.script.'))throw new Error('Unconverted Google UI dependency');
const scripts=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if(scripts.length!==1)throw new Error('Unexpected inline script count');
const hash=createHash('sha256').update(scripts[0][1],'utf8').digest('base64');
const csp="default-src 'none'; script-src 'self' 'sha256-"+hash+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; font-src 'self'";
await mkdir(new URL('dist/',here),{recursive:true});
await writeFile(new URL('dist/portal.html',here),page);
await writeFile(new URL('dist/csp.txt',here),csp);
console.log('Native customer portal generated. No production route changed.');
