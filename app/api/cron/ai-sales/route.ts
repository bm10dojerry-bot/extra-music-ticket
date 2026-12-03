import {recoverIdleReminders} from "../../../../lib/messenger-short-followup";
import {currentMessengerPage,managedMessengerPageIds,withMessengerPage} from "../../../../lib/messenger-page-scope";
import {runWebChatFaq} from "../../../../lib/web-chat-faq";
import {deliverVenueChanges} from "../../../../lib/venue-change-notices";
import {retrySaleDeliveries} from "../../../../lib/ai-sale-delivery-retry";
import {recoverRecentSeatMapImages} from "../../../../lib/messenger-seat-image-recovery";
import {purgeShowSignals} from "../../../../lib/messenger-show-signals";
import {NextRequest,NextResponse} from "next/server";
import {timingSafeEqual} from "node:crypto";
import {runAiSalesQueue} from "../../../../lib/ai-sales";
import {sendAiSalesOwnerNotifications} from "../../../../lib/ai-sales-notifications";
import {runDayBefore} from "../../../../lib/messenger-day-before";
import {runAttention30} from "../../../../lib/ai-sales-attention30";
import {runAiSalesFollowup} from "../../../../lib/ai-sales-followup";
import {runAiSalesManualTimeout} from "../../../../lib/ai-sales-manual-timeout";
import {runCommentQueue} from "../../../../lib/ai-comment-leads";
import {runAiSalesWatchdog} from "../../../../lib/ai-sales-watchdog";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=300;

async function runPage(page:string){
 return withMessengerPage(page,async()=>{
  const [worker,recovery,manualTimeout,watchdog]=await Promise.all([
   runAiSalesQueue({maxJobs:4}),recoverRecentSeatMapImages(),runAiSalesManualTimeout(),runAiSalesWatchdog(),
   recoverIdleReminders().catch(()=>console.warn("[ai-sales] Reminder recovery deferred",page))
  ]);
  if(recovery.recovered)await runAiSalesQueue({maxJobs:4});
  return {page,...worker,recovery,manualTimeout,watchdog};
 });
}
export async function GET(req:NextRequest){
 const secret=process.env.CRON_SECRET||"",given=req.headers.get("authorization")||"";
 const expected="Bearer "+secret;
 if(secret.length<24||given.length!==expected.length||!timingSafeEqual(Buffer.from(given),Buffer.from(expected)))return NextResponse.json({error:"Unauthorized"},{status:401});
 try{
  await deliverVenueChanges().catch(()=>console.warn("[venue-change] Queue deferred"));
  await retrySaleDeliveries().catch(()=>console.warn("[ticket-email] Delivery queue deferred"));
  if(new Date().getUTCMinutes()===0)await purgeShowSignals().catch(()=>console.warn("[ai-sales] Deferred expired media cleanup"));
  const [webFaq,pages]=await Promise.all([
   runWebChatFaq().catch(()=>{console.warn("[web-faq] Scheduled run deferred");return {unavailable:true};}),
   managedMessengerPageIds()
  ]);
  const primary=currentMessengerPage();
  const results=[];
  for(let index=0;index<pages.length;index+=4){
   const batch=await Promise.allSettled(pages.slice(index,index+4).map(runPage));
   results.push(...batch.map((item,offset)=>item.status==="fulfilled"?item.value:
    {page:pages[index+offset],enabled:false,ready:false,processed:0,error:"deferred" as const}));
  }
  const worker=results.find(item=>item.page===primary)??{enabled:false,ready:false,processed:0};
  const comments=pages.includes(primary)?await runCommentQueue({maxJobs:1,scan:true}):{processed:0};
  const dayBefore=worker.enabled&&worker.ready?await runDayBefore():{sent:0};
  const notifications=await sendAiSalesOwnerNotifications();
  const followup=worker.enabled&&worker.ready?await runAiSalesFollowup():{enabled:false,sent:0};
  const attention30=worker.enabled&&worker.ready?await runAttention30():{enabled:false,eligible:0,sent:0,skipped:0,uncertain:0};
  const deferred=results.filter(item=>"error" in item).length;
  if(deferred)console.warn("[ai-sales] Page queues deferred",{deferred,total:pages.length});
  return NextResponse.json({...worker,comments,dayBefore,notifications,followup,attention30,webFaq,pages:results},{headers:{"Cache-Control":"no-store"}});
 }catch{await sendAiSalesOwnerNotifications().catch(()=>{});console.warn("[ai-sales] Scheduled run unavailable");return NextResponse.json({error:"AI sales processing temporarily unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});}
}
