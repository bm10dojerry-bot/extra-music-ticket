import "server-only";
import {staffDb} from "./staff-auth";
import {getAiSalesSettings,aiSalesConfigurationReady} from "./ai-sales";
import type {AiSalesWatchdogReport,AiSalesWatchdogIssue} from "./ai-sales-admin-types";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE=/^EX[0-9A-F]{16}$/;
const rpc=async(name:string,body:Record<string,unknown>)=>staffDb("rpc/extra_messenger_ai_watchdog_"+name,{method:"POST",body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
function validIssue(row:unknown):row is AiSalesWatchdogIssue{
 if(!row||typeof row!=="object")return false;
 const x=row as Record<string,unknown>;
 return typeof x.issue_key==="string"&&/^watchdog:(wait|qr|paid):/.test(x.issue_key)&&typeof x.chat_id==="string"&&UUID.test(x.chat_id)&&
  typeof x.customer_name==="string"&&(x.order_code===null||typeof x.order_code==="string"&&CODE.test(x.order_code))&&
  ["wait","qr","paid"].includes(String(x.kind))&&typeof x.since_at==="string"&&Number.isFinite(Date.parse(x.since_at))&&typeof x.paused==="boolean"&&typeof x.reason==="string";
}
export async function listAiSalesWatchdog(pageId:string):Promise<AiSalesWatchdogReport>{
 try{
  if(!/^[0-9]{5,80}$/.test(pageId))throw Error("Invalid page");
  const rows=await rpc("candidates",{p_page_id:pageId,p_chat_id:null,p_limit:51,p_new_only:false});
  if(!Array.isArray(rows)||!rows.every(validIssue))throw Error("Invalid watchdog report");
  // Never expose raw customer messages, private ticket URLs, recipient IDs, or SQL metadata.
  return {status:"ok",limited:rows.length>50,issues:rows.slice(0,50).map(({issue_key,chat_id,customer_name,order_code,kind,since_at,paused,reason})=>({issue_key,chat_id,customer_name,order_code,kind,since_at,paused,reason}))};
 }catch{console.warn("[ai-sales-watchdog] Admin read unavailable");return {status:"unavailable",issues:[],limited:false};}
}
export async function runAiSalesWatchdog(){
 if(process.env.VERCEL_ENV!=="production"||process.env.EXTRA_AI_WATCHDOG==="0")return {status:"disabled" as const};
 try{
  const settings=await getAiSalesSettings();
  if(!settings||!/^[0-9]{5,80}$/.test(settings.page_id))return {status:"unavailable" as const};
  const allow=Boolean(settings.enabled&&settings.provider_checked_at&&!settings.provider_error&&aiSalesConfigurationReady());
  const r=await rpc("run",{p_page_id:settings.page_id,p_allow_recovery:allow,p_limit:10}) as Record<string,unknown>;
  if(!r||!["alerts","recovered","skipped","errors"].every(k=>typeof r[k]==="number"&&Number.isSafeInteger(r[k])&&Number(r[k])>=0))throw Error("Invalid watchdog result");
  const metrics={alerts:r.alerts,recovered:r.recovered,skipped:r.skipped,errors:r.errors};
  console.info("[ai-sales-watchdog]",JSON.stringify(metrics));
  return {status:Number(r.errors)>0?"partial" as const:"ok" as const,...metrics};
 }catch{console.warn("[ai-sales-watchdog] Scheduled scan unavailable");return {status:"unavailable" as const};}
}
