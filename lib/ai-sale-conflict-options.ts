import {rankSeatGroups} from "./v2-seat-guidance";
import {getAiSeatSnapshot,type AiSeatZone} from "./ai-sales-checkout";
export async function conflictOptions(showId:string,requested:string[]):Promise<string>{
  const fallback="Ghế mình chọn vừa có người lấy. Em cần kiểm tra lại vị trí khác cùng hạng.";
  try{
    const {show,seats,taken}=await getAiSeatSnapshot(showId);
    const zones=new Set(requested.map(id=>seats.find(seat=>seat.id===id)?.zone));
    if(zones.size!==1)return fallback;
    const zone=Array.from(zones)[0] as AiSeatZone;
    if(!zone)return fallback;
    const options=rankSeatGroups(show.venueId,seats,seats.filter(s=>!taken.has(s.id)),show.prices,requested.length,zone);
    if(!options.length)return "Nhóm ghế vừa chọn đã hết. Hiện chưa còn cụm liền nhau cùng hạng đủ cho nhóm mình. Mình muốn xem hạng khác không ạ?";
    return "Ghế vừa chọn đã có người lấy. Cùng hạng hiện còn "+options.slice(0,2).map(o=>o.ids.join(", ")).join(" hoặc ")+". Mình muốn chọn cụm nào ạ?";
  }catch{return fallback;}
}
