"use strict";
const fs=require("node:fs");
const assert=require("node:assert/strict");
function edit(path,changes){
 let source=fs.readFileSync(path,"utf8");
 for(const [before,after] of changes){
  assert.equal(source.split(before).length,2,"Unique fulfillment anchor: "+before.slice(0,80));
  source=source.replace(before,()=>after);
 }
 fs.writeFileSync(path,source);
}
edit("lib/ai-sales-checkout.ts",[
  ["import {staffDb}", "import {conflictOptions} from \"./ai-sale-conflict-options\";\nimport {staffDb}"],
  ["  seats:string[];amount:number;expiresAt:", "  adultCount?:number;childCount?:number;performance?:string;\n  seats:string[];amount:number;expiresAt:"],
  ["  amount_vnd:number;expires_at:", "  commission_lines?:{seat:string;fareType?:string}[]|null;amount_vnd:number;expires_at:"],
  ["email_status,sale_staff_id&limit", "email_status,sale_staff_id,commission_lines&limit"],
  ["    const config=bankConfig();", "    const show=(await listAiSalesShows()).find(item=>item.id===order.show_id);\n    if(show)result.performance=show.artist+\" · \"+dateLabel(show.date)+\" · \"+show.time;\n    const children=new Set((order.commission_lines||[]).filter(line=>line.fareType===\"child\").map(line=>line.seat));\n    result.childCount=order.seats.filter(seat=>children.has(seat)).length;\n    result.adultCount=order.seats.length-result.childCount;\n    const config=bankConfig();"],
  ["  return \"Em đã giữ ghế \"", "  const party=order.childCount===undefined?\"\":order.adultCount+\" vé người lớn, \"+order.childCount+\" vé trẻ em.\\n\";\n  return (order.performance?order.performance+\"\\n\":\"\")+party+\"Em đã giữ ghế \""],
  ["}})}) as AiQuoteRow;", "}})}).catch(async error=>{\n    if(error instanceof Error && /AI_SEAT_CONFLICT/.test(error.message))throw new AiCheckoutError(\"AI_SEAT_CONFLICT\",await conflictOptions(input.showId,[...input.seats,...giftSeats]));\n    throw error;\n  }) as AiQuoteRow;"]
]);
edit("lib/ai-sales.ts",[
  ["import \"server-only\";", "import \"server-only\";\nimport {conflictOptions} from \"./ai-sale-conflict-options\";"],
  ["if(error instanceof JobStopped)throw error;return {error:error instanceof AiCheckoutError?", "if(error instanceof JobStopped)throw error;if(error instanceof AiCheckoutError&&error.code===\"AI_SEAT_CONFLICT\"){action={purpose:\"reply\",body:error.message};return {unavailable:true};}return {error:error instanceof AiCheckoutError?"],
  ["\"Dạ, cặp ghế vừa chọn hiện không còn trống. Em chưa giữ ghế hoặc tạo đơn thanh toán. Mình muốn em kiểm tra cặp ghế khác cùng hạng nhé?\"", "await conflictOptions(latestQuote.showId,[...latestQuote.seats,...latestQuote.giftSeats])"]
]);
edit("lib/ai-sales-manual-timeout.ts",[
  [" const last=history.find", " if(stateRows[0]?.status===\"needs_attention\")return null;\n const last=history.find"]
]);

edit("lib/ai-sales.ts",[
 ['  await sendAiSalesMessage(job,chat,{purpose:"reply",body:paymentVerificationReply(order),orderCode:order?.code});',
  '  try{await sendAiSalesMessage(job,chat,{purpose:"reply",body:paymentVerificationReply(order),orderCode:order?.code});}finally{await handoffToSale(job,"Khách báo đã chuyển tiền; cần đối soát.",order?paymentClaimReason(order.code):"Cần đối soát giao dịch chuyển tiền chưa rõ mã đơn.",order?.code||null);}']
]);
edit("lib/ai-sales-checkout.ts",[
 ['p_quote_id:quoteId})}) as {outcome:string;order_code:string};',
  `p_quote_id:quoteId})}).catch(async error=>{
    if(error instanceof Error && /AI_SEAT_CONFLICT|Seats already reserved|Seats blocked by admin/i.test(error.message)){
      const quote=await getAiLatestQuote(context.chatId);
      if(quote?.id===quoteId)throw new AiCheckoutError("AI_SEAT_CONFLICT",await conflictOptions(quote.showId,[...quote.seats,...quote.giftSeats]));
    }
    throw error;
  }) as {outcome:string;order_code:string};`]
]);
edit("lib/ai-sales.ts",[
 ['      confirmationProblem=true;confirmationFailure=error instanceof Error?error.message:"";',
  '      if(error instanceof AiCheckoutError && error.code==="AI_SEAT_CONFLICT"){await sendInbound({purpose:"reply",body:error.message});return;}\n      confirmationProblem=true;confirmationFailure=error instanceof Error?error.message:"";']
]);
