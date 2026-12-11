const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function conversation(page, allocations = {}) {
  const shows = [
    {id:"trinh-dinh-quang-1212",artist:"Trịnh Đình Quang",date:"2026-12-12",venueId:"ccc"},
    {id:"minh-vuong-0512",artist:"Minh Vương M4U & SOLPA Band",date:"2026-12-05",venueId:"ccc"},
    {id:"khac-viet-2612",artist:"Khắc Việt",date:"2026-12-26",venueId:"the-bell"},
  ].map(show => ({...show,title:show.artist,time:"19:30",venueName:show.venueId==="ccc"?"CCC Sa Pa":"The Bell Coffee",venueAddress:"Sa Pa",prices:{A:459000,B:339000,C:229000,D:189000}}));
  const now = Date.now();
  const psid = "1000005479981";
  const signals = [];
  const db = async (query, options={}) => {
    if (query.startsWith("extra_marketing_allocations?")) {
      const params=new URLSearchParams(query.split("?")[1]);
      assert.equal(params.get("page_id"),"eq."+page);
      const show=allocations[params.get("ad_id")];
      return show ? [{extra_marketing_posts:{show_id:show}}] : [];
    }
    if (query.startsWith("extra_marketing_posts?")) return [];
    assert.ok(query.startsWith("extra_messenger_show_signals?"),query);
    if (options.method === "POST") {signals.push(...JSON.parse(options.body)); return;}
    return signals.filter(s=>query.includes("actor_key=eq."+s.actor_key)).slice(-1);
  };
  const cache = new Map(Object.entries({
    "server-only":{}, "./staff-auth":{staffDb:db}, "./ai-sales-checkout":{listAiSalesShows:async()=>shows},
    "./ai-sales-inbound-image":{readMessengerImage:async()=>null},
    "./messenger-ad-post-evidence":{readAdPostEvidence:async(owner,postId,shows,match)=>{
      assert.equal(owner,page);
      return match(postId==="90000045678"?"Trịnh Đình Quang 12/12":"");
    }},
  }));
  const load = name => {
    if (cache.has(name)) return cache.get(name);
    if (name.startsWith("node:")) return require(name);
    assert.ok(name.startsWith("./"),name);
    const source=fs.readFileSync(path.join("lib",name.slice(2)+".ts"),"utf8");
    const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const mod={exports:{}};
    new Function("require","module","exports",js)(load,mod,mod.exports);
    cache.set(name,mod.exports);
    return mod.exports;
  };
  const record=ref=>load("./messenger-show-signals").recordSignedBatch(page,[{
    recipient:{id:page},sender:{id:psid},timestamp:now,referral:{source:"ADS",...ref},
  }]);
  const ask=(body,who=psid,known)=>load("./messenger-recognize-inquiry").recognizeInquiry(
    [{id:1,sender:"customer",body,created_at:new Date(now).toISOString()}],page,who,known);
  return {record,ask,signals,shows,load};
}

for (const [label,page,ref,artist] of [
  ["copied ad name","1223940670813189",{ad_id:"120251047171150691",ads_context_data:{ad_title:"M2 Đình Dũng - Bản sao"}},/Minh Vương/],
  ["existing Bell ad","872878119252348",{ad_id:"120251100906970691"},/Khắc Việt/],
  ["new Page's registered ad","133333333333333",{ad_id:"12345670001"},/Trịnh Đình Quang/],
  ["new Page creative","133333333333333",{ad_id:"12345670002",ads_context_data:{ad_description:"Trịnh Đình Quang ngày 12/12"}},/Trịnh Đình Quang/],
  ["external post on new Page","133333333333333",{ad_id:"12345670003",ads_context_data:{post_id:"133333333333333_90000045678"}},/Trịnh Đình Quang/],
]) {
  test(label+" carries its show and current prices into the first reply",async()=>{
    const h=conversation(page,{"eq.12345670001":"trinh-dinh-quang-1212"});
    await h.record(ref);
    assert.equal(h.signals[0].source_ad_id,ref.ad_id);
    const answer=await h.ask("Giá vé bao nhiêu?");
    assert.match(answer.reply,artist);
    assert.match(answer.reply,/459[.,]000/);
    assert.doesNotMatch(answer.reply,/ca sĩ nào|chọn ngày/i);
    assert.equal((await h.ask("Giá bao nhiêu?","1000005479982")).showId,undefined);
  });
}
test("ambiguous campaign and conflicting evidence never select a ticket price",async()=>{
  for (const ref of [{ad_id:"120250677926020420"}, {ad_id:"120251047171150691",ads_context_data:{ad_title:"Trịnh Đình Quang 12/12"}}]) {
    const h=conversation("1223940670813189");
    await h.record(ref);
    const answer=await h.ask("Giá vé bao nhiêu?");
    assert.equal(answer.showId,null);
    assert.match(answer.reply,/chọn ngày hoặc tên/i);
    assert.doesNotMatch(answer.reply,/459[.,]000/);
  }
});
test("compound FAQs answer every recognized part and keep unrelated requests with the original worker",async()=>{
  const h=conversation("1223940670813189");
  await h.record({ad_id:"120251047171150691"});
  for(const [question,match] of [
    ["Cho mình xin bảng giá ạ",/459[.,]000/],
    ["Hạng B bao nhiêu tiền?",/339[.,]000/],
    ["Show này của ai?",/Minh Vương/],
    ["Giá vé bao nhiêu và mấy giờ diễn?",/459[.,]000[\s\S]*19:30/],
    ["Cho mình xin thông tin về quảng cáo này",/Minh Vương[\s\S]*CCC Sa Pa/],
    ["Cho em hỏi địa điểm tổ chức ở đâu ạ?",/CCC Sa Pa/],
  ]) assert.match((await h.ask(question)).reply,match,question);
  for(const question of ["Cho mình gặp nhân viên","Dừng nhắn cho tôi","Giá vé và hoàn tiền thế nào?","Mình muốn giữ ghế A25","Giá vé và mang thú cưng được không?"]){
    assert.equal((await h.ask(question)).reply,undefined,question);
  }
  assert.match((await h.ask("Giá vé")).reply,/459[.,]000/);
  h.shows[1].prices.A=479000;
  assert.match((await h.ask("Giá vé")).reply,/479[.,]000/);
});

test("schedule ad location CTA answers the actual Sa Pa venues without selecting a show",async()=>{
 const h=conversation("1223940670813189");
 h.shows.push({...h.shows[0],id:"ho-quang-hieu-2412",artist:"Hồ Quang Hiếu",date:"2026-12-24",venueId:"laocai",venueName:"Sân khấu Lào Cai",venueAddress:"Cam Đường, Lào Cai"});
 await h.record({ad_id:"120250822621750420",ads_context_data:{post_id:"122136675939473141"}});
 const a=await h.ask("Địa điểm tổ chức các buổi diễn nhạc tại Sa Pa là đâu?");
 assert.equal(a.showId,null);
 assert.match(a.reply,/CCC Sa Pa/);
 assert.match(a.reply,/The Bell Coffee/);
 assert.match(a.reply,/Minh Vương/);
 assert.match(a.reply,/Trịnh Đình Quang/);
 assert.match(a.reply,/Khắc Việt/);
 assert.match(a.reply,/google\.com\/maps/);
 assert.doesNotMatch(a.reply,/Hồ Quang Hiếu|ca sĩ nào hoặc ngày diễn nào/);
});
test("a verified single-show ad answers its own venue and map",async()=>{
 const h=conversation("1223940670813189");
 await h.record({ad_id:"120251047171150691"});
 const a=await h.ask("Địa điểm tổ chức ở đâu?");
 assert.equal(a.showId,"minh-vuong-0512");
 assert.match(a.reply,/Minh Vương[\s\S]*CCC Sa Pa[\s\S]*google\.com\/maps/);
 assert.doesNotMatch(a.reply,/The Bell Coffee/);
});
test("venue FAQ without attribution lists options rather than guessing",async()=>{
 const h=conversation("1223940670813189");
 const a=await h.ask("Địa điểm tổ chức ở đâu?");
 assert.equal(a.showId,undefined);
 assert.match(a.reply,/CCC Sa Pa[\s\S]*The Bell Coffee/);
 for(const q of ["Địa điểm ở đâu và hoàn tiền thế nào?","Mua vé tại quầy ở đâu?","Cho gặp nhân viên"]) assert.equal((await h.ask(q)).reply,undefined);
});

test("existing verified context is kept for a venue inquiry without a new ad",async()=>{
 const h=conversation("1223940670813189");
 const a=await h.ask("Địa điểm tổ chức ở đâu?",undefined,"khac-viet-2612");
 assert.equal(a.showId,"khac-viet-2612");
 assert.match(a.reply,/Khắc Việt[\s\S]*The Bell Coffee/);
 assert.doesNotMatch(a.reply,/CCC Sa Pa/);
 await h.record({ad_id:"120250822621750420"});
 const b=await h.ask("Địa điểm tổ chức các buổi diễn nhạc tại Sa Pa là đâu?",undefined,"khac-viet-2612");
 assert.equal(b.showId,null);
 assert.match(b.reply,/CCC Sa Pa[\s\S]*The Bell Coffee/);
});


test("Messenger price FAQs offer verified self-booking without repeating questions or links",()=>{
 const h=conversation("1223940670813189");
 const show=h.shows[0];
 show.url="https://iextra.net/show/"+encodeURIComponent(show.id);
 const faq=h.load("./ad-chat-faq").knownShowFaq;
 const question="Giá vé bao nhiêu?";
 const initial=faq(show,question,[{sender:"customer",body:question}]);
 assert.ok(initial.includes(show.url));
 assert.match(initial,/đi mấy người/);
 assert.doesNotMatch(initial,/email|số điện thoại/);
 const party=faq(show,question,[{sender:"customer",body:"Anh đi 2 người"},{sender:"customer",body:question}]);
 assert.ok(party.includes(show.url));
 assert.doesNotMatch(party,/đi mấy người/);
 const repeat=faq(show,question,[{sender:"staff",body:initial},{sender:"customer",body:question}]);
 assert.ok(!repeat.includes(show.url));
 const browsing=faq(show,question,[{sender:"customer",body:"Anh chỉ tham khảo"},{sender:"customer",body:question}]);
 assert.ok(!browsing.includes(show.url));
 const web=faq(show,question,[{sender:"customer",body:question}],"website");
 assert.ok(!web.includes(show.url));
 assert.equal(faq(show,"Giá vé và hoàn tiền thế nào?",[]),null);
 const invalid={...show,url:"https://example.invalid/show"};
 assert.ok(!faq(invalid,question,[]).includes(invalid.url));
});
