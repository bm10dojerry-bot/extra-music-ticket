// Read-only reconciliation for daily owner reports. Online orders are authoritative
// for their own codes. ticket_sales is a separate source for verified offline sales.
type ReadDb=(path:string)=>Promise<unknown>;
type CommissionLine={seat?:string;netAmount?:number};
type OrderRow={id:string;code:string;show_id:string;status:string;paid_at:string;amount_vnd:number|string;seats:string[];is_vip_invitation:boolean|null;commission_lines:CommissionLine[]|null};
type LegacyRow={id:string;order_code:string;show_id:string|null;event_name:string;venue_name:string;paid_at:string;payment_verified:boolean;amount_vnd:number|string;seats:string[];commission_lines:CommissionLine[]|null};
type ShowRow={id:string;artist:string;title:string};
export type DailyTotals={orders:number;paidTickets:number;gifts:number;invitations:number;unclassified:number;amount:number};
export type DailySummary={total:DailyTotals;rows:(DailyTotals&{name:string})[]};
const empty=():DailyTotals=>({orders:0,paidTickets:0,gifts:0,invitations:0,unclassified:0,amount:0});
const pageSize=500;
async function pages<T>(db:ReadDb,path:string):Promise<T[]>{
 const all:T[]=[];
 for(let offset=0;;offset+=pageSize){
  const rows=await db(path+"&order=id.asc&limit="+pageSize+"&offset="+offset);
  if(!Array.isArray(rows))throw Error("Invalid daily report query response");
  all.push(...rows as T[]);
  if(rows.length<pageSize)return all;
 }
}
function add(target:DailyTotals,value:DailyTotals){
 target.orders+=value.orders;target.paidTickets+=value.paidTickets;target.gifts+=value.gifts;
 target.invitations+=value.invitations;target.unclassified+=value.unclassified;target.amount+=value.amount;
 if(!Number.isSafeInteger(target.amount))throw Error("Daily report amount out of range");
}
function counts(seats:string[],rawAmount:number|string,lines:CommissionLine[]|null,invitation:boolean,legacy:boolean):DailyTotals{
 const amount=Number(rawAmount);
 if(!Number.isSafeInteger(amount)||amount<0||!Array.isArray(seats)||seats.some(s=>typeof s!=="string"||!s)||new Set(seats).size!==seats.length)throw Error("Invalid daily report sale");
 const result=empty();
 if(invitation){
  if(amount!==0)throw Error("Non-zero invitation requires review");
  result.invitations=seats.length;
  return result;
 }
 result.amount=amount;result.orders=amount>0?1:0;
 if(legacy&&amount>0&&(!lines||lines.length===0)){
  // A verified offline sale without a per-seat promotion breakdown.
  result.paidTickets=seats.length;return result;
 }
 const bySeat=new Map<string,number>();
 if(Array.isArray(lines))for(const line of lines){
  if(line&&typeof line.seat==="string"&&typeof line.netAmount==="number"&&Number.isSafeInteger(line.netAmount)&&line.netAmount>=0){
   if(bySeat.has(line.seat))throw Error("Duplicate commission seat");
   bySeat.set(line.seat,line.netAmount);
  }
 }
 for(const seat of seats){
  const net=bySeat.get(seat);
  if(net===0)result.gifts++;
  else if(net!==undefined&&net>0&&amount>0)result.paidTickets++;
  else result.unclassified++;
 }
 return result;
}
export async function loadDailySummary(db:ReadDb,start:string,end:string):Promise<DailySummary>{
 const range="&paid_at=gte."+encodeURIComponent(start)+"&paid_at=lt."+encodeURIComponent(end);
 const [online,offline,shows]=await Promise.all([
  pages<OrderRow>(db,"extra_payment_orders?status=eq.paid&select=id,code,show_id,status,paid_at,amount_vnd,seats,is_vip_invitation,commission_lines"+range),
  pages<LegacyRow>(db,"ticket_sales?payment_verified=eq.true&select=id,order_code,show_id,event_name,venue_name,paid_at,payment_verified,amount_vnd,seats,commission_lines"+range),
  pages<ShowRow>(db,"managed_shows?select=id,artist,title")
 ]);
 const showNames=new Map(shows.map(s=>[s.id,s.artist||s.title||s.id]));
 // Check the entire online order namespace for offline codes, even outside the
 // reporting range or in non-paid states, to avoid counting stale mirrored rows.
 const offlineCodes=[...new Set(offline.map(s=>s.order_code).filter(Boolean))];
 const onlineCodes=new Set(online.map(o=>o.code));
 for(let i=0;i<offlineCodes.length;i+=50){
  const inFilter=encodeURIComponent("("+offlineCodes.slice(i,i+50).map(c=>JSON.stringify(c)).join(",")+")");
  const matches=await pages<{code:string}>(db,"extra_payment_orders?select=code&code=in."+inFilter);
  for(const item of matches)onlineCodes.add(item.code);
 }
 const total=empty(),byShow=new Map<string,DailyTotals&{name:string}>(),seen=new Set<string>();
 function collect(code:string,key:string,name:string,value:DailyTotals){
  if(!code)throw Error("Missing sale code");
  if(seen.has(code))throw Error("Duplicate confirmed sale code");
  seen.add(code);
  let row=byShow.get(key);
  if(!row){row={name,...empty()};byShow.set(key,row);}
  add(row,value);add(total,value);
 }
 for(const o of online){
  const t=Date.parse(o.paid_at);
  if(o.status!=="paid"||!Number.isFinite(t)||t<Date.parse(start)||t>=Date.parse(end))throw Error("Out-of-range online order");
  collect(o.code,o.show_id,showNames.get(o.show_id)||o.show_id,counts(o.seats,o.amount_vnd,o.commission_lines,o.is_vip_invitation===true,false));
 }
 for(const s of offline){
  if(onlineCodes.has(s.order_code))continue;
  const t=Date.parse(s.paid_at);
  if(s.payment_verified!==true||!Number.isFinite(t)||t<Date.parse(start)||t>=Date.parse(end))throw Error("Out-of-range offline sale");
  const name=(s.show_id&&showNames.get(s.show_id))||s.event_name||s.show_id||"Show chưa xác định";
  collect(s.order_code,s.show_id||"offline:"+s.event_name+":"+s.venue_name,name,counts(s.seats,s.amount_vnd,s.commission_lines,false,true));
 }
 return {total,rows:[...byShow.values()]};
}
