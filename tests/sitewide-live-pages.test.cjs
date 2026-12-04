const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const vm=require("node:vm");
function load(file){
 const exported={};
 const compiled=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}});
 new Function("exports","require",compiled.outputText)(exported, name=>{
  if(name==="./public-presence-pages.json")return require("../lib/public-presence-pages.json");
  return require(name);
 });
 return exported;
}
const {presencePage}=load("lib/presence-pages.ts");
const {approximateRegion}=load("lib/presence-region.ts");
const {summarizeLivePages,liveMapPoint,rowsForMap}=load("lib/live-pages.ts");

test("every standalone public campaign and payment page has an entry pulse",()=>{
 for(const page of fs.readdirSync("public").filter(name=>name.endsWith(".html"))){
  const route="/"+page;
  assert.equal(presencePage(route+"?token=private#seat"),route);
  assert.ok(fs.readFileSync("public/"+page,"utf8").includes('data-presence-page="'+route+'"'));
 }
 assert.equal(presencePage("/show/artist-name?campaign=a"),"/show/[id]");
 assert.equal(presencePage("/ve?ticket=private"),"/ve");
 assert.equal(presencePage("/admin"),"");
 assert.equal(presencePage("/unknown/private-id"),"");
});
test("only anonymous coarse locations and real coordinates are mapped",()=>{
 const headers=new Headers({"x-vercel-ip-country":"VN","x-vercel-ip-city":"H%C3%A0%20N%E1%BB%99i","x-vercel-ip-latitude":"21.0278","x-vercel-ip-longitude":"105.8342"});
 assert.equal(approximateRegion(headers,false),null);
 const area=approximateRegion(headers,true);
 assert.equal(area.city,"Hà Nội");assert.equal(area.latitude,21);
 assert.equal(approximateRegion(new Headers(),true),null);
 assert.equal(liveMapPoint({...area,longitude:null}),null);
 const pos=liveMapPoint({...area,longitude:111.606111,latitude:16.535556});
 assert.ok(Math.abs(pos.x-642.877)<.01&&Math.abs(pos.y-197.201)<.01);
});
test("unknown locations, booking stages, and gift tickets reconcile with the website total",()=>{
 const rows=[
  {page:"/minh-vuong-giai-dieu.html",label:"Vé 99k",stage:"viewing",sessions:2,region:null},
  {page:"/minh-vuong-giai-dieu.html",label:"Vé 99k",stage:"selecting",sessions:1,region:{country:"VN",city:"Sa Pa",region:"02"}},
  {page:"/thanh-toan.html",label:"Thanh toán",stage:"payment",sessions:1,region:null},
 ];
 const result=summarizeLivePages(rows);
 assert.equal(result.total,4);
 assert.equal(summarizeLivePages(rowsForMap(rows,"world")).total,4);
 assert.equal(summarizeLivePages(rowsForMap(rows,"vietnam")).total,1);
 assert.equal(rowsForMap(rows,"world")[1].region.city,"");
 assert.deepEqual(result.pages.map(p=>[p.label,p.total]),[["Vé 99k",3],["Thanh toán",1]]);
 assert.equal(result.areas.find(a=>!a.region).sessions,3);
});
test("opening a gift link directly and navigating to payment use one session and omit URL secrets",async()=>{
 const values=new Map(),requests=[];
 const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 const browser=new EventTarget();browser.setInterval=()=>1;browser.clearInterval=()=>{};
 const doc=new EventTarget();doc.visibilityState="visible";
 const code=fs.readFileSync("public/visitor-presence.mjs","utf8").replace("export function","function");
 const start=vm.runInNewContext(code+";startVisitorPresence",{window:browser,document:doc,sessionStorage:storage,crypto:globalThis.crypto,fetch:async(url,options)=>requests.push(JSON.parse(options.body))});
 let stage="viewing";
 const end=start(()=>({page:"/minh-vuong-giai-dieu.html",stage,showId:"minh-vuong-0512"}));
 stage="selecting";browser.dispatchEvent(new Event("extra:visitor-stage"));
 end();start(()=>({page:"/thanh-toan.html",stage:"payment",showId:"site"}))();
 assert.deepEqual(requests.map(r=>r.stage),["viewing","selecting","payment"]);
 assert.equal(new Set(requests.map(r=>r.sessionId)).size,1);
 assert.ok(requests.every(r=>r.allowRegion===false));
});
