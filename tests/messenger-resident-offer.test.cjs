"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const sharp = require("sharp");
function load(name, mocks={}) {
  const src=fs.readFileSync("lib/"+name+".ts","utf8");
  const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const mod={exports:{}};
  new Function("require","exports","module",js)(key=>Object.hasOwn(mocks,key)?mocks[key]:key.startsWith("./")?load(key.slice(2),mocks):require(key),mod.exports,mod);
  return mod.exports;
}
const {residentOfferPlan,inspectResidentImage,canDiscussResidentOrder}=load("messenger-resident-offer");
const mark="[Khách gửi ảnh; chưa đọc nội dung ảnh.]";
const target="trinh-dinh-quang-1212",other="khac-viet-2612";
const shows=[{id:target,artist:"Trịnh Đình Quang",date:"2026-12-12"},{id:other,artist:"Khắc Việt",date:"2026-12-26"}].map(s=>({...s,title:"Đêm nhạc "+s.artist}));
const now=Date.parse("2026-12-07T15:00:00+07:00");
const customer=body=>({sender:"customer",body});
const ai=body=>({sender:"staff",staff_name:"EXTRA AI",body});
const fromAd={known:target};
const plan=(messages,opts={})=>residentOfferPlan({messages,now,...opts},async()=>shows);
test("four campaign bundles and the solo tier limit",async()=>{
  for (const [text,rule] of [["đi 1 mình",/50% cho Chạm Sao, Mộng Mơ hoặc Ngân Vang/],["mua 2 vé",/giảm 50% giá vé rẻ hơn/],["mua 3 tặng 1",/Đi 4 người, mua 3 tặng 1/],["đi 7 người",/Đi 7 người, mua 5 tặng 2/]]) {
    const reply=await plan([customer("Show Trịnh Đình Quang "+text)]);
    assert.match(reply.body,rule);assert.match(reply.body,/Công khai/);assert.equal(reply.review,undefined);
  }
});
test("price CTA from the right ad preserves prices and explains the condition",async()=>{
  const r=await plan([customer("giá vé?")],{...fromAd,faq:"Giá vé từ 199.000đ."});assert.match(r.body,/199.000đ/);assert.match(r.body,/người mua công khai nơi sống/);
  assert.equal(await plan([customer("giá vé?")],{known:other}),null);
});
test("unknown show, switch, expiry, birthday, opt out and transfer claims",async()=>{
  const clarify=await plan([customer("Ưu đãi người Lào Cai sao em?")]);
  assert.match(clarify.body,/đúng không/);
  assert.match((await plan([customer("Ưu đãi người Lào Cai sao em?"),ai(clarify.body),customer("Dạ đúng")])).body,/Mình gửi giúp em ảnh/);
  assert.equal(await plan([customer("Khắc Việt mua 3 tặng 1?")],fromAd),null);
  for(const text of ["em đã chuyển khoản","sinh nhật có ưu đãi gì","em không ở Lào Cai","mua vé thường","show ở Lào Cai hay Sa Pa?"])
    assert.equal(await plan([customer(text)],fromAd),null);
  assert.equal(await plan([customer("mua 3 tặng 1")],{...fromAd,now:Date.parse("2026-12-13T00:00:00+07:00")}),null);
});
test("links and self-reported location never pass the screenshot check",async()=>{
  const msg=await plan([customer("Mình ở Sa Pa")],fromAd);
  assert.ok(!msg.review);assert.match(msg.body,/Mình gửi giúp em ảnh/);
  const review=await plan([ai(msg.body),customer("https://www.facebook.com/example")]);
  assert.match(review.review,/Đối chiếu link/);
});
test("only the current buyer's public residence can pass, ambiguous evidence goes to sale",async()=>{
  const invitation=await plan([customer("Ưu đãi Trịnh Đình Quang?")]);
  const history=[ai(invitation.body),customer(mark)];
  assert.equal(inspectResidentImage(history,now),true);
  assert.equal(inspectResidentImage([customer(mark)],now),false);
  const valid={sameName:true,city:"sa_pa",publicResidence:true};
  const pass=await plan(history,{evidence:valid,imageKind:"other"});assert.match(pass.review,/Ảnh khớp tên/);
  for(const evidence of [null,{...valid,sameName:false},{...valid,publicResidence:false},{...valid,city:"elsewhere"},{...valid,city:"unknown"}]){
    const r=await plan(history,{evidence,imageKind:"other"});assert.match(r.review,/Ảnh chưa đủ/);
  }
  assert.equal(await plan(history,{evidence:valid,imageKind:"transfer_receipt"}),null);
  const switched=await plan([...history.slice(0,-1),customer("Đổi sang show Khắc Việt, mua 5 tặng 2?")]);assert.equal(switched,null);
});
test("vision returns only the three evidence fields and matches the authenticated sender name exactly",async()=>{
  const png=await sharp({create:{width:16,height:16,channels:3,background:"white"}}).png().toBuffer();
  const data={kind:"other",amount:null,reference:null,showText:null,multipleShows:false,selectedSeats:[],seatSelectionCertain:false,profileName:"Nguyễn An",city:"lao_cai",publicResidence:true};
  const {inspectBytes}=load("ai-sales-inbound-image",{"server-only":{},"./facebook-messenger":{},"./messenger-show-signals":{},"./ai-sales-policy":{AI_SALES_MODEL:"mock"},
    ai:{Output:{object:o=>o},generateText:async()=>({output:data})}});
  for(const [expectedName,matched] of [["Nguyễn An",true],["nguyễn   an",true],["Nguyen An",false],["An",false],[null,false]]) {
    const r=await inspectBytes(png,{expectedName});assert.deepEqual(r.resident,{sameName:matched,city:"lao_cai",publicResidence:true});assert.ok(!JSON.stringify(r).includes("Nguyễn An"));
  }
});
test("real worker wires residence before ticket offers, after human and payment guards",()=>{
 const src=fs.readFileSync("lib/ai-sales.ts","utf8"),branch=src.indexOf("const resident=await residentOfferPlan");
 assert.ok(branch>src.indexOf("if(reportedPayment||unresolvedPayment)") && branch>src.indexOf("if(asksForStaff(latest.body))"));
 assert.ok(branch<src.indexOf("const giftQuote="));
 assert.match(src.slice(branch,src.indexOf("const giftQuote=")),/handoffToSale/);
 assert.match(fs.readFileSync("lib/ai-sales-manual-timeout.ts","utf8"),/target\?\.assigned_staff_id \|\| resident.review \? null/);
});

test("a returning buyer can ask about a different show after payment; live order work still takes priority",async()=>{
 assert.equal(canDiscussResidentOrder({status:"paid",showId:"dinh-dung-2811"}),true);
 for(const status of ["review","pending"])assert.equal(canDiscussResidentOrder({status,showId:"dinh-dung-2811"}),false);
 assert.equal(canDiscussResidentOrder({status:"paid",showId:target}),false);
 const r=await plan([customer("Em hỏi thử ưu đãi cư dân Lào Cai cho show Trịnh Đình Quang 12/12. Nhóm em đi 4 người thì mua mấy vé, tặng mấy vé và cần gửi ảnh Facebook nào ạ?")]);
 assert.match(r.body,/Đi 4 người, mua 3 tặng 1/);assert.doesNotMatch(r.body,/Đi một mình/);
 assert.match(fs.readFileSync("lib/ai-sales.ts","utf8"),/if\(canDiscussResidentOrder\(currentOrder\)/);
});

test("TDQ refuses the unapproved 80 percent offer only within the resolved show",async()=>{
 const r=await plan([customer("Show Trịnh Đình Quang giảm 80% không?")],fromAd);
 assert.match(r.body,/không có ưu đãi giảm 80%/);assert.equal(r.review,undefined);
 assert.equal(await plan([customer("Khắc Việt giảm 80% không?")],fromAd),null);
 assert.equal(await plan([customer("giảm 80% không?")],{known:other}),null);
});
test("TDQ outside-area 5 percent requires exactly two adult tickets and Sale handoff",async()=>{
 const r=await plan([customer("Show Trịnh Đình Quang giảm 5% thế nào?")],fromAd);
 assert.match(r.body,/đúng 2 vé/);assert.match(r.body,/ngoài Lào Cai\/Sa Pa/);
 const outside=await plan([customer("Em không ở Lào Cai, mua 2 vé Trịnh Đình Quang giảm 5% không?")],fromAd);
 assert.match(outside.body,/2 vé người lớn/);assert.match(outside.review,/tdq_all5/);
 assert.equal(await plan([customer("Khắc Việt giảm 5% thế nào?")],{known:other}),null);
});
test("numbered TDQ resident menu is mapped only after it is offered or an explicit code is requested",async()=>{
 const first=await plan([customer("Ưu đãi Trịnh Đình Quang?")],fromAd);
 assert.match(first.body,/0 - Đi một mình/);assert.match(first.body,/3 - Đi 7 người/);
 for(const [code,expected] of [["0",/Đi một mình giảm 50%/],["1",/giảm 50% giá vé rẻ hơn/],["2",/Đi 4 người, mua 3 tặng 1/],["3",/Đi 7 người, mua 5 tặng 2/]]){
  const r=await plan([ai(first.body),customer(code)],fromAd);
  assert.match(r.body,expected);assert.doesNotMatch(r.body,/0 - Đi một mình/);
  assert.match(r.body,/Công khai/);
 }
 const ordinary=await plan([ai("Mình đi bao nhiêu người?"),customer("2")],{known:other});
 assert.equal(ordinary,null);
 const explicit=await plan([customer("Ưu đãi 3")],fromAd);
 assert.match(explicit.body,/Đi 7 người, mua 5 tặng 2/);
});
