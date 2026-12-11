import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep, basename } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
const php=process.env.VARIANA_PHP;
if(!php) throw Error('Set VARIANA_PHP to the PHP executable.');
const root=mkdtempSync(join(tmpdir(),'variana-http-'));
const args=(process.env.VARIANA_PHP_ARGS||'').split('|').filter(Boolean);
const source=resolve(import.meta.dirname,'..');
cpSync(source,join(root,'casus'),{recursive:true,filter:path=>!path.includes('private/config.php')&&!path.includes('private/sessions')});
const fixture=JSON.parse(execFileSync(php,[...args,join(source,'tests/http-fixture.php'),join(root,'casus')],{encoding:'utf8'}));
const child=spawn(php,[...args,'-S','127.0.0.1:8898','-t',root],{env:{...process.env,VARIANA_TESTING:'1'},stdio:['ignore','pipe','pipe']});
let stderr='';child.stderr.on('data',data=>{stderr+=data;});
const origin='http://127.0.0.1:8898';
const base=origin+'/casus/';
const cookie=`variana_test=${fixture.session}`;
async function post(data,extra={}){return fetch(base+'?r=verkoop',{method:'POST',redirect:'manual',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded',...extra},body:new URLSearchParams({csrf:fixture.csrf,...data})});}
try{
  let ready=false;
  for(let i=0;i<50;i++){try{const r=await fetch(base);if(r.ok){ready=true;break;}}catch{}await delay(60);}
  assert.ok(ready,stderr);
  const anonymous=await fetch(base+'?r=beheer');const html=await anonymous.text();assert.ok(html.includes('Stuur mij een inlogcode'));assert.ok(!html.includes('Casusregister'));
  assert.ok(anonymous.headers.get('content-security-policy').includes("frame-ancestors 'none'"));assert.ok(anonymous.headers.get('cache-control').includes('no-store'));
  assert.equal((await post({action:'issue',issue_id:fixture.issue_id},{Origin:'https://evil.example'})).status,403);
  assert.equal((await post({action:'issue',issue_id:fixture.issue_id,csrf:'wrong'})).status,403);
  assert.equal((await post({action:'issue',issue_id:fixture.issue_id})).status,303);
  const codePage=await fetch(base+'?r=code',{headers:{Cookie:cookie}});const issued=await codePage.text();assert.ok(issued.includes('Bericht met link en code'));
  assert.equal((await post({action:'issue',issue_id:fixture.issue_id})).status,303);
  const issuedAgain=await (await fetch(base+'?r=code',{headers:{Cookie:cookie}})).text();
  assert.equal(issued.match(/persoonlijke toegangscode: ([A-Z2-9-]+)/)[1],issuedAgain.match(/persoonlijke toegangscode: ([A-Z2-9-]+)/)[1]);
  const forbidden=await post({action:'seller_save',email:'intruder@example.com',name:'Intruder'});assert.ok((await forbidden.text()).includes('geen toegang'));
  const customer=await fetch(base);const customerHtml=await customer.text();const customerCookie=customer.headers.get('set-cookie').split(';')[0];const csrf=customerHtml.match(/name="csrf" value="([a-f0-9]+)"/)[1];
  const unlock=await fetch(base,{method:'POST',redirect:'manual',headers:{Origin:origin,Cookie:customerCookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,action:'unlock',code:fixture.code})});assert.equal(unlock.status,303);
  const form=await (await fetch(base,{headers:{Cookie:customerCookie}})).text();assert.ok(form.includes('name="description"'));assert.ok(form.includes('name="customer_email"'));
  const requestId=form.match(/name="request_id" value="([a-z0-9_]+)"/)[1];
  const disabled=await fetch(base,{method:'POST',headers:{Origin:origin,Cookie:customerCookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,action:'submit_case',request_id:requestId,customer_name:'Test',customer_email:'test@example.com',organisation:'',title:'Test',description:'Original text'})});assert.ok((await disabled.text()).includes('code is niet verbruikt'));
  console.log('HTTP checks passed: anonymous access, roles, CSRF, origin, issuance replay, code unlock, customer form and disabled starts. No external email or Claude call.');
}finally{
  child.kill();await new Promise(resolve=>child.once('exit',resolve));
  assert.ok(resolve(root).startsWith(resolve(tmpdir())+sep) && basename(root).startsWith('variana-http-'));
  rmSync(root,{recursive:true,force:true});
}
