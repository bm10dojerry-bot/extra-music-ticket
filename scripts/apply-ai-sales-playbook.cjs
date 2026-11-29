"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),ts=require("typescript");
function patch(file,changes){
 let source=fs.readFileSync(file,"utf8");
 for(const [before,after] of changes){
  assert.equal(source.split(before).length,2,"Playbook integration anchor: "+file+" "+before.slice(0,90));
  source=source.replace(before,()=>after);
 }
 assert.equal(ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS).parseDiagnostics.length,0,file+" must parse");
 fs.writeFileSync(file,source);
}
// Runs after all existing patches. Original checkout/receipt/seat guards remain authoritative.
patch("lib/ai-sales.ts",[
 ['import "server-only";','import "server-only";\nimport {bookingEmailHelp} from "./ai-sales-contact-help";'],
 ['  const contactEvidence=inspectBookingContacts(messages);',[
  '  const contactEvidence=inspectBookingContacts(messages);',
  '  const contactHelp=(!currentOrder||currentOrder.status==="expired")?bookingEmailHelp(latest.body,messages,contactEvidence):null;',
  '  if(contactHelp){',
  '    await guard(job);',
  '    await sendInbound({purpose:"reply",body:contactHelp.body});',
  '    if(contactHelp.needsSupport)await handoffToSale(job,"Khách không có email nhận vé sau khi đã được hướng dẫn; cần cách đặt phù hợp.","Không có email hợp lệ để hoàn tất quy trình đặt vé hiện tại.");',
  '    return;',
  '  }'
 ].join("\n")]
]);
patch("lib/ai-sales-manual-timeout.ts",[
 ['import "server-only";','import "server-only";\nimport {bookingEmailHelp} from "./ai-sales-contact-help";'],
 [' const service=await showServiceReply(question,logical,known).catch(()=>null);',[
  ' const contactHelp=(!order||order.status==="expired")?bookingEmailHelp(question,logical):null;',
  // A read-only timeout cannot promise that an unexecuted handoff occurred.
  ' if(contactHelp)return reply(contactHelp.needsSupport?"Dạ, em đã ghi nhận mình không có email nhận vé. Bước lập đơn hiện cần nhân viên hỗ trợ cách đặt phù hợp; mình không cần gửi lại các thông tin đã cung cấp ạ.":contactHelp.body);',
  ' const service=await showServiceReply(question,logical,known).catch(()=>null);'
 ].join("\n")]
]);
console.log("[EXTRA AI Sale] playbook contact help installed before format correction and venue routing; both AI entry points wired.");
