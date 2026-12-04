"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),ts=require("typescript");
function change(s,a,b){assert.equal(s.split(a).length,2,"Birthday patch anchor: "+a.slice(0,120));return s.replace(a,()=>b);}
function patch(file,fn){const s=fn(fs.readFileSync(file,"utf8"));assert.equal(ts.createSourceFile(file,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS).parseDiagnostics.length,0,file);fs.writeFileSync(file,s);}
const helper=String.raw`export const birthdayOfferText="Dạ, EXTRA có ưu đãi sinh nhật: mua 10 vé tặng 1 vé hoặc giảm 5% trên tổng số tiền mua vé. Mình được chọn một trong hai, không cộng dồn ạ.";
const normalize=(body:string)=>body.normalize("NFD").replace(/\p{M}/gu,"").replace(/[đĐ]/g,"d").toLowerCase().replace(/[^a-z0-9 ]+/g," ").trim().replace(/\s+/g," ");
export function birthdayMention(body:string){return /(?:^| )(sinh ?nhat|sinh ?nhut|birthday)(?: |$)/.test(normalize(body));}
type Msg={sender:string;body:string};
export function birthdayPending(messages:readonly Msg[]){const lastStaff=messages.findLastIndex(m=>m.sender==="staff");return messages.slice(lastStaff+1).some(m=>m.sender==="customer"&&birthdayMention(m.body));}
export function simpleBirthdayReply(messages:readonly Msg[],knownShow:boolean){
 const lastStaff=messages.findLastIndex(m=>m.sender==="staff");
 const pending=messages.slice(lastStaff+1).filter(m=>m.sender==="customer").map(m=>normalize(m.body));
 const offer=/^(?:(?:da|cho em hoi|cho minh hoi|em oi|ad oi) )*(?:co (?:khuyen mai|khuyen mai gi|uu dai|uu dai gi|giam gia) (?:cho |dip |vao )?(?:sinh nhat|birthday)(?: khong)?|(?:sinh nhat|birthday) (?:co )?(?:uu dai|khuyen mai|giam gia)(?: gi)?(?: khong)?)(?: a| em| nhi| vay| nhe)*$/;
 const booking=/^(?:lam the nao de dat ban|dat ban the nao|dat ve the nao|lam sao de dat ve|dat ghe the nao)$/;
 if(!pending.some(s=>offer.test(s))||!pending.every(s=>offer.test(s)||booking.test(s)))return null;
 return birthdayOfferText+(pending.some(s=>booking.test(s))?" Mình đặt vé theo ghế ngay trong chat này được ạ.":"")+(knownShow?" Mình dự định đi bao nhiêu người ạ?":" Mình muốn xem đêm nhạc của nghệ sĩ nào ạ?");
}
export function birthdayAmount(gross:number){if(!Number.isSafeInteger(gross)||gross<=0)throw Error("Invalid gross");return Math.round(gross*0.95);}
export function birthdayLabel(promotion:string){return promotion==="birthday5"?"Ưu đãi sinh nhật: giảm 5% tổng tiền vé.":promotion==="birthday10"?"Ưu đãi sinh nhật: mua 10 vé, tặng 1 vé.":"";}
`;
const helperPath="lib/messenger-birthday-policy.ts";
fs.writeFileSync(helperPath,helper);
const birthday=require("node:module").createRequire(__filename);
const js=ts.transpileModule(helper,{compilerOptions:{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});
assert.equal(js.diagnostics?.filter(x=>x.category===ts.DiagnosticCategory.Error).length||0,0);
const mod={exports:{}};new Function("module","exports",js.outputText)(mod,mod.exports);
const h=mod.exports, customer=body=>({sender:"customer",body});
for(const q of ["Có khuyến mãi cho sinh nhật không?","Có khuyến mại cho sinh nhật không?","Sinh nhật có ưu đãi gì không?","co uu dai cho sinh nhat khong"])assert.match(h.simpleBirthdayReply([customer(q)],false),/10 vé tặng 1 vé.*5%/);
assert.match(h.simpleBirthdayReply([customer("Có khuyến mãi cho sinh nhật không?"),customer("Làm thế nào để đặt bàn?")],true),/đặt vé theo ghế.*bao nhiêu người/);
assert.equal(h.simpleBirthdayReply([customer("Có khuyến mãi cho sinh nhật không?"),customer("Tôi đã chuyển khoản")],false),null);
assert.equal(h.simpleBirthdayReply([customer("Có khuyến mãi cho sinh nhật không?"),{sender:"staff",body:"Đã trả lời"},customer("Giá bao nhiêu?")],false),null);
assert.equal(h.birthdayPending([customer("birthday")]),true);
assert.equal(h.birthdayAmount(399000),379050);
assert.equal(h.birthdayAmount(599000+449000),995600);
assert.equal(h.birthdayLabel("buy10"),"");
const enumOld='"none","couple5","buy5","buy10","buy20"',enumNew=enumOld+',"birthday5","birthday10"';
patch("lib/ai-sales-checkout.ts",s=>{
 s=change(s,'export type AiPromotion="none"|"couple5"|"buy5"|"buy10"|"buy20";','export type AiPromotion="none"|"couple5"|"buy5"|"buy10"|"buy20"|"birthday5"|"birthday10";');
 s=change(s,enumOld,enumNew);
 s=change(s,'buy20:"Mua 20 vé, tặng 3 vé."','buy20:"Mua 20 vé, tặng 3 vé.",birthday5:"Ưu đãi sinh nhật: giảm 5% tổng tiền vé.",birthday10:"Ưu đãi sinh nhật: mua 10 vé, tặng 1 vé."');
 return s;
});
patch("lib/ai-sales.ts",s=>{
 s=change(s,'import "server-only";','import "server-only";\nimport {birthdayPending,simpleBirthdayReply,birthdayLabel,birthdayAmount} from "./messenger-birthday-policy";');
 s=change(s,'  const recognition=await recognizeInquiry(','  const birthdayTopic=birthdayPending(messages);\n  const recognition=await recognizeInquiry(');
 s=change(s,'  if(recognition.reply){','  const birthdayFaq=!isNewImage&&!currentOrder&&!customerDeclined(latest.body)&&!explicitStop(latest.body)?simpleBirthdayReply(messages,Boolean(commentContext?.showId)):null;\n  if(birthdayFaq){await guard(job);await sendInbound({purpose:"reply",body:birthdayFaq});return;}\n  if(recognition.reply&&!birthdayTopic){');
 s=change(s,'const familyTopic=/','const familyTopic=birthdayTopic||/');
 s=change(s,'promotion:z.enum(['+enumOld+'])','promotion:z.enum(['+enumNew+'])');
 s=change(s,'promotion (none/couple5/buy5/buy10/buy20)','promotion (none/couple5/buy5/buy10/buy20/birthday5/birthday10)');
 s=change(s,'Mỗi báo giá chỉ dùng một mã hợp lệ; không tự kết hợp, chia đơn để lách điều kiện, giảm thêm, hứa ưu đãi khác.','Mỗi báo giá chỉ dùng một mã hợp lệ; không tự kết hợp, chia đơn để lách điều kiện, giảm thêm, hứa ưu đãi khác. CHÍNH SÁCH SINH NHẬT MESSENGER 04/12/2026 (ưu tiên hơn quy tắc cũ nếu hỏi sinh nhật): Trả lời có ưu đãi sinh nhật, mua 10 vé trả tiền tặng 1 vé (birthday10, đúng 11 ghế) HOẶC giảm 5% tổng tiền vé mua (birthday5, 1-20 vé trả tiền, không có ghế tặng). Chỉ tư vấn khi khách nhắc sinh nhật, chỉ dùng một chương trình, không cộng thêm ưu đãi cặp đôi, nhóm hoặc vé quà tặng 99k. Không thay đổi các ưu đãi thông thường; nếu chương trình nhóm hiện hành lợi hơn và phù hợp thì tư vấn rõ để khách tự chọn. Nhớ lựa chọn khách đã đồng ý qua các lượt, không hỏi lại khi đã rõ. Dùng birthday_estimate khi đủ show, hạng và số vé để tính giá dự kiến từ giá đang bán; xác minh ghế và gọi prepare_quote với đúng mã đã chọn. Máy chủ quyết định số tiền, không tự sửa QR; không sửa đơn đã tồn tại. Vé tặng chỉ thêm sau khi khách đồng ý và ghế được kiểm tra. Không nói ưu đãi sinh nhật chưa có. Với trường hợp trẻ em, giữ nguyên quy định giá trẻ em hiện hành; số tiền chính thức lấy từ báo giá máy chủ.');
 s=change(s,'      prepare_quote:tool({description:', '      birthday_estimate:tool({description:"Tính tiền sinh nhật dự kiến theo giá hạng đang bán, không giữ ghế, chỉ cho vé người lớn. Không dùng khi khách chưa nêu sinh nhật hoặc chưa rõ hạng/số vé.",inputSchema:z.object({showId:z.string().max(100),promotion:z.enum(["birthday5","birthday10"]),groups:z.array(z.object({zone:z.enum(["A","B","C","D"]),quantity:z.number().int().min(1).max(20)})).min(1).max(4)}),execute:({showId,promotion,groups})=>safeTool(async()=>{if(!messages.some(m=>m.sender==="customer"&&/sinh\\s*nh[ậâa]t|birthday|sinh\\s*nh[ựu]t/i.test(m.body.normalize("NFC"))))return {error:"Chưa có yêu cầu sinh nhật."};const show=(await listAiSalesShows()).find(s=>s.id===showId);const n=groups.reduce((sum,g)=>sum+g.quantity,0);if(!show||n>20||new Set(groups.map(g=>g.zone)).size!==groups.length||(promotion==="birthday10"&&n!==10))return {error:"Cần đúng show, hạng và số vé."};let gross=0;for(const g of groups){const price=show.prices[g.zone];if(typeof price!=="number"||!Number.isSafeInteger(price)||price<=0)return {error:"Chưa xác minh giá."};gross+=price*g.quantity;}if(!Number.isSafeInteger(gross))return {error:"Chưa xác minh giá."};return {paidSeats:n,giftSeats:promotion==="birthday10"?1:0,gross,amount:promotion==="birthday5"?birthdayAmount(gross):gross,estimated:true};})}),\n      prepare_quote:tool({description:');
 s=change(s,'+renderAiPaymentMessage(order,extraPaymentAddress(history));','+(birthdayLabel(quote.promotion)?birthdayLabel(quote.promotion)+"\\n":"")+renderAiPaymentMessage(order,extraPaymentAddress(history));');
 return s;
});
patch("lib/ai-sales-manual-timeout.ts",s=>{
 s=change(s,'import "server-only";','import "server-only";\nimport {simpleBirthdayReply,birthdayOfferText,birthdayMention} from "./messenger-birthday-policy";');
 s=change(s,' const recognition=target?.messenger_psid?',' const birthdayFaq=simpleBirthdayReply(pending,Boolean(chatRows[0]?.show_id||baseComment?.showId));\n if(birthdayFaq)return reply(birthdayFaq);\n const recognition=target?.messenger_psid?');
 // The timeout is read-only, never creates a quote or order. Give the approved policy for a compound birthday question.
 s=change(s,' if(recognition.reply)return reply(recognition.reply);',' if(recognition.reply)return reply(birthdayMention(question)?birthdayOfferText+"\\n"+recognition.reply:recognition.reply);');
 s=change(s,'system:consultationPolicy+"\\n"+chatFirstPolicy','system:consultationPolicy+"\\n"+(birthdayMention(question)?birthdayOfferText+" Chỉ tư vấn, không lập đơn.":"")+"\\n"+chatFirstPolicy');
 return s;
});
console.log("[EXTRA AI Sale] Birthday Messenger policy, estimate, trusted checkout codes, 11 policy assertions and TypeScript syntax checks passed. Public checkout untouched.");
