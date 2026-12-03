const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const show = {
  id:"trinh-dinh-quang-1212", artist:"Trịnh Đình Quang", title:"Đêm nhạc",
  date:"2030-12-12", time:"19:30", venueId:"laocai", venueName:"CCC", venueAddress:"Lào Cai",
  prices:{A:417000,B:319000,C:249000,D:199000}
};
const bell = {...show, id:"khac-viet-2612", artist:"Khắc Việt", venueId:"the-bell"};
const source = "show:" + show.id;
const customer = (body,id=10) => ({id,sender:"customer",body,staff_name:null});
const code = new Map();
function harness({messages=[customer("Giá vé?")], context=source, catalog=[show,bell], latest=10, enabled=true, accepted=true}={}) {
  const calls = [];
  const mock = {
    "server-only":{},
    "./staff-auth":{staffDb:async (endpoint,init) => {
      calls.push([endpoint,init?.body && JSON.parse(init.body)]);
      if (endpoint === "rpc/extra_web_faq_due") return [{chat_id:"chat",show_id:null,web_source_context:context,customer_message_id:latest}];
      if (endpoint.startsWith("extra_support_messages?")) return messages.slice().reverse();
      assert.equal(endpoint, "rpc/extra_web_faq_reply");
      return accepted;
    }},
    "./ai-sales":{getAiSalesSettings:async () => ({enabled})},
    "./ai-sales-checkout":{listAiSalesShows:async () => catalog}
  };
  const loaded = new Map();
  function read(name) {
    if (Object.hasOwn(mock,name)) return mock[name];
    if (!name.startsWith(".")) return require(name);
    const file = path.resolve("lib", name + ".ts");
    if (loaded.has(file)) return loaded.get(file);
    if (!code.has(file)) code.set(file,ts.transpileModule(fs.readFileSync(file,"utf8"),{
      compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
    }).outputText);
    const mod = {exports:{}};
    loaded.set(file,mod.exports);
    new Function("require","module","exports",code.get(file))(read,mod,mod.exports);
    return mod.exports;
  }
  return {...read("./web-chat-faq"),calls};
}

const orig = process.env.VERCEL_ENV;
test.beforeEach(() => {process.env.VERCEL_ENV="production";});
test.after(() => {if (orig === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV=orig;});

test("a same-origin show link or verified ad selects only its own show", () => {
  const {webLandingSource:land} = harness();
  const origin = "https://iextra.net";
  assert.equal(land(origin+"/show/"+show.id+"?fbclid=visitor",origin),source);
  assert.equal(land(origin+"/?ad_id=120251047073530691",origin),source);
  assert.equal(land(origin+"/?ad_id=120251100906970691",origin),"show:khac-viet-2612");
  assert.equal(land(origin+"/?post_id=122136675939473141",origin),"unresolved");
  assert.equal(land(origin+"/show/"+show.id+"?ad_id=120251100906970691",origin),"unresolved");
  assert.equal(land(origin+"/?ad_id=987000000",origin),"unresolved");
  assert.equal(land(origin+"/?utm_campaign=Khac+Viet&fbclid=visitor",origin),null);
  assert.equal(land("https://elsewhere.test/show/"+show.id,origin),null);
});

test("verified website price FAQ reads current prices and sends through the guarded RPC once", async () => {
  const h = harness();
  assert.equal(await h.shouldHoldWebFaq("Giá vé?",source,null),true);
  assert.deepEqual(await h.runWebChatFaq(),{eligible:1,sent:1,errors:0});
  const writes = h.calls.filter(([p]) => p.endsWith("faq_reply"));
  assert.equal(writes.length,1);
  assert.equal(writes[0][1].p_message_id,10);
  assert.deepEqual(writes[0][1].p_prices,show.prices);
  assert.equal(writes[0][1].p_show_id,show.id);
  assert.match(writes[0][1].p_body,/Trịnh Đình Quang/);
  assert.match(writes[0][1].p_body,/417\.000/);
  assert.doesNotMatch(writes[0][1].p_body,/ca sĩ nào/i);
});

test("a greeting before the question is harmless and an explicit artist can replace the landing context", async () => {
  const question = "Giá vé xem show của Trịnh Đình Quang?";
  const h = harness({context:"show:khac-viet-2612",messages:[customer("Alo",9),customer(question)]});
  assert.equal(await h.shouldHoldWebFaq(question,"show:khac-viet-2612",null),true);
  assert.equal((await h.runWebChatFaq()).sent,1);
  assert.equal(h.calls.at(-1)[1].p_show_id, show.id);
});

test("manual requests, sensitive enquiries, ambiguous ads and stale catalog go to staff", async () => {
  for (const [body,ctx,shows] of [
    ["Gặp nhân viên",source,[show]],["Đã chuyển khoản",source,[show]],
    ["Giá vé?","unresolved",[show]],["Giá vé?",source,[]]
  ]) {
    const h = harness({messages:[customer(body)],context:ctx,catalog:shows});
    assert.equal(await h.shouldHoldWebFaq(body,ctx,null),false);
    assert.equal((await h.runWebChatFaq()).sent,0);
    assert.ok(h.calls.every(([p]) => !p.endsWith("faq_reply")));
  }
  const staff = {id:9,sender:"staff",body:"Em đang tư vấn.",staff_name:"Nhân viên"};
  for (const prev of [staff,customer("Chuyển cho nhân viên",9),customer("Đã mua vé",9)]) {
    assert.equal((await harness({messages:[prev,customer("Giá vé?")]}).runWebChatFaq()).sent,0);
  }
});

test("later customer message, changed catalog at send time, and disabled settings suppress delivery", async () => {
  assert.equal((await harness({latest:11}).runWebChatFaq()).sent,0);
  assert.equal((await harness({accepted:false}).runWebChatFaq()).sent,0);
  const h = harness({enabled:false});
  assert.equal(await h.shouldHoldWebFaq("Giá vé?",source,null),false);
  assert.equal((await h.runWebChatFaq()).eligible,0);
  assert.equal(h.calls.length,0);
  process.env.VERCEL_ENV="preview";
  assert.equal((await harness().runWebChatFaq()).eligible,0);
});

test("the public website POST stores the first customer message without sending an immediate AI reply", async () => {
  const {NextRequest} = require("next/server");
  const h = harness();
  const chatId="11111111-1111-4111-8111-111111111111";
  let chat;
  let saved=[];
  const receives=[];
  const web = require("next/server");
  const mock = {
    "next/server":web, "node:crypto":require("node:crypto"),
    "../../../../lib/show-data":{loadShows:async()=>[show]},
    "../../../../lib/web-chat-faq":h,
    "../../../../lib/staff-auth":{staffDb:async (endpoint,init) => {
      if (endpoint.startsWith("extra_support_chats?select=")) {
        const inserted=JSON.parse(init.body);
        chat={id:chatId,...inserted,status:"open",ai_mode:"auto",ai_admin_paused:false,
          assigned_staff_id:null,last_customer_at:null,web_source_context:null};
        return [chat];
      }
      if (endpoint.startsWith("extra_support_chats?id=")) return [chat];
      if (endpoint.startsWith("extra_support_messages?")) return saved;
      assert.equal(endpoint,"rpc/extra_web_receive");
      const received=JSON.parse(init.body);
      receives.push(received);
      saved=[customer(received.p_body)];
      return true;
    }}
  };
  const route={exports:{}};
  const compiled=ts.transpileModule(fs.readFileSync("app/api/public/support-chat/route.ts","utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  new Function("require","module","exports",compiled)(key=>{assert.ok(key in mock,key);return mock[key];},route,route.exports);
  const post=(data) => route.exports.POST(new NextRequest("https://iextra.net/api/public/support-chat",{
    method:"POST",headers:{origin:"https://iextra.net",host:"iextra.net",referer:"https://iextra.net/?ad_id=120251047073530691","content-type":"application/json"},
    body:JSON.stringify(data)
  }));
  let response=await post({message:"Giá vé?"});
  assert.equal(response.status,200);
  const result=await response.json();
  assert.deepEqual(result.messages.map(m=>m.sender),["customer"]);
  assert.deepEqual(receives[0],{p_chat_id:chatId,p_body:"Giá vé?",p_source:source,p_hold:true,p_human:false});
  response=await post({chatId,token:"0".repeat(64),message:"Giá vé?"});
  assert.equal(response.status,401);
  assert.equal(receives.length,1);
  response=await post({chatId,token:result.token,message:"Gặp nhân viên"});
  assert.equal(response.status,200);
  assert.equal(receives[1].p_hold,false);
  assert.equal(receives[1].p_human,true);
});
