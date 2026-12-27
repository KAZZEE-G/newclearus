import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountEnquiry} from './enquiry-ui.mjs';
function fixture({enabled=true, hostname='preview.example.test', valid=true, market='uk'}={}) {
  const element=()=>({checked:false,disabled:false,textContent:'',events:{},addEventListener(k,f){this.events[k]=f;}});
  const consent=element(),button=element(),status=element(),challenge=element();
  const panel={querySelector:s=>({'[data-consent]':consent,button,'[role=status]':status,'[data-challenge]':challenge}[s]),remove(){this.removed=true;}};
  globalThis.document={createElement:()=>panel};
  globalThis.location={protocol:'https:',hostname:'preview.example.test'};
  const calls=[];let options,resets=0,response=()=>Promise.resolve({status:503,json:async()=>({})});
  const form={elements:{name:{value:'QA Fiction'},email:{value:'qa@example.invalid'},message:{value:'Synthetic fixture'}},append(p){this.panel=p;},reportValidity:()=>valid};
  const turnstile={render(el,o){options=o;return 1;},reset(){resets++;}};
  const result=mountEnquiry({form,region:()=>market,config:{enabled,hostname,siteKey:'fixture'},turnstile,fetcher:(url,init)=>{calls.push({url,init});return response();}});
  return {result,form,consent,button,status,calls,get options(){return options;},get resets(){return resets;},respond(f){response=f;},authorize(){consent.checked=true;consent.events.change();options.callback('synthetic-token');},click:()=>button.events.click()};
}
const reference='12345678-1234-1234-1234-123456789abc';
test('disabled or wrong hostname does not mount',()=>{assert.equal(fixture({enabled:false}).result,null);assert.equal(fixture({hostname:'wrong.test'}).result,null);});
test('consent, challenge and expiry gate the button',()=>{const f=fixture();assert.equal(f.button.disabled,true);f.consent.checked=true;f.consent.events.change();assert.equal(f.button.disabled,true);f.options.callback('token');assert.equal(f.button.disabled,false);f.options['expired-callback']();assert.equal(f.button.disabled,true);});
test('invalid form never posts',async()=>{const f=fixture({valid:false});f.authorize();await f.click();assert.equal(f.calls.length,0);});
test('invalid market never posts',async()=>{const f=fixture({market:'sa'});f.authorize();await f.click();assert.equal(f.calls.length,0);});
test('503 fails closed and resets with minimal payload',async()=>{const f=fixture();f.authorize();await f.click();assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'/api/enquiry');assert.equal(f.calls[0].init.redirect,'error');assert.deepEqual(JSON.parse(f.calls[0].init.body),{name:'QA Fiction',email:'qa@example.invalid',message:'Synthetic fixture',market:'uk',consent:true,turnstileToken:'synthetic-token'});assert.match(f.status.textContent,/Storage not confirmed/);assert.equal(f.resets,1);assert.equal(f.button.disabled,true);});
test('false 200 receipt rejected',async()=>{const f=fixture();f.authorize();f.respond(async()=>({status:200,json:async()=>({status:'received',reference})}));await f.click();assert.match(f.status.textContent,/Storage not confirmed/);});
test('201 receipt locks out duplicate clicks',async()=>{const f=fixture();f.authorize();f.respond(async()=>({status:201,json:async()=>({status:'received',reference})}));await f.click();assert.match(f.status.textContent,/Test enquiry stored/);f.options.callback('second-token');await f.click();assert.equal(f.calls.length,1);assert.equal(f.button.disabled,true);});
test('network outage fails closed without mail fallback',async()=>{const f=fixture();f.authorize();f.respond(async()=>{throw Error('offline');});await f.click();assert.match(f.status.textContent,/Storage not confirmed/);assert.equal(f.resets,1);});
test('online action does not register a form submit handler',()=>{const f=fixture();assert.equal(f.form.panel,f.result);assert.equal(f.form.onsubmit,undefined);assert.match(f.result.innerHTML,/type="button"/);});
