import { randomBytes } from "node:crypto";
import { db } from "@/lib/db/prisma";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/**
 * The chat UI loaded inside the iframe that widget.js injects on a business's website.
 * frame-ancestors is limited to the workspace's allowed origins (any origin if none are configured).
 * All message text is rendered with textContent — never as HTML.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const settings = /^[\w-]{10,64}$/.test(key) ? await db.supportSettings.findUnique({ where: { widgetKey: key }, include: { workspace: { select: { name: true } } } }) : null;
  if (!settings?.widgetEnabled) return new Response("Chat is not available.", { status: 404, headers: { "Content-Type": "text/plain" } });
  const nonce = randomBytes(16).toString("base64");
  const ancestors = settings.allowedOrigins.length ? settings.allowedOrigins.join(" ") : "*";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chat with ${esc(settings.workspace.name)}</title>
<style nonce="${nonce}">
*{box-sizing:border-box}html,body{margin:0;height:100%;font:14px/1.45 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#171F2B;background:#fff}
.w{display:flex;flex-direction:column;height:100%}.h{padding:14px 16px;background:#171F2B;color:#fff}.h b{display:block;font-size:15px}.h small{opacity:.7}
.m{flex:1;overflow-y:auto;padding:14px;background:#F7F8FA;display:flex;flex-direction:column;gap:8px}
.b{max-width:85%;padding:8px 11px;border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere}.b i{display:block;font-style:normal;font-size:11px;opacity:.65;margin-bottom:2px}
.c{align-self:flex-end;background:#4568E8;color:#fff}.a{align-self:flex-start;background:#fff;border:1px solid #E3E6EC}.s{align-self:center;color:#6b7381;font-size:12px;text-align:center}
form{display:flex;gap:8px;padding:10px;border-top:1px solid #E3E6EC}textarea,input{flex:1;padding:9px 10px;border:1px solid #CDD2DB;border-radius:6px;font:inherit;resize:none}
button{padding:0 14px;border:0;border-radius:6px;background:#4568E8;color:#fff;font:inherit;font-weight:600;cursor:pointer}button:disabled{opacity:.5}
.start{padding:16px;display:grid;gap:8px;overflow-y:auto}.start p{margin:0 0 4px;color:#566175}.start button{height:38px}.err{color:#b42318;font-size:12px;padding:0 10px}
</style></head><body><div class="w"><div class="h"><b>${esc(settings.workspace.name)}</b><small>We typically reply within a few minutes</small></div>
<div id="start" class="start"><p>${esc(settings.greeting)}</p><input id="n" placeholder="Your name" maxlength="120" autocomplete="name"><input id="e" type="email" placeholder="Email (optional)" maxlength="254" autocomplete="email"><input id="p" type="tel" placeholder="Phone (optional)" maxlength="30" autocomplete="tel"><textarea id="first" rows="3" placeholder="How can we help?" maxlength="4000"></textarea><button id="go">Start chat</button><div id="err1" class="err"></div></div>
<div id="chat" class="m" hidden aria-live="polite"></div><form id="f" hidden><textarea id="t" rows="1" placeholder="Type a message…" maxlength="4000" aria-label="Message"></textarea><button>Send</button></form><div id="err" class="err"></div></div>
<script nonce="${nonce}">
(function(){var K=${JSON.stringify(key)},API="/api/widget/"+encodeURIComponent(K),S="bos_chat_"+K,tok=null,last=null,seen={},timer=null;
try{tok=localStorage.getItem(S)}catch(e){}
var $=function(i){return document.getElementById(i)};
function label(s){return s==="CUSTOMER"?"You":s==="AI"?"Assistant (AI)":s==="AGENT"?"Team":""}
function add(m){if(seen[m.id])return;seen[m.id]=1;var d=document.createElement("div");d.className="b "+(m.sender==="CUSTOMER"?"c":m.sender==="SYSTEM"?"s":"a");
if(m.sender!=="SYSTEM"&&m.sender!=="CUSTOMER"){var i=document.createElement("i");i.textContent=label(m.sender);d.appendChild(i)}d.appendChild(document.createTextNode(m.body));$("chat").appendChild(d);$("chat").scrollTop=1e9;last=m.createdAt}
function show(){$("start").hidden=true;$("chat").hidden=false;$("f").hidden=false;$("t").focus()}
function poll(){if(!tok)return;fetch(API+"/messages"+(last?"?after="+encodeURIComponent(last):""),{headers:{"x-visitor-token":tok}}).then(function(r){if(r.status===401){try{localStorage.removeItem(S)}catch(e){}tok=null;location.reload();return null}return r.json()}).then(function(j){if(j&&j.ok){j.data.messages.forEach(add)}}).catch(function(){})}
function loop(){clearInterval(timer);timer=setInterval(poll,4000)}
if(tok){show();poll();loop()}
$("go").onclick=function(){var msg=$("first").value.trim();if(!msg){$("err1").textContent="Please type a message.";return}$("go").disabled=true;
fetch(API+"/conversations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:$("n").value,email:$("e").value,phone:$("p").value,message:msg})}).then(function(r){return r.json()}).then(function(j){$("go").disabled=false;if(!j.ok){$("err1").textContent=j.error||"Could not start the chat.";return}tok=j.data.token;try{localStorage.setItem(S,tok)}catch(e){}show();poll();loop()}).catch(function(){$("go").disabled=false;$("err1").textContent="Network error. Please try again."})};
$("f").onsubmit=function(ev){ev.preventDefault();var b=$("t").value.trim();if(!b||!tok)return;$("t").value="";
fetch(API+"/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:tok,body:b})}).then(function(r){return r.json()}).then(function(j){if(!j.ok){$("err").textContent=j.error||"Message not sent.";return}$("err").textContent="";poll()}).catch(function(){$("err").textContent="Network error. Message not sent."})};
$("t").addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("f").requestSubmit()}});
})();
</script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors ${ancestors}`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
    },
  });
}
