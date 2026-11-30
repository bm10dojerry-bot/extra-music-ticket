"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),ts=require("typescript");
const file="lib/ai-sales.ts";
function transform(source){
 function replace(s,a,b){assert.equal(s.split(a).length,2,"Watchdog anchor: "+a);return s.replace(a,()=>b);}
 let out=replace(source,'source_message_id:number|null;order_code:string|null;lease_token:string;attempts:number;max_attempts:number};','source_message_id:number|null;order_code:string|null;lease_token:string;attempts:number;max_attempts:number;watchdog_messenger_only?:boolean};');
 out=replace(out,'  try{await deliverTickets(code);}catch{console.warn("[ai-sales] Email delivery pending; Messenger remains available");}',
 '  if(!(job.kind==="paid_ticket"&&job.watchdog_messenger_only===true)){try{await deliverTickets(code);}catch{console.warn("[ai-sales] Email delivery pending; Messenger remains available");}}');
 assert.equal(ts.createSourceFile(file,out,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS).parseDiagnostics.length,0);
 return out;
}
module.exports={transform};
if(require.main===module){fs.writeFileSync(file,transform(fs.readFileSync(file,"utf8")));console.log("[EXTRA AI Sale] Watchdog recovery keeps original queue; Messenger-only paid replay never retries email.");}
