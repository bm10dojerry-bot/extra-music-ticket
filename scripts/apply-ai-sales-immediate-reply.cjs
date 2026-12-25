"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),ts=require("typescript");
const file="lib/ai-sales.ts";
function transform(source){
 const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,"immediate reply anchor: "+a.slice(0,100));return s.replace(a,()=>b);};
 let w=replace(source,'import "server-only";','import "server-only";\nimport {immediateSalesReply,safeModelFailureReply} from "./ai-sales-immediate-reply";');
 w=replace(w,'class SendUncertain extends Error {}','class SendUncertain extends Error {}\nclass ModelRequestFailed extends Error {}');
 w=replace(w,'let action:Action|undefined;let needsSupport=false;','let action:Action|undefined;let needsSupport=false;let checkoutToolStarted=false;');
 w=replace(w,'        const quote=await buildAiQuote(context,checkedInput);','        checkoutToolStarted=true;\n        const quote=await buildAiQuote(context,checkedInput);');
 const old='  const result=quickReply?{text:quickReply}:await agent.generate({messages:[{role:"user",content:contextText},...modelHistory(messages)],abortSignal:AbortSignal.timeout(90000)});';
 w=replace(w,old,`  const paidVenueOnly=currentOrder?.status==="paid"&&(!latestQuote||Date.parse(latestQuote.expiresAt)<=Date.now());
  const cleanReadOnly=!currentOrder&&!latestQuote&&!state?.current_order_code;
  const immediate=(!quickReply&&!pageWanted&&!familyTopic&&!action&&(cleanReadOnly||paidVenueOnly)&&!confirmationProblem&&!needsSupport&&latest.id===job.source_message_id)?await immediateSalesReply(messages,commentContext?.showId||(paidVenueOnly?currentOrder?.showId:chat.show_id),listAiSalesShows,paidVenueOnly).catch(()=>null):null;
  let result:{text:string};
  try{result=quickReply||immediate?{text:(quickReply||immediate)!}:await agent.generate({messages:[{role:"user",content:contextText},...modelHistory(messages)],abortSignal:AbortSignal.timeout(90000)});}
  catch(error){
    if(error instanceof JobStopped||error instanceof SendUncertain)throw error;
    const diagnostic=aiSalesProviderError(error);
    console.warn("[ai-sales] Model request failed",diagnostic);
    const fallback=!checkoutToolStarted&&!action&&!needsSupport&&!currentOrder&&!latestQuote&&!state?.current_order_code&&!confirmationProblem?safeModelFailureReply(latest.body):null;
    if(!fallback)throw new ModelRequestFailed(diagnostic);
    await guard(job);
    await sendAiSalesMessage(job,chat,{purpose:"reply",body:fallback});
    await setState(job,"needs_attention","AI đã phản hồi tiếp nhận, chưa trả lời được nội dung.",diagnostic);return;
  }`);
 w=replace(w,'if(!quickReply&&!commentContext&&!history.some','if(!quickReply&&!immediate&&!commentContext&&!history.some');
 w=replace(w,'const reason=ambiguous?"Chưa xác định Facebook đã nhận phản hồi; hệ thống không gửi lặp.":"Chưa hoàn tất xử lý tự động sau các lần thử; cần kiểm tra kết nối hoặc dữ liệu đơn.";','const reason=ambiguous?"Chưa xác định Facebook đã nhận phản hồi; hệ thống không gửi lặp.":error instanceof ModelRequestFailed?error.message:"Chưa hoàn tất xử lý tự động sau các lần thử; cần kiểm tra kết nối hoặc dữ liệu đơn.";');
 assert.equal(ts.createSourceFile(file,w,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS).parseDiagnostics.length,0);
 return w;
}
module.exports={transform};if(require.main===module){fs.writeFileSync(file,transform(fs.readFileSync(file,"utf8")));console.log("[AI Sale] Immediate verified replies, safe model fallback, and classified failures integrated.");}
