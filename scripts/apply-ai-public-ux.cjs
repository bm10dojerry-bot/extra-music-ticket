"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),ts=require("typescript");
const patch=(file,changes)=>{let s=fs.readFileSync(file,"utf8");for(const [a,b] of changes){assert.equal(s.split(a).length,2,"AI public UX patch anchor: "+file+" "+a.slice(0,90));s=s.replace(a,()=>b)}assert.equal(ts.createSourceFile(file,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS).parseDiagnostics.length,0,file);fs.writeFileSync(file,s)};
patch("lib/poster-offers.ts",[
 ["export const posterChildren", 'export function aiTierName(showId:string,zone:string){const names:Record<string,string>={A:"Chạm Sao",B:"Mộng Mơ",C:"Ngân Vang",D:"Giai Điệu"};return names[zone]?names[zone]+" · "+tierName(showId,zone):tierName(showId,zone)}\nexport const posterChildren'],
 ['return text.replace(/\\bvip\\b/gi,"hạng vé B")', 'return text.replace(/(?<![\\p{L}\\p{N}])(?:chạm sao|cham sao)(?![\\p{L}\\p{N}])/giu,"hạng vé A").replace(/(?<![\\p{L}\\p{N}])(?:mộng mơ|mong mo)(?![\\p{L}\\p{N}])/giu,"hạng vé B").replace(/(?<![\\p{L}\\p{N}])(?:ngân vang|ngan vang)(?![\\p{L}\\p{N}])/giu,"hạng vé C").replace(/(?<![\\p{L}\\p{N}])(?:giai điệu|giai dieu)(?![\\p{L}\\p{N}])/giu,"hạng vé D").replace(/\\bvip\\b/gi,"hạng vé B")'],
 ["Với đúng những show này, A là Hạng A, B là VIP, C là Standard 1, D là Standard 2.","Với đúng những show này, A là Hạng A, B là VIP, C là Standard 1, D là Standard 2. Tên giao diện mới tương ứng A Chạm Sao, B Mộng Mơ, C Ngân Vang, D Giai Điệu; giữ nguyên mã hạng và giá theo hệ thống."]
]);
patch("lib/ai-sales-consultation.ts",[
 ['posterAdvice,tierName}', 'posterAdvice,aiTierName}'],
 ['tierName(show.id,tier)+','aiTierName(show.id,tier)+'],
 ['"Nhớ show, số người, hạng, ngân sách và hướng nhìn.', '"Website mới chọn hạng, chọn hàng, chọn hướng nhìn chính diện trước rồi bên phải và bên trái, chọn mã ghế; sơ đồ bên dưới chỉ kiểm tra vị trí. Không bảo khách bấm ghế trực tiếp trên sơ đồ. Hàng C không đồng nghĩa hạng C; kiểm tra dữ liệu ghế. Chỉ gắn link đúng show khi khách yêu cầu tự chọn trên web.",\n  "Nhớ show, số người, hạng, ngân sách và hướng nhìn.']
]);
patch("lib/extra-sale-text-script.ts",[
 ["Mình thích góc nhìn bên trái, bên phải hay chính diện trung tâm sân khấu ạ?","Mình thích góc nhìn chính diện, bên phải hay bên trái sân khấu ạ?"]
]);
patch("lib/ai-sales-seat-advisor.ts",[
 ['hasPoster,tierName}', 'hasPoster,aiTierName}'],
 ['z=>tierName(show.id,z)','z=>aiTierName(show.id,z)']
]);
patch("lib/ai-sales-24.ts",[
 ['import {tierName} from "./poster-offers";','import {aiTierName} from "./poster-offers";\nimport {viewGroups,publicRows,type PublicTier} from "./public-seat-choice";'],
 ['tier:tierName(showId,seat.zone),price','tier:aiTierName(showId,seat.zone),price,view:([ "center","right","left"] as const).find(d=>viewGroups(fresh.seats.filter(s=>s.row===seat.row&&s.zone===seat.zone),fresh.show.venueId)[d].some(s=>s.id===id)),rowPosition:publicRows(fresh.seats,seat.zone as PublicTier).indexOf(seat.row)+1'],
 ['", ghế "+s.number+" · "+s.tier+" · "+','", ghế "+s.number+" · "+s.tier+" · hàng "+s.rowPosition+" trong hạng"+(s.view?" · "+({center:"chính diện",right:"bên phải",left:"bên trái"}[s.view]):"")+" · "+']
]);
patch("lib/ai-sales-quick-reply.ts",[
 ['import {tierName} from "./poster-offers";','import {aiTierName} from "./poster-offers";'],
 ['prices.map(z=>tierName(show.id,z)+','prices.map(z=>aiTierName(show.id,z)+']
]);
patch("lib/v2-seat-guidance.ts",[
 ["import type { Seat, VenueId } from './venues';","import type { Seat, VenueId } from './venues';\nimport {viewGroups} from './public-seat-choice';"],
 ["    for (let i = 0; i + quantity <= seats.length; i++) {","    const directions=new Map(Object.entries(viewGroups(seats,venue)).flatMap(([d,ss])=>ss.map(s=>[s.id,d as View] as const)));\n    for (let i = 0; i + quantity <= seats.length; i++) {"],
 ["      const side = (x: number): View => x < 38 ? 'left' : x > 62 ? 'right' : 'center';\n      if (side(lateral(first)) !== side(lateral(last))) continue;\n      const direction = side(lateral(first));","      const direction=directions.get(first.id);\n      if(!direction||group.some(s=>directions.get(s.id)!==direction))continue;"],
 ["(view === 'left' ? 25 : view === 'right' ? 75 : 50)","(direction === 'left' ? 25 : direction === 'right' ? 75 : 50)"],
 ["if (!existing || position < existing.position || (position === existing.position && offset < existing.offset))","if (!existing || (!view&&direction==='center'&&existing.view!=='center') || ((view||direction===existing.view||existing.view!=='center'&&direction!=='center')&&(position<existing.position||(position===existing.position&&offset<existing.offset))))"]
]);
patch("lib/ai-sales.ts",[
 ["sơ đồ ghế ở CCC Sa Pa hay sân khấu +1 Extra Lào Cai, hoặc show ca sĩ nào","sơ đồ ghế của show nào"]
]);
patch("lib/ai-sales-checkout.ts",[
 ['if(show.venueId==="laocai"){','if(show.venueId==="laocai"||show.venueId==="the-bell"){'],
 ['import "server-only";','import "server-only";\nimport {viewGroups,type ViewDirection} from "./public-seat-choice";'],
 ['  const free=seats.filter(seat=>{','  const directions=new Map<string,ViewDirection>();\n  for(const row of new Set(seats.map(s=>s.row)))for(const [d,ss] of Object.entries(viewGroups(seats.filter(s=>s.row===row),show.venueId)))for(const s of ss)directions.set(s.id,d as ViewDirection);\n  const free=seats.filter(seat=>{'],
 ['  const lateral=show.venueId==="ccc"?seat.y:seat.x;\n  const direction=lateral<38?"left":lateral>62?"right":"center";','  const direction=directions.get(seat.id);']
]);
