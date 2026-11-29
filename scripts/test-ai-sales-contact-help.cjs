"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript");
const cache={};
function load(name){
 if(cache[name])return cache[name];
 const module={exports:{}};
 const source=fs.readFileSync("lib/"+name+".ts","utf8");
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",code)(id=>id.startsWith("./")?load(id.slice(2)):require(id),module,module.exports);
 return cache[name]=module.exports;
}
const h=load("ai-sales-contact-help"),c=load("messenger-contact-validation");
const prior=[{sender:"customer",body:"Mình đặt ghế C19 C20"},{sender:"customer",body:"Họ tên: Khách Minh; SĐT: 0912345678"},{sender:"staff",body:"Mình gửi email nhận vé để em lập đơn ghế C19 và C20 nhé."}];
const reply=(body,history=prior)=>h.bookingEmailHelp(body,[...history,{sender:"customer",body}]);
test("email is an inbox, not a physical venue; explanation does not create a contact",()=>{
 for(const q of ["Địa chỉ email là nơi mình sống à?","Địa chỉ email là địa chỉ nhà à?","Email là gì vậy?","Anh không biết địa chỉ email","Dia chi email la cho o ha"]){
  const out=reply(q);assert.ok(out,q);assert.match(out.body,/hộp thư điện tử/);assert.match(out.body,/không phải địa chỉ nhà/);
  assert.doesNotMatch(out.body,/Google Maps|CCC|ca sĩ nào|họ tên|số điện thoại/);assert.equal(out.needsSupport,false);
 }
 const example=reply("Email là gì vậy?").body;
 const evidence=c.inspectBookingContacts([...prior,{sender:"staff",body:example}]);
 assert.equal(evidence.fields.email,undefined,"Example in staff explanation cannot supply customer email");
});
test("explicit no-email gets one usable alternative instead of a format-correction loop",()=>{
 for(const q of ["Mình không có email","Email: không có","Anh không dùng mail","khong co gmail","Không có em"]){
  const out=reply(q);assert.equal(out.body,h.bookingEmailAlternative,q);assert.equal(out.needsSupport,false);
  assert.doesNotMatch(out.body,/chưa đúng định dạng|sửa lại|đã giữ ghế|đã tạo đơn|Mã đơn:/);
 }
 const noEmail=reply("Email: không có");
 const again=reply("Không có luôn em",[...prior,{sender:"customer",body:"Email: không có"},{sender:"staff",body:noEmail.body}]);
 assert.equal(again.needsSupport,true);assert.match(again.body,/nhân viên hỗ trợ/);
 assert.doesNotMatch(again.body,/Mình có email nào|gửi lại email|ten@example.com/);
});
test("browsing never starts collecting personal details; supplied address returns to validator",()=>{
 const out=reply("Tôi không có email",[]);assert.equal(out.needsSupport,false);assert.doesNotMatch(out.body,/[?？]|gửi.*email/i);
 const valid="minh@example.com";
 assert.equal(reply(valid),null);assert.equal(reply("Email: "+valid),null);
 assert.equal(reply("minh@ example.com"),null,"Malformed address stays with existing correction guard");
 assert.equal(c.validBookingContact("email","không có"),false,"No checkout waiver");
});
test("sensitive, stop, human, and compound requests keep their authoritative handlers",()=>{
 for(const q of ["Không có email, cho gặp nhân viên","Dừng nhắn nhé, tôi không có email","Tôi không có email, đã chuyển khoản rồi","Email là gì, giá vé bao nhiêu?","Địa chỉ sân khấu ở đâu, email là gì?","Không có email, hoàn tiền cho tôi","Email là gì, mấy giờ diễn?"])
  assert.equal(reply(q),null,q);
});
