import type {Seat,VenueId} from "./venues";
export type PublicTier="A"|"B"|"C"|"D";
export type ViewDirection="center"|"right"|"left";
export const publicTierNames:Record<PublicTier,string>={A:"Chạm Sao",B:"Mộng Mơ",C:"Ngân Vang",D:"Giai Điệu"};
export const publicTiers:PublicTier[]=["A","B","C","D"];
export const directionOrder:ViewDirection[]=["center","right","left"];
export const directionLabels:Record<ViewDirection,string>={center:"Hướng nhìn thẳng trực diện sân khấu",right:"Hướng nhìn bên phải sân khấu",left:"Hướng nhìn bên trái sân khấu"};
export type PublicInventory={soldSeats:string[];heldSeats:string[];blockedSeats?:string[];soldOut:boolean};
export type PublicPrices=Record<PublicTier,number|null>;
export function viewGroups(row:Seat[],venue:VenueId):Record<ViewDirection,Seat[]>{
 const axis=(s:Seat)=>(venue==="ccc"||venue==="the-bell")?s.y:s.x;
 const ordered=[...row].sort((a,b)=>axis(a)-axis(b)||a.number-b.number);
 const centerCount=Math.min(20,ordered.length);
 const first=Math.floor((ordered.length-centerCount)/2);
 return {center:ordered.slice(first,first+centerCount),right:ordered.slice(first+centerCount),left:ordered.slice(0,first)};
}
export function publicRows(seats:Seat[],tier:PublicTier):string[]{return [...new Set(seats.filter(s=>s.zone===tier).map(s=>s.row))].sort()}
export function seatStatus(s:Seat,inventory:PublicInventory|null|undefined,prices:PublicPrices|undefined,open:boolean):"free"|"sold"|"held"|"blocked"|"unavailable"{
 if(!inventory)return "unavailable";
 if(inventory.soldSeats.includes(s.id))return "sold";
 if(inventory.heldSeats.includes(s.id))return "held";
 if(inventory.blockedSeats?.includes(s.id))return "blocked";
 if(!open||inventory.soldOut||!prices?.[s.zone as PublicTier]||prices[s.zone as PublicTier]!<=0)return "unavailable";
 return "free";
}
export function selectionAvailable(chosen:string[],seats:Seat[],inventory:PublicInventory|null|undefined,prices:PublicPrices|undefined,open:boolean):boolean{
 if(!chosen.length||!inventory||!open||inventory.soldOut)return false;
 const byId=new Map(seats.map(s=>[s.id,s]));
 return chosen.every(id=>{const s=byId.get(id);return Boolean(s&&seatStatus(s,inventory,prices,open)==="free")});
}
