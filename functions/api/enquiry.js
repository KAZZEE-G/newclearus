const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const MAX_BYTES = 12288;
const ACTION = "newclearus_enquiry";
const response = (status, data, extra = {}) =>
  new Response(JSON.stringify(data), {status, headers:{...HEADERS,...extra}});

async function readBody(request) {
  const limit = Number(request.headers.get("Content-Length") || 0);
  if (limit > MAX_BYTES) throw new RangeError("body");
  const reader = request.body?.getReader();
  if (!reader) throw new TypeError("body");
  const parts = [];
  let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new RangeError("body"); }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part,offset); offset += part.byteLength; }
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}

function validate(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const str = (value,max,min=0) => typeof value === "string" && value.trim().length>=min && value.trim().length<=max ? value.trim() : null;
  const name=str(raw.name,120,1), email=str(raw.email,254,3), message=str(raw.message??"",6000);
  const token=str(raw.turnstileToken,2048,1);
  const market=["uk","usa"].includes(raw.market)?raw.market:null;
  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      message===null || !token || !market || raw.consent!==true) return null;
  return {name,email,message,market,token};
}

export async function onRequest({request,env}) {
  if (request.method !== "POST") return response(405,{error:"Method not allowed"},{Allow:"POST"});
  // Disabled by default, including automatic preview builds. Never silently fall back.
  if (env.LEAD_CAPTURE_ENABLED !== "true" || !env.LEADS_DB || !env.TURNSTILE_SECRET ||
      !env.LEAD_HOSTNAME) return response(503,{error:"Online enquiries are not available. Use the email draft instead."});
  const url=new URL(request.url);
  if (url.protocol!=="https:" || url.hostname!==env.LEAD_HOSTNAME ||
      request.headers.get("Origin")!==url.origin) return response(403,{error:"Invalid origin"});
  if (!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get("Content-Type")||""))
    return response(415,{error:"JSON required"});
  let raw;
  try { raw=await readBody(request); }
  catch(e) {return response(e instanceof RangeError?413:400,{error:"Invalid enquiry"});}
  const lead=validate(raw);
  if (!lead) return response(400,{error:"Check your details and consent."});
  let verification;
  try {
    const check=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
      method:"POST", body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:lead.token}),
      signal:AbortSignal.timeout(5000)
    });
    if (!check.ok) throw new Error("verification unavailable");
    verification=await check.json();
  } catch { return response(503,{error:"Verification unavailable; please retry."}); }
  if (verification.success!==true || verification.hostname!==env.LEAD_HOSTNAME ||
      verification.action!==ACTION) return response(403,{error:"Verification failed."});
  const id=crypto.randomUUID();
  // Replay guard stores only SHA-256 of the one-use token, not the token or origin IP.
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(lead.token));
  const tokenHash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  try {
    const result=await env.LEADS_DB.prepare(
      "INSERT OR IGNORE INTO enquiries (id, name, email, message, market, token_hash) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(id,lead.name,lead.email,lead.message,lead.market,tokenHash).run();
    if (!result.success) throw new Error("write failed");
    if (result.meta?.changes!==1) return response(409,{error:"This verification was already used. Refresh and retry."});
  } catch {return response(503,{error:"Enquiry could not be saved. Use the email draft or retry."});}
  return response(201,{status:"received",reference:id});
}
