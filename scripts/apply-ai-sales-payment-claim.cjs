"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),ts=require("typescript");
const imports='import {customerReportsPayment,explicitPaymentResend,paymentClaimCode,paymentClaimReason,hasUnverifiedPaymentClaim,isPaymentVerificationMessage,paymentVerificationReply,paymentStatusReply} from "./ai-sales-payment-claim";';
function replace(source,before,after){assert.equal(source.split(before).length,2,"Payment guard anchor: "+before.slice(0,110));return source.replace(before,()=>after);}
function transformWorker(source){
 let w=replace(source,'import "server-only";','import "server-only";\n'+imports);
 w=replace(w,'async function handleInbound(job:AiJob,chat:AiChat){',`async function recordedPaymentClaim(chatId:string,code:string,messages:Message[],state:AiState|undefined){
  if(hasUnverifiedPaymentClaim(messages,code,state))return true;
  // This persisted template records the detected claim, not delivery success or payment authority.
  const rows=await staffDb("extra_messenger_ai_outbox?chat_id=eq."+chatId+"&order_code=eq."+code+"&purpose=eq.reply&body=like."+encodeURIComponent("*chưa chuyển thêm hoặc đặt lại đơn*")+"&select=body&limit=1") as {body:string}[];
  return rows.some(row=>isPaymentVerificationMessage(row.body,code));
}
async function respondToPaymentClaim(job:AiJob,chat:AiChat,code:string|null){
  await guard(job);
  const order=code?await getAiOrderStatus(chat.id,code):null;
  await guard(job);
  if(order?.status==="paid"){await handlePaid(job,chat,order.code);return;}
  if(order)await setState(job,"needs_attention","Khách báo đã chuyển tiền; cần đối soát.",paymentClaimReason(order.code),order.code);
  await sendAiSalesMessage(job,chat,{purpose:"reply",body:paymentVerificationReply(order),orderCode:order?.code});
}
async function handleInbound(job:AiJob,chat:AiChat){`);
 const current='  const currentOrder=state?.current_order_code?await getAiOrderStatus(chat.id,state.current_order_code):null;';
 w=replace(w,current,"");
 w=replace(w,'  const recognition=await recognizeInquiry(',current+`
  const reportedPayment=customerReportsPayment(latest.body);
  const unresolvedPayment=Boolean(currentOrder&&currentOrder.status!=="paid"&&await recordedPaymentClaim(chat.id,currentOrder.code,messages,state));
  if(reportedPayment||unresolvedPayment){
    await respondToPaymentClaim(job,chat,reportedPayment?paymentClaimCode(latest.body,state?.current_order_code||null):currentOrder!.code);return;
  }
  // A short acknowledgement of an existing order is not another checkout consent.
  if(currentOrder?.status==="pending"&&isAiPurchaseConfirmation(latest.body)){
    await guard(job);
    const checked=await getAiOrderStatus(chat.id,currentOrder.code);
    if(checked?.status==="paid"){await handlePaid(job,chat,checked.code);return;}
    await sendAiSalesMessage(job,chat,{purpose:"reply",body:paymentStatusReply(checked),orderCode:checked?.code});return;
  }
  const recognition=await recognizeInquiry(`);
 w=replace(w,'    const decision=decideImageReceipt(reading,order);',`    const decision=decideImageReceipt(reading,order);
    if(order&&(decision==="pending"||decision==="review"||decision==="mismatch")){
      await respondToPaymentClaim(job,chat,order.code);return;
    }`);
 // Replace the narrower legacy text-claim branch; the new branch runs before any model/booking call.
 const start=w.indexOf('  const reportsTransfer=');
 const end=w.indexOf('  // A checkout rejection is not a request for human support.',start);
 assert(start>=0&&end>start,"Legacy payment report block");w=w.slice(0,start)+w.slice(end);
 w=replace(w,'Nếu có đơn chờ thanh toán, máy chủ gửi lại hướng dẫn chính xác; nếu đã trả tiền, gửi vé được kiểm chứng.','Đơn chờ thanh toán chỉ trả trạng thái; chỉ gửi lại QR khi khách yêu cầu rõ và không có báo cáo đã chuyển tiền chưa đối soát. Nếu đã trả tiền, gửi vé được kiểm chứng.');
 w=replace(w,'}else if(order.status==="pending")action={purpose:"payment",body:renderAiPaymentMessage(order,extraPaymentAddress(history)),orderCode:code};',`}else if(order.status==="pending"){
          const claimed=customerReportsPayment(latest.body)||await recordedPaymentClaim(chat.id,code,messages,state);
          action=explicitPaymentResend(latest.body)&&!claimed
            ?{purpose:"payment",body:renderAiPaymentMessage(order,extraPaymentAddress(history)),orderCode:code}
            :{purpose:"reply",body:claimed?paymentVerificationReply(order):paymentStatusReply(order),orderCode:code};
        }else action={purpose:"reply",body:paymentStatusReply(order),orderCode:code};`);
 w=replace(w,'    try{acknowledgement=seatMapUrl?',`    try{
      await guard(job);
      if(action.purpose==="payment"){
        const current=action.orderCode?await getAiOrderStatus(chat.id,action.orderCode):null;
        if(!current||current.code!==action.orderCode||!extraVerifiedQr(current,action.body))throw new JobStopped("Order no longer awaiting payment");
        await guard(job);
      }
      acknowledgement=seatMapUrl?`);
 w=replace(w,'    catch(error){\n      const knownRejected=error instanceof MessengerSendError&&!error.ambiguous;',`    catch(error){
      if(error instanceof JobStopped){
        await aiRpc("finish_send",{p_outbox_id:begin.outbox_id,p_send_token:begin.send_token,p_result:"failed",p_external_message_id:null,p_error:"Đã dừng trước khi gửi; hội thoại hoặc đơn đã thay đổi."}).catch(()=>{});
        throw error;
      }
      const knownRejected=error instanceof MessengerSendError&&!error.ambiguous;`);
 w=replace(w,'   acknowledgement=await sendMessengerPageImage(chat.messenger_psid,qr);','   await guard(job);\n   acknowledgement=await sendMessengerPageImage(chat.messenger_psid,qr);');
 w=replace(w,'  }catch(error){\n   const knownRejected=error instanceof MessengerSendError&&!error.ambiguous;',`  }catch(error){
   if(error instanceof JobStopped){await finish("failed",null,"Hội thoại đã dừng trước khi gửi ảnh QR.").catch(()=>{});throw error;}
   const knownRejected=error instanceof MessengerSendError&&!error.ambiguous;`);
 w=replace(w,' }catch{console.warn("[ai-sales] QR attachment unavailable; payment text fallback retained");}',` }catch(error){if(error instanceof JobStopped)throw error;console.warn("[ai-sales] QR attachment unavailable; payment text fallback retained");}`);
 return w;
}
function transformTimeout(source){
 let w=replace(source,'import "server-only";','import "server-only";\n'+imports);
 w=replace(w,'db<{status:string;current_order_code:string|null}[]>("extra_messenger_ai_state?chat_id=eq."+id+"&select=status,current_order_code&limit=1")','db<{status:string;reason:string|null;current_order_code:string|null}[]>("extra_messenger_ai_state?chat_id=eq."+id+"&select=status,reason,current_order_code&limit=1")');
 w=replace(w,' if(sensitiveQuestion(question)){',` const reportedPayment=customerReportsPayment(question);
 const paymentState=stateRows[0],paymentCode=paymentState?.current_order_code||null;
 if(reportedPayment||(paymentCode&&hasUnverifiedPaymentClaim(history,paymentCode,paymentState))){
  const code=reportedPayment?paymentClaimCode(question,paymentCode):paymentCode;
  const checked=code?await getAiOrderStatus(item.chat_id,code).catch(()=>null):null;
  return {replyToMid,body:checked?.status==="paid"?paymentStatusReply(checked):paymentVerificationReply(checked)};
 }
 if(sensitiveQuestion(question)){`);
 return w;
}
module.exports={transformWorker,transformTimeout};
if(require.main===module){
 for(const [file,transform] of [["lib/ai-sales.ts",transformWorker],["lib/ai-sales-manual-timeout.ts",transformTimeout]]){
  const output=transform(fs.readFileSync(file,"utf8"));
  assert.equal(ts.createSourceFile(file,output,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS).parseDiagnostics.length,0,file+" syntax");
  fs.writeFileSync(file,output);
 }
 console.log("[EXTRA AI Sale] Reported transfers wait for verification; status checks no longer request repeat payment.");
}
