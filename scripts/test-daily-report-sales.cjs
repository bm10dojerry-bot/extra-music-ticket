const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const Module=require("node:module");
const filename=path.resolve(__dirname,"../lib/daily-report-sales.ts");
const source=fs.readFileSync(filename,"utf8");
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const mod=new Module(filename,module);mod.filename=filename;mod.paths=module.paths;mod._compile(compiled,filename);
const {loadDailySummary}=mod.exports;
const start="2026-12-05T17:00:00.000Z",end="2026-12-06T05:40:00.000Z",paid_at="2026-12-06T04:00:00+00:00";
function mock({online=[],offline=[],shows=[],existing=[]}={}){
 return async raw=>{
  const u=new URL(raw,"https://test.invalid/");
  const offset=Number(u.searchParams.get("offset")||0),limit=Number(u.searchParams.get("limit")||500);
  let rows;
  if(u.pathname==="/extra_payment_orders"){
   if(u.searchParams.has("code")){
    const codes=JSON.parse("["+u.searchParams.get("code").slice(4,-1)+"]");
    rows=existing.filter(x=>codes.includes(x.code));
   }else{assert.equal(u.searchParams.get("status"),"eq.paid");rows=online;}
  }else if(u.pathname==="/ticket_sales"){assert.equal(u.searchParams.get("payment_verified"),"eq.true");rows=offline;}
  else if(u.pathname==="/managed_shows")rows=shows;
  else throw Error("Unexpected test query "+raw);
  return rows.slice(offset,offset+limit);
 };
}
const order=(code,seats,amount,lines,extra={})=>({id:code,code,show_id:"show-a",status:"paid",paid_at,amount_vnd:amount,seats,commission_lines:lines,is_vip_invitation:false,...extra});
const sale=(code,seats,amount,extra={})=>({id:code,order_code:code,show_id:"show-a",event_name:"Artist",venue_name:"Venue",paid_at,payment_verified:true,seats,amount_vnd:amount,commission_lines:null,...extra});
test("paid online plus verified offline; no mirrored or expired double-count; gifts and invitations separate",async()=>{
 const online=[order("A",["A1","A2","A3"],200,[{seat:"A1",netAmount:100},{seat:"A2",netAmount:100},{seat:"A3",netAmount:0}]),order("G",["B1"],0,null,{is_vip_invitation:true})];
 const offline=[sale("A",["A1","A2","A3"],200),sale("OLD-EXPIRED",["C1"],100),sale("CASH",Array.from({length:150},(_,i)=>"C"+i),60000000)];
 const result=await loadDailySummary(mock({online,offline,existing:[{code:"A"},{code:"OLD-EXPIRED"}],shows:[{id:"show-a",artist:"Artist",title:"Title"}]}),start,end);
 assert.deepEqual(result.total,{orders:2,paidTickets:152,gifts:1,invitations:1,unclassified:0,amount:60000200});
 assert.equal(result.rows.length,1);
});
test("missing online commission details remain unclassified rather than fabricated",async()=>{
 const r=await loadDailySummary(mock({online:[order("B",["B1"],399000,null)]}),start,end);
 assert.equal(r.total.paidTickets,0);assert.equal(r.total.unclassified,1);assert.equal(r.total.amount,399000);
});
test("pagination does not lose records above 500",async()=>{
 const online=Array.from({length:501},(_,i)=>order("O"+i,["A1"],100,[{seat:"A1",netAmount:100}]));
 const r=await loadDailySummary(mock({online}),start,end);
 assert.equal(r.total.orders,501);assert.equal(r.total.amount,50100);
});
test("defensive validation rejects non-paid online order",async()=>{
 await assert.rejects(loadDailySummary(mock({online:[order("BAD",["A1"],100,null,{status:"expired"})]}),start,end),/Out-of-range online order/);
});
test("duplicate confirmed code is rejected instead of counted twice",async()=>{
 const a=order("DUP",["A1"],100,[{seat:"A1",netAmount:100}]);
 await assert.rejects(loadDailySummary(mock({online:[a,a]}),start,end),/Duplicate confirmed sale code/);
});
test("empty day returns valid zero summary",async()=>{
 const r=await loadDailySummary(mock(),start,end);
 assert.deepEqual(r,{total:{orders:0,paidTickets:0,gifts:0,invitations:0,unclassified:0,amount:0},rows:[]});
});
