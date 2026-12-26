import {test} from "node:test";
import assert from "node:assert/strict";
import {onRequest} from "../functions/api/enquiry.js";
const host="preview.example.test";
const payload={name:" QA Test ",email:"qa@example.invalid",message:"synthetic fixture",market:"uk",consent:true,turnstileToken:"fixture-token"};
const request=(data=payload,options={})=>new Request("https://"+host+"/api/enquiry",{
  method:"POST",headers:{"Origin":"https://"+host,"Content-Type":"application/json",...options.headers},body:JSON.stringify(data)
});
let binds, writes, calls;
function env(changes=1,success=true) {
  binds=null; writes=0; calls=0;
  return {LEAD_CAPTURE_ENABLED:"true",LEAD_HOSTNAME:host,TURNSTILE_SECRET:"test-only",
    LEADS_DB:{prepare(sql){assert.match(sql,/INSERT OR IGNORE/);return {bind(...args){binds=args;return {async run(){writes++;return {success,meta:{changes}}}}}}}}};
}
function stub(t, data={success:true,hostname:host,action:"newclearus_enquiry"}){
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    calls++; assert.equal(url,"https://challenges.cloudflare.com/turnstile/v0/siteverify");
    assert.equal(init.method,"POST");return Response.json(data);
  });
}
test("default disabled without side effects",async()=>assert.equal((await onRequest({request:request(),env:{}})).status,503));
test("non-POST rejected",async()=>assert.equal((await onRequest({request:new Request("https://"+host+"/api/enquiry"),env:{}})).status,405));
test("wrong origin rejected",async t=>{const e=env();stub(t);assert.equal((await onRequest({request:request(payload,{headers:{Origin:"https://wrong.example"}}),env:e})).status,403);assert.equal(calls,0)});
test("consent required",async t=>{const e=env();stub(t);assert.equal((await onRequest({request:request({...payload,consent:false}),env:e})).status,400);assert.equal(writes,0)});
test("invalid email rejected",async()=>assert.equal((await onRequest({request:request({...payload,email:"invalid"}),env:env()})).status,400));
test("oversized body rejected",async()=>assert.equal((await onRequest({request:request({...payload,message:"x".repeat(13000)}),env:env()})).status,413));
test("invalid challenge rejected",async t=>{const e=env();stub(t,{success:false});assert.equal((await onRequest({request:request(),env:e})).status,403);assert.equal(writes,0)});
test("wrong hostname/action rejected",async t=>{const e=env();stub(t,{success:true,hostname:host,action:"other"});assert.equal((await onRequest({request:request(),env:e})).status,403);assert.equal(writes,0)});
test("successful storage uses bound parameters and no raw token",async t=>{const e=env();stub(t);const r=await onRequest({request:request(),env:e});assert.equal(r.status,201);const d=await r.json();assert.equal(d.status,"received");assert.equal(binds[0],d.reference);assert.equal(binds[1],"QA Test");assert.equal(binds[2],payload.email);assert.equal(binds[5].length,64);assert.notEqual(binds[5],payload.turnstileToken);assert.equal(writes,1)});
test("duplicate token hash returns conflict",async t=>{const e=env(0);stub(t);assert.equal((await onRequest({request:request(),env:e})).status,409)});
test("failed database write never reports received",async t=>{const e=env(1,false);stub(t);assert.equal((await onRequest({request:request(),env:e})).status,503)});
test("verification outage fails closed",async t=>{const e=env();t.mock.method(globalThis,"fetch",async()=>{throw new Error("offline")});assert.equal((await onRequest({request:request(),env:e})).status,503);assert.equal(writes,0)});
