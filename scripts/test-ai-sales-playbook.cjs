"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");

function load(name,overrides={}) {
  const cache=new Map();
  function dependency(id){
    if(Object.hasOwn(overrides,id))return overrides[id];
    if(id==="server-only")return {};
    if(!id.startsWith("./"))return require(id);
    const filename=path.resolve("lib",id.slice(2)+".ts");
    if(cache.has(filename))return cache.get(filename).exports;
    const module={exports:{}};cache.set(filename,module);
    const code=ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    new Function("require","module","exports",code)(dependency,module,module.exports);
    return module.exports;
  }
  return dependency("./"+name);
}

const playbook=load("ai-sales-playbook");
function service({unavailable=false}={}) {
  const calls={catalog:0,db:0};
  const show={id:"fixture-show",artist:"Nghệ sĩ thử nghiệm",venueId:"ccc",prices:{A:500000,B:400000,C:300000,D:200000}};
  const handler=load("messenger-show-service",{
    "./staff-auth":{staffDb:async()=>{calls.db++;return [{setlist:"Bài thử nghiệm một\nBài thử nghiệm hai"}];}},
    "./ai-sales-checkout":{listAiSalesShows:async()=>{calls.catalog++;if(unavailable)throw Error("Fixture catalog unavailable");return [show];}},
    "./ai-sales-consultation":{salesPreferences:(_history,_shows,known)=>({showId:known,showSelectionUnresolved:false}),priceLines:()=>"Hạng thử nghiệm: 200.000đ/vé.",tierPriceQuestion:load("ai-sales-consultation").tierPriceQuestion},
    "./venues":{venues:[{id:"ccc",name:"Sân khấu thử nghiệm",address:"Địa chỉ thử nghiệm"}]},
    "./messenger-maps-guide":{wantsMapDistance:()=>false,directionUrl:()=>"https://maps.example.test/verified-venue",mapDistanceReply:async()=>{throw Error("Unexpected distance lookup");}}
  });
  const ask=(text,known)=>handler.showServiceReply(text,[{sender:"customer",body:text}],known);
  return {ask,calls};
}

test("versioned playbook covers eight executable conversation branches in both consultation entry points",()=>{
  assert.equal(playbook.SALES_PLAYBOOK_VERSION,"2026-11-30.1");
  assert.equal(playbook.salesPlaybookScenarios.length,8);
  assert.deepEqual(playbook.salesPlaybookScenarios.map(s=>s.id),["price_budget","seats_map","groups_family","schedule_venue","drinks","booking_contacts","payment_tickets","hesitation"]);
  const consultation=load("ai-sales-consultation");
  assert.ok(consultation.consultationPolicy.includes(playbook.salesPlaybookPolicy));
  for(const scenario of playbook.salesPlaybookScenarios){
    assert.ok(scenario.appliesTo&&scenario.steps.length>=2&&scenario.example);
    assert.ok(consultation.consultationPolicy.includes("["+scenario.id+"]"));
  }
  assert.doesNotMatch(consultation.consultationPolicy,/với đêm khác chỉ nêu quyền lợi đã xác nhận|Chỉ giữ ghế sau khi khách đồng ý báo giá/);
});

test("ticket drink inclusion is answered without catalog, show selection or model dependency",async()=>{
  const {ask,calls}=service({unavailable:true});
  for(const text of [
    "Vé có kèm nước uống không?",
    "Ve co bao gom do uong khong",
    "Vé đêm sắp tới có tặng nước không?",
    "Mua vé xong thì được đồ uống miễn phí à?",
    "Combo vé bao nước không?",
    "Voucher vé có kèm nước không?",
    "Vé đã tính tiền nước chưa?"
  ]){
    const answer=await ask(text);
    assert.equal(answer?.body,playbook.ticketDrinksReply,text);
    assert.equal(answer?.continueSales,false,text);
    assert.doesNotMatch(answer.body,/ca sĩ nào|chưa có xác nhận|tận ghế|miễn phí/);
  }
  assert.equal(calls.catalog,0);assert.equal(calls.db,0);
});

test("all shows and an unspecified show share the owner-approved drinks rule",async()=>{
  const {ask}=service();
  for(const showId of [undefined,"fixture-show","another-future-show","ended-fixture-show"]){
    const result=await ask("Vé có bao gồm nước không?",showId);
    assert.equal(result?.body,playbook.ticketDrinksReply);
    assert.match(result.body,/quầy pha chế/);assert.match(result.body,/nhờ nhân viên hỗ trợ gọi nước/);
  }
  assert.equal((await ask("Trong khu diễn có bán đồ uống không?"))?.body,playbook.drinksCounterReply);
});

test("drink FAQ preserves combined seat/price requests and does not invent menu, table service or outside-drink rules",async()=>{
  const {ask}=service();
  const seat=await ask("Vé có nước không và còn ghế chính diện không?","fixture-show");
  assert.equal(seat?.continueSales,true);assert.ok(seat.body.includes(playbook.ticketDrinksReply));
  const price=await ask("Giá vé bao nhiêu và có kèm nước không?","fixture-show");
  assert.match(price.body,/200\.000đ\/vé/);assert.match(price.body,/không bao gồm nước uống/);
  assert.doesNotMatch(price.body,/chưa có bảng giá hoặc thực đơn/);
  const tierPrice=await ask("Giá hạng A có kèm nước không?","fixture-show");
  assert.match(tierPrice.body,/200\.000đ\/vé/);assert.match(tierPrice.body,/không bao gồm nước uống/);
  for(const text of ["Giá đồ uống thế nào?","Giá thức uống bao nhiêu?","Đồ uống giá bao nhiêu?","Gửi menu nước uống"]){
    const answer=await ask(text);assert.match(answer.body,/chưa có bảng giá hoặc thực đơn/);assert.doesNotMatch(answer.body,/\d+\.\d+đ/);
  }
  assert.match((await ask("Có mang nước từ bên ngoài vào được không?"))?.body,/chưa có xác nhận về việc mang đồ uống/);
  assert.match((await ask("Có giao nước tận ghế không?"))?.body,/chưa có xác nhận về dịch vụ đặt trước hoặc giao nước tận ghế/);
});

test("combined drinks and booking, numbered availability or map requests continue the guarded sales workflow",async()=>{
  const {ask}=service();
  for(const text of [
    "Mình muốn mua 2 vé và vé có kèm nước không?",
    "Mình muốn đặt hai vé và có nước không?",
    "Còn 2 ghế liền nhau và có kèm nước không?",
    "Còn hai vé và nước tính riêng không?",
    "Gửi sơ đồ và vé có kèm nước không?"
  ]){
    const result=await ask(text,"fixture-show");
    assert.equal(result?.continueSales,true,text);
    assert.match(result.body,/quầy pha chế/);
    assert.doesNotMatch(result.body,/đã giữ|đã tạo đơn|đã đặt/);
  }
  const browsing=await ask("Chỉ tham khảo, còn hai vé không và vé có kèm nước không?","fixture-show");
  assert.equal(browsing?.continueSales,false);
});

test("drink shortcut yields to human requests, stop, checkout, payment and complaints",async()=>{
  const {ask,calls}=service();
  for(const text of [
    "Mình đã chuyển khoản, vé có kèm nước không?",
    "Tôi muốn gặp nhân viên hỏi về nước uống",
    "Chốt vé có kèm nước cho mình",
    "Tôi khiếu nại vì không có nước uống",
    "Dừng nhắn cho tôi, không cần nước",
    "Mã vé bị lỗi, có kèm nước không?",
    "Khách nước ngoài mua vé thế nào?"
  ])assert.equal(await ask(text),null,text);
  assert.equal(calls.catalog,0);assert.equal(calls.db,0);
});

test("email addresses never select a venue, while explicit physical directions remain available",async()=>{
  const {ask,calls}=service();
  for(const text of [
    "Địa chỉ email là chỗ mình ở phải không?",
    "Mình không biết địa chỉ email",
    "Địa chỉ email lấy ở đâu?",
    "Dia chi e-mail co phai dia chi nha khong?",
    "Email nhận vé của đêm nhạc là gì?"
  ]){
    assert.equal(playbook.emailAddressOnlyQuestion(text),true,text);
    assert.equal(await ask(text,"fixture-show"),null,text);
  }
  assert.equal(calls.catalog,0);
  for(const text of ["Gửi địa chỉ sân khấu CCC và giải thích email nhận vé nhé","Email cần điền gì, cho mình Google Maps chỉ đường nữa"]){
    assert.equal(playbook.emailAddressOnlyQuestion(text),false,text);
    const result=await ask(text,"fixture-show");
    assert.match(result.body,/Sân khấu thử nghiệm/);assert.match(result.body,/maps\.example\.test/);
  }
});
