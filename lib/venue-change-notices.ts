import "server-only";
import {staffDb} from "./staff-auth";
import {venues} from "./venues";

type Notice={id:number;order_code:string;recipient:string;venue_id:string;show_id:string;artist:string;show_date:string;show_time:string;seats:string[];attempts:number};

export async function deliverVenueChanges(){
 const key=process.env.RESEND_API_KEY,from=process.env.TICKET_FROM_EMAIL;
 if(!key||!from)return;
 const open="&sent_at=is.null&superseded_at=is.null";
 const due=await staffDb("extra_venue_change_notices?select=id,attempts"+open+"&order=retry_at,id&limit=15&retry_at=lte."+new Date().toISOString()) as Pick<Notice,"id"|"attempts">[];
 for(const item of due){
  const path="extra_venue_change_notices?id=eq."+item.id;
  const retryAt=new Date(Date.now()+Math.min(60,2**Math.min(item.attempts+1,6))*60000).toISOString();
  const rows=await staffDb(path+open+"&attempts=eq."+item.attempts,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({attempts:item.attempts+1,retry_at:retryAt})}) as Notice[];
  const n=rows[0];if(!n)continue;
  const venue=venues.find(v=>v.id===n.venue_id);if(!venue)continue;
  const date=n.show_date.split("-").reverse().join("/");
  const text=["Kính gửi quý khách,","+1 Extra Music Show xin cập nhật địa điểm đêm nhạc "+n.artist+" ngày "+date+".",
   "Địa điểm biểu diễn: "+venue.name,"Địa chỉ: "+venue.address,"Giờ diễn: "+n.show_time.slice(0,5),
   "Đơn "+n.order_code+" · Ghế "+n.seats.join(", ")+". Quý khách dùng mã QR đã nhận để vào cổng.",
   "Trang show: https://iextra.net/show/"+encodeURIComponent(n.show_id),
   "Chỉ đường: https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(venue.name+" "+venue.address),
   "Hẹn gặp quý khách tại "+venue.name+"!","+1 Extra Music Show"].join("\n\n");
  try{
   const res=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"extra-venue-change-"+n.id},body:JSON.stringify({from,to:[n.recipient],subject:"Cập nhật địa điểm · "+n.artist+" · "+date,text}),signal:AbortSignal.timeout(10000)});
   if(!res.ok){console.warn("[venue-change] Email deferred",n.id,res.status);continue}
   const receipt=await res.json() as {id:string};
   if(receipt.id)await staffDb(path,{method:"PATCH",body:JSON.stringify({sent_at:new Date().toISOString(),provider_id:receipt.id})});
  }catch{console.warn("[venue-change] Retry scheduled",n.id)}
 }
}
