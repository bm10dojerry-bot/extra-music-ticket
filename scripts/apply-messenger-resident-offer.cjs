"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
function replaceOnce(source, anchor, replacement) {
  assert.equal(source.split(anchor).length, 2, "Resident offer integration: " + anchor);
  return source.replace(anchor, () => replacement);
}
const imports = 'import {residentOfferPlan,inspectResidentImage,canDiscussResidentOrder} from "./messenger-resident-offer";';
const worker = "lib/ai-sales.ts";
let source = replaceOnce(fs.readFileSync(worker, "utf8"), 'import "server-only";', 'import "server-only";\n' + imports);
source = replaceOnce(source, '||latestQuote?.showId).catch(()=>({} as Awaited<ReturnType<typeof recognizeInquiry>>))',
  '||latestQuote?.showId,inspectResidentImage(messages)).catch(()=>({} as Awaited<ReturnType<typeof recognizeInquiry>>))');
source = replaceOnce(source, "type AiChat={id:string;customer_name:", "type AiChat={id:string;show_id:string|null;customer_name:");
source = replaceOnce(source, "&select=id,customer_name,channel,messenger_page_id,", "&select=id,show_id,customer_name,channel,messenger_page_id,");
const marker = '  if(chat.messenger_page_id==="1223940670813189" && !isNewImage && !recognition.reply &&';
source = replaceOnce(source, marker, `  if(canDiscussResidentOrder(currentOrder) && !customerDeclined(latest.body)){
    const resident=await residentOfferPlan({messages,known:recognition.showId===undefined?(baseComment?.showId??chat.show_id):recognition.showId,since:recognition.since,
      imageKind:recognition.reading?.kind,evidence:recognition.reading?.resident,faq:recognition.reply},listAiSalesShows);
    if(resident){
      await guard(job);
      if(resident.review){
        try { await sendInbound({purpose:"reply",body:resident.body}); }
        finally { await handoffToSale(job,"Ưu đãi cư dân Trịnh Đình Quang 12/12.",resident.review); }
      }else await sendInbound({purpose:"reply",body:resident.body});
      return;
    }
  }
` + marker);
fs.writeFileSync(worker, source);

const timeout = "lib/ai-sales-manual-timeout.ts";
source = replaceOnce(fs.readFileSync(timeout, "utf8"), 'import "server-only";', 'import "server-only";\n' + imports);
source = replaceOnce(source, ' if(sensitiveQuestion(question)){', ` if(inspectResidentImage(history.filter(m=>m.id<=item.customer_message_id)))return null;
 if(sensitiveQuestion(question)){`);
const replyMarker = ' if(recognition.reply)return reply(birthdayMention(question)?';
// Load the owned order once and reuse it in the later timeout handlers.
const lookup = 'orderCode?getAiOrderStatus(item.chat_id,orderCode).catch(()=>null):Promise.resolve(null)';
source = replaceOnce(source, ' const orderCode=stateRows[0]?.current_order_code;\n const [shows,order]=await Promise.all([listAiSalesShows(),'+lookup+']);',' const shows=await listAiSalesShows();');
source = replaceOnce(source, replyMarker, ` const orderCode=stateRows[0]?.current_order_code;
 const order=orderCode?await getAiOrderStatus(item.chat_id,orderCode).catch(()=>null):null;
 if((!orderCode || order) && canDiscussResidentOrder(order)){
   const resident=await residentOfferPlan({messages:history.filter(m=>m.id<=item.customer_message_id),
     known:recognition.showId===undefined?(baseComment?.showId??target?.show_id):recognition.showId,
     since:recognition.since,faq:recognition.reply},listAiSalesShows);
   if(resident)return target?.assigned_staff_id || resident.review ? null : reply(resident.body);
 }
` + replyMarker);
fs.writeFileSync(timeout, source);
