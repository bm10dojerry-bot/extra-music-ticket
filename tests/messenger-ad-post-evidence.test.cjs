const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript");
const originalFetch=global.fetch;
test.afterEach(()=>{global.fetch=originalFetch;});
const page="123456789012345",post="222222222222222",one="trinh-dinh-quang-1212",two="khac-viet-2612",shows=[{id:one},{id:two}];
function compile(file,mocks){
  const code=ts.transpileModule(fs.readFileSync("lib/"+file+".ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const module={exports:{}};
  new Function("require","module","exports",code)(name=>{assert.ok(Object.hasOwn(mocks,name),name);return mocks[name];},module,module.exports);
  return module.exports;
}
const norm=compile("ai-sales-timeout-policy",{}).norm;
function run({body={},credentials={pageId:page,pageToken:"fixture-only",apiVersion:"v24.0"},match=()=>({id:null,ambiguous:false}),status=200,pageId=page,postId=post}={}){
  const requests=[];
  global.fetch=async(url,init)=>{requests.push({url,init});return Response.json({id:page+"_"+post,from:{id:page},...body},{status});};
  const {readAdPostEvidence}=compile("messenger-ad-post-evidence",{"server-only":{},"./ai-sales-timeout-policy":{norm},"./facebook-messenger":{getMessengerGraphConfig:async()=>credentials}});
  return {requests,result:readAdPostEvidence(pageId,postId,shows,match)};
}

test("fetches only the exact matched Page post with a scoped grant and a finite deadline",async()=>{
  const h=run({body:{message:"Đặt vé https://iextra.net/show/"+one+"?utm_source=facebook."}});
  assert.deepEqual(await h.result,{id:one,ambiguous:false});
  const [{url,init}]=h.requests;
  assert.equal(url.origin,"https://graph.facebook.com");
  assert.equal(url.pathname,"/v24.0/"+page+"_"+post);
  assert.equal(url.searchParams.has("access_token"),false);
  assert.equal(init.headers.Authorization,"Bearer fixture-only");
  assert.equal(init.method,"GET");assert.equal(init.redirect,"error");assert.ok(init.signal);
});

test("matches catalog evidence in the verified publisher message or nested destination",async()=>{
  const match=text=>({id:text.includes("Khắc Việt")?two:null,ambiguous:false});
  assert.deepEqual(await run({body:{message:"Đêm Khắc Việt"},match}).result,{id:two,ambiguous:false});
  const a={data:[{subattachments:{data:[{unshimmed_url:"https://www.iextra.net/show/"+one}]}}]};
  assert.deepEqual(await run({body:{attachments:a}}).result,{id:one,ambiguous:false});
  assert.deepEqual(await run({body:{message:"https://iextra.net.evil.test/show/"+one}}).result,{id:null,ambiguous:false});
});

test("conflicting, multi-show, ended or partially paginated posts cannot suggest one show",async()=>{
  const link="https://iextra.net/show/"+one,match=()=>({id:two,ambiguous:false});
  for(const opts of [{body:{message:link},match},{body:{message:link+" https://iextra.net/show/old-show"}},
    {body:{message:"Lịch biểu diễn tháng 12 "+link}},{body:{message:"https://iextra.net/show/ended-show"}},
    {body:{attachments:{data:[{url:link}],paging:{next:"unused"}}}},
    {match:()=>({id:null,ambiguous:true})}])assert.deepEqual(await run(opts).result,{id:null,ambiguous:true});
});

test("unavailable grants, forged post identities and read errors cannot become ad evidence",async()=>{
  for(const opts of [{credentials:null},{credentials:{pageId:"777777",pageToken:"other",apiVersion:"v24.0"}},{postId:page+"_"+post},{pageId:"invalid"}]){
    const h=run(opts);assert.deepEqual(await h.result,{id:null,ambiguous:false});assert.equal(h.requests.length,0);
  }
  for(const opts of [{body:{id:"777777_"+post,message:"https://iextra.net/show/"+one}},{body:{from:{id:"777777"},message:"https://iextra.net/show/"+one}},{status:403},{body:{error:{code:190}}}]){
    assert.deepEqual(await run(opts).result,{id:null,ambiguous:false});
  }
});
