const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Source-contract checks only. No DOM rendering, email launch or network requests.
function audit(html,js,css){
 const checks=[];const check=(name,ok)=>checks.push({name,ok:!!ok});
 const tag=id=>html.match(new RegExp('<[^>]+\\bid="'+id+'"[^>]*>'))?.[0]||"";
 for(const id of ["it-builder","eor-builder","quote-summary"])check(id+" starts hidden",/\bhidden\b/.test(tag(id))&&!/\bdivision\b/.test(tag(id)));
 check("Selection prompt initially visible",!!tag("choose-note")&&!/\bhidden\b/.test(tag("choose-note")));
 check("Hidden CSS rule",/\[hidden\]\s*\{\s*display\s*:\s*none\s*!important/.test(css));
 const render=js.match(/function renderAll\(\)\{[^\n]+/u)?.[0]||"";
 for(const [id,expr] of [["it-builder","!state.wantICT"],["eor-builder","!state.wantEOR"],["quote-summary","!(state.wantICT||state.wantEOR)"],["choose-note","state.wantICT||state.wantEOR"]])check(id+" follows selections",render.includes("$('"+id+"').hidden="+expr+";"));
 check("Both selector change handlers re-render",js.includes("['want-ict','want-eor'].forEach")&&js.includes("state[id==='want-ict'?'wantICT':'wantEOR']=ev.target.checked;renderAll();"));
 check("Project-only EOR visibility",js.includes("$('eor-recurring').hidden=state.eorMode==='project'")&&js.includes("$('eor-project-note').hidden=state.eorMode!=='project'"));
 const form=html.match(/<form\b[^>]*id="contact-form"[\s\S]*?<\/form>/)?.[0]||"";
 check("Form says open draft, not send",form.includes("Open enquiry in your email app")&&form.includes("Review and send it")&&/type="button"\s+id="copy-enquiry"/.test(form));
 check("Name and email required",/<input name="name"[^>]*\brequired\b/.test(form)&&/<input name="email"[^>]*type="email"[^>]*\brequired\b/.test(form));
 const handlers=js.split("\n").find(l=>l.startsWith("$('contact-form').addEventListener('submit'"))||"";
 check("Submit prevents network form post",handlers.includes("ev.preventDefault()")&&handlers.includes("reportValidity()")&&handlers.includes("location.href='mailto:")&&!/\bfetch\s*\(|XMLHttpRequest|sendBeacon/.test(handlers));
 check("Explicit nothing-sent status",handlers.includes("Nothing has been sent by this website."));
 check("Copy uses clipboard and validates",handlers.includes("navigator.clipboard.writeText(enquiryText())")&&handlers.includes("if(!$('contact-form').reportValidity())return"));
 check("Enquiry draft includes selected estimate",js.includes("state.wantICT||state.wantEOR?estimateText():"));
 check("Quote attachment stays in page",js.includes("$('attach-quote').addEventListener('click',()=>{$('quote-attached').hidden=false;renderTotals();"));
 return checks;
}
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const results = audit(read('public/index.html'), read('public/site-app.js'), read('public/update.css'));
for (const result of results) assert.ok(result.ok, result.name);
console.log(`${results.length} calculator/enquiry source-contract checks passed.`);
