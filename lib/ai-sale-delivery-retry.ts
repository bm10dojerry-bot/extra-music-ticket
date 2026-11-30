import "server-only";
import {staffDb} from "./staff-auth";
import {deliverTickets,paidOrder} from "./extra-ticketing";

export async function retrySaleDeliveries(){
 await staffDb("rpc/extra_sale_resume_unanswered",{method:"POST",body:"{}"});
 const now=new Date().toISOString();
 const orders=await staffDb("extra_payment_orders?status=eq.paid&email_status=neq.sent&email_retry_at=lte."+now+"&select=code&order=email_retry_at&limit=5") as {code:string}[];
 for(const order of orders)await deliverTickets(order.code).catch(()=>console.warn("[ticket-email] Retry deferred"));
 const notices=await staffDb("extra_sale_transfer_notices?sent_at=is.null&retry_at=lte."+now+"&select=tx,order_code,attempts&order=retry_at&limit=5") as {tx:number;order_code:string;attempts:number}[];
 for(const notice of notices){
  const path="extra_sale_transfer_notices?tx=eq."+notice.tx;
  const claim=await staffDb(path+"&sent_at=is.null&attempts=eq."+notice.attempts,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({attempts:notice.attempts+1,retry_at:new Date(Date.now()+Math.min(60,2**Math.min(notice.attempts,6))*60000).toISOString()})}) as unknown[];
  if(!claim.length)continue;
  const order=await paidOrder(notice.order_code);
  if(!order)continue;
  if(order.status!=="paid"){
   if(!process.env.TICKET_FROM_EMAIL||!process.env.RESEND_API_KEY)continue;
   const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+process.env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"extra-review-"+notice.tx},body:JSON.stringify({from:process.env.TICKET_FROM_EMAIL,to:[order.buyer_email],subject:"EXTRA đã ghi nhận chuyển khoản · "+order.code,text:"EXTRA đã ghi nhận chuyển khoản cho đơn "+order.code+". CSKH đang kiểm tra lại ghế trước khi xuất vé. Mình vui lòng giữ lại biên nhận và không chuyển thêm tiền."}),signal:AbortSignal.timeout(10000)});
   if(!res.ok)continue;
  }
  await staffDb(path,{method:"PATCH",body:JSON.stringify({sent_at:new Date().toISOString(),retry_at:null})});
 }
}
