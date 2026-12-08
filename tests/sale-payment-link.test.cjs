const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const {createHmac}=require('node:crypto');

function load(file,mocks={}){
  const output=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const mod={exports:{}};
  const localRequire=name=>name==='server-only'?{}:Object.prototype.hasOwnProperty.call(mocks,name)?mocks[name]:require(name);
  new Function('require','module','exports',output)(localRequire,mod,mod.exports);
  return mod.exports;
}

test('Sale payment links use a separate signed view and never expose order access tokens',async()=>{
  const code='EX0123456789ABCDEF',token='a'.repeat(48),now=Date.parse('2026-12-08T02:00:00Z');
  const initial={code,access_token:token,sale_staff_id:'synthetic-sale',show_id:'trinh-dinh-quang-1212',seats:['A01','A02','A03','C01'],amount_vnd:1197000,expires_at:'2026-12-08T02:15:00Z',status:'pending'};
  let row={...initial},reads=0;
  const helper=load('lib/sale-payment-link.ts',{'./staff-auth':{staffDb:async(request,init)=>{
    reads++;
    assert.equal(init,undefined);
    assert.match(request,/sale_staff_id=not\.is\.null/);
    assert.doesNotMatch(request,/buyer_|email|phone/);
    return row?[row]:[];
  }}});
  const url=new URL(helper.salePaymentLink(code,token));
  assert.equal(url.origin,'https://iextra.net');
  assert.equal(url.pathname,'/thanh-toan-sale.html');
  assert.equal(url.search,'');
  assert.ok(!url.href.includes(token));
  const key=url.hash.slice(1).split('.')[1];
  assert.equal(key,createHmac('sha256',token).update('sale-payment-view:v1:'+code).digest('hex'));
  const result=await helper.readSalePaymentView(code,key,now);
  assert.deepEqual(result,{code,showId:initial.show_id,seats:initial.seats,amount:1197000,expiresAt:initial.expires_at,status:'pending'});
  assert.doesNotMatch(JSON.stringify(result),/access_token|sale_staff_id|buyer_|email|phone/);
  assert.equal((await helper.readSalePaymentView(code,key,Date.parse(initial.expires_at))).status,'expired');
  row={...initial,status:'paid'};
  assert.equal((await helper.readSalePaymentView(code,key,now+86400000)).status,'paid');
  row={...initial,sale_staff_id:null};assert.equal(await helper.readSalePaymentView(code,key,now),null);
  row={...initial,access_token:'b'.repeat(48)};assert.equal(await helper.readSalePaymentView(code,key,now),null);
  row={...initial};
  const messengerKey=createHmac('sha256',token).update('messenger-payment-view:v1:'+code).digest('hex');
  assert.equal(await helper.readSalePaymentView(code,messengerKey,now),null);
  assert.equal(await helper.readSalePaymentView(code,'0'.repeat(64),now),null);
  const before=reads;
  for(const [badCode,badKey] of [['bad',key],[code,'short'],[code+'%26x=1',key],[code,token]])assert.equal(await helper.readSalePaymentView(badCode,badKey,now),null);
  assert.equal(reads,before);
  for(const patch of [{amount_vnd:0},{amount_vnd:-1},{expires_at:'invalid'},{seats:[]},{access_token:'bad'}]){
    row={...initial,...patch};assert.equal(await helper.readSalePaymentView(code,key,now),null);
  }
  assert.throws(()=>helper.salePaymentLink('invalid',token));
});

test('Sale payment API keeps stored amount and hides bank QR after expiry or payment',async()=>{
  const envKeys=['SEPAY_BANK_ACCOUNT','SEPAY_BANK_CODE','SEPAY_ACCOUNT_NAME','SEPAY_CHECKOUT_ENABLED'];
  const old=Object.fromEntries(envKeys.map(key=>[key,process.env[key]]));
  Object.assign(process.env,{SEPAY_BANK_ACCOUNT:'0000000000',SEPAY_BANK_CODE:'ACB',SEPAY_ACCOUNT_NAME:'SYNTHETIC TEST',SEPAY_CHECKOUT_ENABLED:'true'});
  let current={code:'EX0123456789ABCDEF',showId:'trinh-dinh-quang-1212',seats:['A01','A02'],amount:598500,expiresAt:'2026-12-08T02:15:00Z',status:'pending'};
  const api=load('app/api/payments/sale/route.ts',{'../../../../lib/sale-payment-link':{readSalePaymentView:async()=>current}});
  const request=data=>new Request('https://iextra.net/api/payments/sale',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  try{
    let response=await api.POST(request({code:current.code,key:'a'.repeat(64),amount:1,seats:['Z99']}));
    let data=await response.json();
    assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/private.*no-store/);
    assert.equal(response.headers.get('referrer-policy'),'no-referrer');
    assert.equal(data.amount,598500);assert.deepEqual(data.seats,['A01','A02']);
    assert.equal(new URL(data.payment.qr).searchParams.get('amount'),'598500');
    assert.equal(new URL(data.payment.qr).searchParams.get('addInfo'),current.code);
    response=await api.POST(request({code:current.code,key:'a'.repeat(64),details:false}));
    assert.equal('payment' in await response.json(),false);
    for(const status of ['expired','paid','review']){
      current={...current,status};response=await api.POST(request({code:current.code,key:'a'.repeat(64)}));
      data=await response.json();assert.equal(data.status,status);assert.equal('payment' in data,false);
    }
    current=null;assert.equal((await api.POST(request({code:'EX0123456789ABCDEF',key:'a'.repeat(64)}))).status,404);
    assert.equal((await api.POST(request({key:'a'.repeat(64)}))).status,400);
  }finally{for(const key of envKeys){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}}
});

test('Payment page reads order details and does not permit changing price or seat selection',()=>{
  const html=fs.readFileSync('public/thanh-toan-sale.html','utf8');
  assert.match(html,/\/api\/payments\/sale/);
  assert.match(html,/referrer.*no-referrer/);
  assert.match(html,/noindex,nofollow/);
  assert.match(html,/data\.seats\.length/);
  assert.doesNotMatch(html,/\/api\/payments\/sepay\/create|access_token|innerHTML|localStorage|sessionStorage/);
});
