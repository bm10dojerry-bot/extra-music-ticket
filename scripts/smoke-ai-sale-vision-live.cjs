"use strict";
const fs=require("node:fs"),ts=require("typescript"),assert=require("node:assert/strict"),sharp=require("sharp");
if(process.env.VERCEL_ENV!=="preview"){console.error("[VISION SMOKE] Requires preview");process.exit(1);}
function load(file,mocks={}){
 const src=fs.readFileSync(file,"utf8"),code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const mod={exports:{}};
 new Function("require","module","exports",code)(id=>Object.hasOwn(mocks,id)?mocks[id]:require(id),mod,mod.exports);
 return mod.exports;
}
const policy=load("lib/ai-sales-policy.ts"),venues=load("lib/venues.ts"),maps=load("lib/seat-map-image.ts",{"./venues":venues});
const unused=()=>{throw Error("External customer integration forbidden during smoke test");};
const image=load("lib/ai-sales-inbound-image.ts",{"server-only":{},"./messenger-show-signals":{metaImageURL:unused,signedImage:unused},"./facebook-messenger":{getMessengerGraphConfig:unused},"./ai-sales-policy":policy,"./seat-map-image":maps});
async function poster(){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="white"/><g font-family="sans-serif" text-anchor="middle" fill="black"><text x="600" y="140" font-size="55">LIVE MUSIC SHOW</text><text x="600" y="310" font-size="74">MINH VUONG</text><text x="600" y="420" font-size="74">SOLPA BAND</text><text x="600" y="560" font-size="72">05/12/2026</text></g></svg>';
 const result=await image.inspectBytes(await sharp(Buffer.from(svg)).png().toBuffer());
 assert.equal(result.kind,"poster");
 const normalized=String(result.showText||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
 assert.match(normalized,/MINH\s+VUONG/);assert.match(normalized,/SOLPA/);assert.match(normalized,/0?5\s*[/.\-]\s*12/);
 assert.equal(result.amount,null);assert.equal(result.reference,null);assert.equal(result.multipleShows,false);
 console.log("[VISION SMOKE] PASS synthetic concert poster, both artists and date");
}
async function receipt(){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="white"/><g font-family="sans-serif" text-anchor="middle" fill="black"><text x="600" y="110" font-size="55">TRANSFER RECEIPT - TEST ONLY</text><text x="600" y="300" font-size="70">450,000 VND</text><text x="600" y="430" font-size="45">Transfer reference</text><text x="600" y="540" font-size="60">EX0123456789ABCDEF</text></g></svg>';
 const result=await image.inspectBytes(await sharp(Buffer.from(svg)).png().toBuffer());
 assert.equal(result.kind,"transfer_receipt");assert.equal(result.amount,450000);assert.equal(result.reference,"EX0123456789ABCDEF");assert.equal(result.showText,null);
 console.log("[VISION SMOKE] PASS synthetic receipt; extraction only, no payment or customer operations");
}
function safeError(error){
 const stack=[error,error?.cause,error?.lastError,error?.cause?.cause].filter(Boolean);
 const status=stack.map(e=>e.statusCode??e.status).find(v=>Number.isInteger(v)&&v>=100&&v<=599);
 const name=String(error?.name||"Error");
 const known=/^[A-Za-z0-9_]{1,80}$/.test(name)?name:"Error";
 // Only emit predefined categories, no messages, headers, response bodies or credentials.
 const categories=[["schema",/schema|structured.output|response.format/i],["authentication",/unauthorized|authentication|credential|oidc|api.key/i],["image",/image|file.part|media.type/i],["provider",/provider|upstream|gateway/i],["quota",/quota|budget|rate.limit/i],["timeout",/timeout|abort/i],["token_limit",/max.output.tokens|max.completion.tokens|length/i]];
 const hints=categories.filter(([,pattern])=>stack.some(e=>pattern.test(String(e.message||"")+" "+String(e.responseBody||"")))).map(([label])=>label);
 return {name:known,status:status??null,hints};
}
async function run(label,fn){
 for(let attempt=1;attempt<=2;attempt++){
  try{await fn();return true;}catch(error){
   const diag=safeError(error);console.error("[VISION SMOKE] FAILED "+label+" attempt="+attempt,JSON.stringify(diag));
   if(attempt===2||!((diag.status>=500&&diag.status<=599)||diag.name==="GatewayInternalServerError"))return false;
   await new Promise(resolve=>setTimeout(resolve,2000));
  }
 }
 return false;
}
(async()=>{const p=await run("poster",poster),r=await run("receipt",receipt);if(p&&r)console.log("[VISION SMOKE] ALL 2 LIVE VISION CASES PASSED");else process.exitCode=1;})().catch(error=>{console.error("[VISION SMOKE] FAILED",JSON.stringify(safeError(error)));process.exitCode=1;});
