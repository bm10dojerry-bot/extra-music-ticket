"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");

function insert(source, anchor, addition) {
  assert.equal(source.split(anchor).length, 2, "Expected one gift integration anchor: " + anchor);
  return source.replace(anchor, () => addition + "\n" + anchor);
}

const imports = [
  'import {giftLandingPage,planMinhVuongGift} from "./minh-vuong-gift-reply";',
  'import {getGiftFreeSeats} from "./minh-vuong-gift-inventory";',
  'import {MINH_VUONG_GIFT_OFFER,MINH_VUONG_GIFT_SHOW_ID,MINH_VUONG_GIFT_PRICE} from "./minh-vuong-gift-policy";'
].join("\n");

function worker(source) {
  let out = insert(source, 'import "server-only";', imports.replace('giftLandingPage,','') + '\nimport {explicitStop} from "./ai-sales-timeout-policy";\nimport {buildMinhVuongGiftQuote} from "./ai-sales-gift-checkout";');
  // This precedes ordinary exact-seat advice, checkout on contact details, and old quotes.
  // The parent queue already verified staff ownership, inbound freshness and payment claims.
  out = insert(out, "  const reading24=recognition.reading;", `  if(chat.messenger_page_id==="1223940670813189" && !isNewImage && !recognition.reply &&
      !customerDeclined(latest.body) && !explicitStop(latest.body)){
    const giftQuote=latestQuote?.offer===MINH_VUONG_GIFT_OFFER?latestQuote:null;
    const confirmation=giftQuote?.sentAt && isAiPurchaseConfirmation(latest.body);
    const checkGiftOrder=Boolean(state?.current_order_code && (!currentOrder||currentOrder.status!=="expired"));
    if(confirmation && !checkGiftOrder){
      // Match the exact quote that the customer saw and prevent an intervening question
      // or a different staff response from turning an ambiguous "OK" into consent.
      const lastAgent=messages.slice(0,-1).findLast(m=>m.sender==="staff");
      const immediatelyAfterQuote=lastAgent?.staff_name==="EXTRA AI" &&
        lastAgent.body.includes("Báo giá ưu đãi Giai Điệu 99.000đ") &&
        !messages.some(m=>m.sender==="customer" && m.id>giftQuote.sourceMessageId && m.id<latest.id);
      if(immediatelyAfterQuote && Date.parse(giftQuote.expiresAt)>Date.now()){
        await guard(job);
        let reserved:AiSalesOrder;
        try{
          reserved=await reserveAiQuote(context,giftQuote.id);
        }catch(error){
          if(error instanceof JobStopped)throw error;
          if(!(error instanceof AiCheckoutError && error.code==="AI_SEAT_CONFLICT"))throw error;
          await guard(job);
          await sendInbound({purpose:"reply",body:"Ghế mình chọn vừa thay đổi. Mình muốn em kiểm tra lại mấy ghế theo ưu đãi Giai Điệu 99.000đ ạ?"});
          return;
        }
        if(reserved.showId!==MINH_VUONG_GIFT_SHOW_ID || reserved.amount!==giftQuote.seats.length*MINH_VUONG_GIFT_PRICE ||
            reserved.seats.length!==giftQuote.seats.length || !giftQuote.seats.every(seat=>reserved.seats.includes(seat))){
          await handoffToSale(job,"Cần đối soát đơn vé Giai Điệu.","Đơn trả về chưa khớp ghế hoặc giá đã xác nhận.",reserved.code);
          return;
        }
        if(reserved.status==="paid"){await handlePaid(job,chat,reserved.code);return;}
        if(reserved.status==="pending"){
          await guard(job);
          await sendInbound({purpose:"payment",body:renderAiPaymentMessage(reserved,extraPaymentAddress(history)),orderCode:reserved.code});
          await setState(job,"awaiting_payment","Đã giữ ghế Giai Điệu, đang chờ thanh toán.",null,reserved.code);
          return;
        }
        await guard(job);
        await sendInbound({purpose:"reply",body:paymentStatusReply(reserved),orderCode:reserved.code});
        return;
      }
      // Never send a fresh payment request against an expired/interrupted consent.
      await guard(job);
      await sendInbound({purpose:"reply",body:"Mình nhắn lại mã ghế muốn đặt theo ưu đãi Giai Điệu 99.000đ, em sẽ kiểm tra và gửi lại báo giá để mình xác nhận nhé."});
      return;
    }
    const gift=await planMinhVuongGift(latest.body,messages,commentContext?.showId||latestQuote?.showId||currentOrder?.showId,{getFreeSeats:getGiftFreeSeats});
    if(gift){
      await guard(job);
      if("body" in gift){
        await sendInbound({purpose:"reply",body:gift.body});
      }else if(checkGiftOrder){
        await sendInbound({purpose:"reply",body:"Mình đang có đơn vé cần đối chiếu trước khi đặt thêm. Em chưa lập báo giá mới cho mình ạ."});
      }else{
        let quote:AiSalesQuote;
        try{
          quote=await buildMinhVuongGiftQuote(context,gift.checkout);
        }catch(error){
          if(error instanceof JobStopped)throw error;
          if(!(error instanceof Error && /AI_SEAT_CONFLICT|Seats already reserved|Seats blocked by admin/i.test(error.message)))throw error;
          await guard(job);
          await sendInbound({purpose:"reply",body:"Ghế mình chọn vừa thay đổi. Mình nhắn lại mã ghế muốn em kiểm tra theo ưu đãi Giai Điệu 99.000đ nhé."});
          return;
        }
        await guard(job);
        await sendInbound({purpose:"quote",body:"Báo giá ưu đãi Giai Điệu 99.000đ · Minh Vương M4U & SOLPA Band\\n"+renderAiQuoteMessage(quote,extraPaymentAddress(history)),quoteId:quote.id});
        await setState(job,"in_progress","Đã gửi báo giá Giai Điệu; chờ khách xác nhận.",null);
      }
      return;
    }
  }`);
  return out;
}

function timeout(source) {
  let out=insert(source,'import "server-only";',imports.split("\n").slice(0,2).join("\n"));
  const target='messenger_page_id:string;messenger_psid:string}[]>("extra_support_chats?id=eq."+id+"&select=show_id,customer_name,messenger_page_id,messenger_psid&limit=1")';
  assert.equal(out.split(target).length,2);
  out=out.replace(target,'messenger_page_id:string;messenger_psid:string;assigned_staff_id:string|null}[]>("extra_support_chats?id=eq."+id+"&select=show_id,customer_name,messenger_page_id,messenger_psid,assigned_staff_id&limit=1")');
  return insert(out," const contactHelp=(!order||order.status===\"expired\")?",` if(target?.messenger_page_id==="1223940670813189"){
   const gift=await planMinhVuongGift(question,logical,known,{getFreeSeats:getGiftFreeSeats});
   if(gift){
     if(target.assigned_staff_id)return null;
     if("body" in gift)return reply(gift.body);
     // Manual-mode timeout must not create a quote, reserve seats or request payment.
     return reply("Mình có thể tự chọn ghế Giai Điệu 99.000đ và hoàn tất đơn tại " + giftLandingPage + " hoặc đợi nhân viên hỗ trợ qua chat ạ.");
   }
 }`);
}

if(require.main===module){
 for(const [file,apply] of [["lib/ai-sales.ts",worker],["lib/ai-sales-manual-timeout.ts",timeout]]){
   fs.writeFileSync(file,apply(fs.readFileSync(file,"utf8")));
 }
}
module.exports={worker,timeout};
