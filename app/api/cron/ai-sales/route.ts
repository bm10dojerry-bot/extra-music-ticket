import {recoverIdleReminders} from "../../../../lib/messenger-short-followup";
import {bellPageId,bellPageToken,bellPageIdentityMatches,withMessengerPage} from "../../../../lib/messenger-page-scope";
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
export async function GET(req:NextRequest){
 const secret=process.env.CRON_SECRET||"",given=req.headers.get("authorization")||"";
 const expected="Bearer "+secret;
 if(secret.length<24||given.length!==expected.length||!timingSafeEqual(Buffer.from(given),Buffer.from(expected)))return NextResponse.json({error:"Unauthorized"},{status:401});
 try{
  await deliverVenueChanges().catch(()=>console.warn("[venue-change] Queue deferred"));
  await retrySaleDeliveries().catch(()=>console.warn("[ticket-email] Delivery queue deferred"));
  await recoverIdleReminders().catch(()=>console.warn("[idle30] Primary Page recovery deferred"));
  const watchdog=await runAiSalesWatchdog();
  if(new Date().getUTCMinutes()===0)await purgeShowSignals().catch(()=>console.warn("[ai-sales] Deferred expired media cleanup"));
  const [worker,comments,manualTimeout,recovery]=await Promise.all([runAiSalesQueue({maxJobs:4}),runCommentQueue({maxJobs:1,scan:true}),runAiSalesManualTimeout(),recoverRecentSeatMapImages()]);
  if(recovery.recovered)await runAiSalesQueue({maxJobs:4});
  if(bellPageToken() && await bellPageIdentityMatches(process.env.META_MESSENGER_GRAPH_VERSION||"v24.0")){
   await withMessengerPage(bellPageId,async()=>{
    await recoverIdleReminders().catch(()=>console.warn("[idle30] Bell recovery deferred"));
    await runAiSalesQueue({maxJobs:4});
   });
  }
  const dayBefore=worker.enabled&&worker.ready?await runDayBefore():{sent:0};
  const notifications=await sendAiSalesOwnerNotifications();
  const followup=worker.enabled&&worker.ready?await runAiSalesFollowup():{enabled:false,sent:0};
  const attention30=worker.enabled&&worker.ready?await runAttention30():{enabled:false,eligible:0,sent:0,skipped:0,uncertain:0};
  return NextResponse.json({...worker,comments,dayBefore,notifications,followup,manualTimeout,recovery,attention30,watchdog},{headers:{"Cache-Control":"no-store"}});
 }catch{await sendAiSalesOwnerNotifications().catch(()=>{});console.warn("[ai-sales] Scheduled run unavailable");return NextResponse.json({error:"AI sales processing temporarily unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});}
}
