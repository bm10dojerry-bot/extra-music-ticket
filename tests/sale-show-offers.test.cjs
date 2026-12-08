"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
function load(file,mocks={}){
 const js=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const mod={exports:{}};
 new Function("require","exports","module",js)(key=>Object.hasOwn(mocks,key)?mocks[key]:require(key),mod.exports,mod);
 return mod.exports;
}
const policy=load("lib/sale-show-offers.ts");
const line=(id,zone="A",price=399000)=>({id,zone,price});
test("Sale show rules preserve exact purchase/gift counts and calculate approved totals",()=>{
 assert.equal(policy.SALE_OFFER_SHOW_ID,"trinh-dinh-quang-1212");
 for(const [code,paid,gifts,amount] of [["tdq_solo50",1,0,199500],["tdq_pair50",2,0,598500],["tdq_buy3gift1",3,1,1197000],["tdq_buy5gift2",5,2,1995000]]){
  const buys=Array.from({length:paid},(_,i)=>line("A"+(i+1))),free=Array.from({length:gifts},(_,i)=>line("A"+(i+paid+1)));
  assert.equal(policy.isSaleShowOffer(code),true);
  assert.equal(policy.saleShowOfferValidation(code,buys,free),null);
  assert.equal(policy.saleShowOfferAmount(code,buys),amount);
  assert.ok(policy.saleShowOfferValidation(code,buys.slice(1),free));
 }
 assert.equal(policy.isSaleShowOffer("buy5"),false);
 assert.equal(policy.isSaleShowOffer("__proto__"),false);
 assert.equal(policy.saleShowOfferAmount("tdq_pair50",[line("A1"),line("D1","D",199000)]),498500);
 assert.equal(policy.saleShowOfferAmount("tdq_pair50",[line("D1","D",199000),line("A1")]),498500);
 assert.equal(policy.saleShowOfferAmount("tdq_solo50",[line("A1","A",399001)]),199501);
});
test("5% Sale offer applies to exactly two seats without residency restriction",()=>{
 for(const count of [2]){
  const buys=Array.from({length:count},(_,i)=>line("A"+(i+1)));
  assert.equal(policy.saleShowOfferValidation("tdq_all5",buys,[]),null);
  assert.equal(policy.saleShowOfferAmount("tdq_all5",buys),Math.round(count*399000*0.95));
 }
 assert.ok(policy.saleShowOfferValidation("tdq_all5",[],[]));
 assert.ok(policy.saleShowOfferValidation("tdq_all5",[line("A1")],[]));
 assert.ok(policy.saleShowOfferValidation("tdq_all5",[line("A1"),line("A2"),line("A3")],[]));
 assert.ok(policy.saleShowOfferValidation("tdq_all5",Array.from({length:13},(_,i)=>line("A"+i)),[]));
 assert.ok(policy.saleShowOfferValidation("tdq_all5",[line("A1")],[line("A2")]));
});
test("solo tier restrictions, gift ordering, duplicate and child stacking guards",()=>{
 for(const zone of ["A","B","C"])assert.equal(policy.saleShowOfferValidation("tdq_solo50",[line(zone+"1",zone)],[]),null);
 assert.match(policy.saleShowOfferValidation("tdq_solo50",[line("D1","D")],[]),/Chạm Sao/);
 assert.equal(policy.saleShowOfferValidation("tdq_pair50",[line("D1","D"),line("D2","D")],[]),null);
 assert.ok(policy.saleShowOfferValidation("tdq_pair50",[line("A1"),line("A1")],[]));
 assert.ok(policy.saleShowOfferValidation("tdq_solo50",[line("A1")],[],["A1"]));
 const buys=[line("A1"),line("B1","B"),line("C1","C")];
 assert.equal(policy.saleShowOfferValidation("tdq_buy3gift1",buys,[line("D1","D")]),null);
 assert.ok(policy.saleShowOfferValidation("tdq_buy3gift1",buys,[line("B2","B")]));
 assert.ok(policy.saleShowOfferValidation("tdq_buy3gift1",buys,[line("C1","C")]));
 assert.ok(policy.saleShowOfferValidation("tdq_solo50",[line("A1","A",0)],[]));
 assert.throws(()=>policy.saleShowOfferAmount("tdq_pair50",[line("A1")]));
});
test("payment API enforces Sale/show/residency scope and reserves correct net amounts",async t=>{
 const saved={...process.env};
 Object.assign(process.env,{SEPAY_CHECKOUT_ENABLED:"true",SEPAY_BANK_ACCOUNT:"synthetic-account",SEPAY_BANK_CODE:"ACB",SEPAY_ACCOUNT_NAME:"Synthetic Test",SEPAY_WEBHOOK_KEY:"synthetic-webhook"});
 const {NextRequest}=require("next/server"),commission=load("lib/sale-commission.ts"),family=load("lib/show-family-policy.ts");
 const show={id:policy.SALE_OFFER_SHOW_ID,date:"2026-12-12",venue:"ccc",status:"announced",prices:{A:399000,B:349000,C:249000,D:199000}};
 const seats=Object.keys(show.prices).flatMap(zone=>Array.from({length:30},(_,i)=>({id:zone+String(i+1).padStart(2,"0"),zone})));
 let actor={id:"synthetic-sale",role:"sale",active:true};
 const writes=[];
 const db=async(path,init={})=>{
  if(path.startsWith("extra_tickets?"))return [];
  if(path.startsWith("venue_seat_rows?"))return [];
  if(path==="rpc/extra_reserve_order_with_commission"){
   const payload=JSON.parse(init.body);writes.push(payload);
   assert.equal(commission.validateSaleCommissionLines(payload.p_commission_lines,payload.p_seats,payload.p_amount),null);
   return [{order_code:payload.p_code,expires_at:"2026-12-08T05:00:00Z"}];
  }
  throw Error("Unexpected synthetic database access: "+path);
 };
 const prefix="../../../../../lib/";
 const route=load("app/api/payments/sepay/create/route.ts",{
  [prefix+"show-data"]:{loadShows:async()=>[show,{...show,id:"khac-viet-2612"}]},
  [prefix+"venues"]:{venues:[{id:"ccc"}],seatsFor:()=>seats},
  [prefix+"staff-auth"]:{staffDb:db,requireRole:async roles=>actor?.active&&roles.includes(actor.role)?actor:null},
  [prefix+"sale-commission"]:commission,
  [prefix+"minh-vuong-gift-policy"]:{MINH_VUONG_GIFT_OFFER:"minh-vuong-gift",MINH_VUONG_GIFT_MAX_SEATS:5,isMinhVuongGiftSeat:()=>false},
  [prefix+"poster-offers"]:{hasPoster:id=>[show.id,"khac-viet-2612"].includes(id)},
  [prefix+"show-family-policy"]:family,
  [prefix+"sale-show-offers"]:policy,
 });
 const request=patch=>new NextRequest("https://synthetic.invalid/api/payments/sepay/create",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({showId:show.id,seats:["A01"],giftSeats:[],promotion:"tdq_solo50",residentVerified:true,name:"Synthetic Customer",phone:"0000000000",email:"customer@example.invalid",...patch})});
 const call=patch=>route.POST(request(patch));
 try{
  await t.test("unauthenticated, admin and other roles cannot use new offers",async()=>{
   for(const role of [null,"admin","checkin","show_manager","accountant"]){actor=role?{id:"synthetic",role,active:true}:null;assert.equal((await call({})).status,403);}
   assert.equal(writes.length,0);
  });
  await t.test("wrong show, missing residency, child stacking and invalid combinations are rejected",async()=>{
   actor={id:"synthetic-sale",role:"sale",active:true};
   for(const patch of [{showId:"khac-viet-2612"},{residentVerified:false},{residentVerified:"true"},{residentVerified:null},{childSeats:["A01"]},{seats:["D01"]},{seats:["A01","A02"]},{promotion:"tdq_pair50",seats:["A01","A01"]},{promotion:"tdq_buy3gift1",seats:["A01","B01","C01"],giftSeats:["B02"]},{promotion:"tdq_buy3gift1",seats:["A01","A02","A03"],giftSeats:["A01"]},{promotion:"unknown"}])assert.equal((await call(patch)).status,400,JSON.stringify(patch));
   assert.equal(writes.length,0);
  });
  await t.test("new bundles reserve all seats, charge the server total and keep gifts at zero",async()=>{
   for(const [promotion,paid,gift,expected] of [["tdq_solo50",["A01"],[],199500],["tdq_pair50",["A01","D01"],[],498500],["tdq_buy3gift1",["A01","A02","A03"],["A04"],1197000],["tdq_buy5gift2",["A01","A02","A03","A04","A05"],["A06","A07"],1995000]]){
    const result=await call({promotion,seats:paid,giftSeats:gift,amount:1});assert.equal(result.status,200);
    const body=await result.json(),record=writes.at(-1);
    assert.equal(body.amount,expected);assert.equal(record.p_amount,expected);
    assert.deepEqual(record.p_seats,[...paid,...gift]);
    assert.equal(record.p_commission_lines.reduce((sum,line)=>sum+line.netAmount,0),expected);
    for(const id of gift)assert.equal(record.p_commission_lines.find(line=>line.seat===id).netAmount,0);
    assert.equal(new URL(body.qr).searchParams.get("amount"),String(expected));
   }
  });
  await t.test("public ordinary and existing group/couple offers stay unchanged",async()=>{
   actor=null;
   for(const [promotion,paid,gift,expected] of [["none",1,0,399000],["couple5",2,0,758100],["buy5",5,1,1995000],["buy10",10,2,3990000],["buy20",20,3,7980000]]){
    const ids=Array.from({length:paid+gift},(_,i)=>"A"+String(i+1).padStart(2,"0"));
    for(const showId of [show.id,"khac-viet-2612"]){
     const result=await call({showId,promotion,seats:ids.slice(0,paid),giftSeats:ids.slice(paid),residentVerified:false});
     assert.equal(result.status,200);assert.equal((await result.json()).amount,expected);
    }
   }
  });
 }finally{
  for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];
  Object.assign(process.env,saved);
 }
});
