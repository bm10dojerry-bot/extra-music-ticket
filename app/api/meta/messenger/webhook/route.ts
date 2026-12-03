import {managedMessengerPageIds,withMessengerPage} from "../../../../../lib/messenger-page-scope";
import {recordSignedBatch} from "../../../../../lib/messenger-show-signals";
import {simplePriceQuestion} from "../../../../../lib/messenger-recognize-inquiry";
import {after,NextRequest,NextResponse} from "next/server";
import {createHmac,timingSafeEqual} from "node:crypto";
import {staffDb} from "../../../../../lib/staff-auth";
import {getMessengerConfig} from "../../../../../lib/facebook-messenger";
import {runAiSalesQueue} from "../../../../../lib/ai-sales";
import {sendAiSalesOwnerNotifications} from "../../../../../lib/ai-sales-notifications";
import {incomingMessengerText} from "../../../../../lib/ai-sales-policy";
import {extractMarketingMessengerReferral,recordMarketingMessengerReferral,type MarketingMessengerReferral} from "../../../../../lib/marketing-referral";
import {extractCommentEvents} from "../../../../../lib/ai-comment-policy";
import {ingestCommentEvent,runCommentQueue} from "../../../../../lib/ai-comment-leads";
import {recordCommentMessengerInbound} from "../../../../../lib/ai-comment-context";

import {runAiSalesManualTimeout} from "../../../../../lib/ai-sales-manual-timeout";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;
const reply=(message:string,status:number)=>new NextResponse(message,{status,headers:{"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8"}});
const constantTimeEquals=(a:string,b:string)=>{
 const x=Buffer.from(a),y=Buffer.from(b);
 return x.length===y.length&&timingSafeEqual(x,y);
};
export async function GET(req:NextRequest){
 const config=getMessengerConfig();
 if(!config)return reply("Messenger Page integration not configured",503);
 const q=req.nextUrl.searchParams;
 const mode=q.get("hub.mode")||"",token=q.get("hub.verify_token")||"",challenge=q.get("hub.challenge")||"";
 if(mode==="subscribe"&&constantTimeEquals(token,config.verifyToken)&&challenge.length<512)return reply(challenge,200);
 return reply("Webhook verification denied",403);
}
type Event={sender?:{id?:string};recipient?:{id?:string};timestamp?:number;message?:{mid?:string;text?:string;is_echo?:boolean;attachments?:{type?:string}[]};};
type PageEntry={id?:string;messaging?:Event[];changes?:unknown[];time?:number};
type Body={object?:string;entry?:PageEntry[]};
type Ingest={outcome:string;chat_id?:string;ai_queued?:boolean};
export async function POST(req:NextRequest){
 const config=getMessengerConfig();
 if(!config)return reply("Messenger Page integration not configured",503);
 const size=Number(req.headers.get("content-length")||0);
 if(size>150000)return reply("Payload too large",413);
 const raw=await req.text();
 if(raw.length>150000)return reply("Payload too large",413);
 const provided=req.headers.get("x-hub-signature-256")||"";
 if(!/^sha256=[a-f0-9]{64}$/i.test(provided)){console.warn("[messenger-webhook] Rejected missing or malformed signed webhook");return reply("Invalid signature",403);}
 const expected="sha256="+createHmac("sha256",config.appSecret).update(raw).digest("hex");
 if(!constantTimeEquals(provided.toLowerCase(),expected)){console.warn("[messenger-webhook] Rejected signature mismatch; check App Secret belongs to connected Meta App");return reply("Invalid signature",403);}
 let data:Body;
 try{data=JSON.parse(raw) as Body}catch{return reply("Invalid JSON",400)}
 if(data.object!=="page"||!Array.isArray(data.entry)){
  console.info("[messenger-webhook] Verified non-page event ignored");
  return reply("Ignored",200);
 }
 const entries=data.entry.slice(0,30).filter(page=>page&&typeof page.id==="string"&&/^[0-9]{5,40}$/.test(page.id));
 if(!entries.length)return reply("Ignored",200);
 const ids=new Set(entries.map(page=>page.id));
 let managed:string[];
 try{managed=await managedMessengerPageIds(ids.size===1?entries[0].id:undefined);}
 catch{return reply("Page registry temporarily unavailable",503);}
 for(const id of managed){
  const batch=entries.filter(page=>page.id===id);
  if(!batch.length)continue;
  const result=await withMessengerPage(id,()=>processEntries(id,batch)).catch(()=>reply("Page processing temporarily unavailable",503));
  if(result.status!==200)return result;
 }
 return reply("EVENT_RECEIVED",200);
}
async function processEntries(pageId:string,entries:PageEntry[]){
 const schedule=(work:()=>Promise<void>)=>after(()=>withMessengerPage(pageId,work));
 let processed=0,ignored=0,unmatchedPages=0,duplicate=0,aiQueued=false,commentsQueued=false,commentIngestFailed=false;
 let singlePrice=false;
 let imageEvents=0,imageReceived=0,imageDuplicates=0,signalFailures=0;
 const commentInbounds:Event[]=[];
 const manualChats=new Map<string,number>();
 const marketingReferrals=new Map<string,MarketingMessengerReferral>();
 console.info("[messenger-webhook] Verified signed Page payload, entryCount",Math.min(entries.length,30));
 try{
  for(const page of entries.slice(0,30)){
   if(page.id!==pageId){unmatchedPages+=1;continue;}
   for(const event of extractCommentEvents(pageId,page)){
    try{const result=await ingestCommentEvent(event);if(["ingested","updated","duplicate"].includes(result.outcome))commentsQueued=true;}
    catch{commentIngestFailed=true;console.warn("[comment-ai] Signed comment intake deferred");}
   }
   if(!Array.isArray(page.messaging))continue;
   // Save signed attachments and ad context before the intake RPC exposes jobs to the cron worker.
   try{await recordSignedBatch(pageId,page.messaging.slice(0,35));}
   catch{signalFailures++;console.warn("[messenger-webhook] Optional signal storage unavailable; message intake continues");}
   for(const item of page.messaging.slice(0,35)){
    const referral=extractMarketingMessengerReferral(pageId,item);
    if(referral&&marketingReferrals.size<100)marketingReferrals.set(referral.sourceEventId,referral);
    const mid=item.message?.mid||"",psid=item.sender?.id||"";
    const image=(item.message?.attachments||[]).some(a=>a?.type==="image");
    if(image&&!item.message?.is_echo)imageEvents++;
    const body=incomingMessengerText(item.message||{});
    if(item.message?.is_echo||item.recipient?.id!==pageId||!mid||!psid||!body){ignored+=1;continue;}
    if(body.length>1200){ignored+=1;continue;}
    const result=await staffDb("rpc/extra_support_ingest_messenger",{
     method:"POST",body:JSON.stringify({p_page_id:pageId,p_psid:psid,p_mid:mid,p_text:body})
    }) as Ingest;
    if(result.outcome==="invalid"){ignored+=1;continue;}
    if(["received","duplicate"].includes(result.outcome))commentInbounds.push(item);
    if(result.outcome==="duplicate"){duplicate+=1;if(image)imageDuplicates++;continue;}
    if(result.outcome==="received"&&result.chat_id){
     processed+=1;if(image)imageReceived++;
     if(result.ai_queued){
      aiQueued=true;
      singlePrice=processed===1 && simplePriceQuestion(body);
     }
     else{
      try{await staffDb("rpc/extra_support_assign_chat",{method:"POST",body:JSON.stringify({p_chat_id:result.chat_id})})}
      catch{console.warn("[messenger-webhook] Chat queued; assignment retry on next inbox load")}
      if(!manualChats.has(result.chat_id))manualChats.set(result.chat_id,Date.now()+180050);
     }
    }
   }
  }
 }catch(err){
  console.error("[messenger-webhook] Ingest failed; ask Meta to retry",err instanceof Error?err.message:"unknown");
  return reply("Temporary processing failure",503);
 }
 // Ingest messages first so a first conversation in this signed batch already
 // exists. Referrals never become customer text or change the AI message flow.
 for(const referral of marketingReferrals.values()){
  try{await recordMarketingMessengerReferral(referral)}
  catch{console.warn("[marketing-referral] Optional attribution unavailable; customer message handling continues")}
 }
 for(const item of commentInbounds){
  try{await recordCommentMessengerInbound(pageId,item)}
  catch{console.warn("[comment-ai] Optional inbound attribution unavailable");}
 }
 // Deliberately no Page IDs, PSIDs, message bodies, tokens, or signatures in logs.
 console.info("[messenger-webhook] Completed",JSON.stringify({processed,ignored,unmatchedPages,duplicate,imageEvents,imageReceived,imageDuplicates,signalFailures}));
 // The existing ledger rechecks the latest human reply, ownership and delivery claim.
 // The minute cron recovers missed wake-ups if an invocation ends early.
 if(manualChats.size)schedule(async()=>{
  await Promise.allSettled([...manualChats].map(async([chatId,dueAt])=>{
   await new Promise<void>(resolve=>setTimeout(resolve,Math.max(0,dueAt-Date.now())));
   await runAiSalesManualTimeout(chatId);
  }));
 });
 if(aiQueued||commentsQueued)schedule(async()=>{
  const work:Promise<unknown>[]=[];
  if(aiQueued)work.push((async()=>{
   if(singlePrice && processed===1)await new Promise<void>(resolve=>setTimeout(resolve,1400));
   const first=await runAiSalesQueue({maxJobs:3});
   // An attachment in a separate webhook can arrive while the first job holds its chat lease.
   if(first.processed)await runAiSalesQueue({maxJobs:3});
   await sendAiSalesOwnerNotifications();
  })());
  if(commentsQueued)work.push(runCommentQueue({maxJobs:2}));
  const results=await Promise.allSettled(work);
  if(results.some(result=>result.status==="rejected"))console.warn("[ai-sales] Webhook follow-up deferred to scheduled retry");
 });
 // Successfully ingested messages remain idempotent when Meta retries the batch.
 if(commentIngestFailed)return reply("Temporary comment processing failure",503);
 return reply("EVENT_RECEIVED",200);
}
