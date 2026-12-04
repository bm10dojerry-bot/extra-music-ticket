import {NextResponse} from "next/server";
import {requireRole,staffDb} from "../../../../lib/staff-auth";
import {loadShows} from "../../../../lib/show-data";
import {presenceLabels,ticketPageLabels} from "../../../../lib/presence-pages";
import {offers} from "../../../../lib/poster-offers";
import type {LivePageRow} from "../../../../lib/live-pages";

export const dynamic="force-dynamic";
export async function GET(){
 if(!await requireRole(["admin","show_manager"]))return NextResponse.json({error:"Không có quyền"},{status:403});
 try{
  const [report,shows]=await Promise.all([staffDb("rpc/extra_live_page_report",{method:"POST",body:"{}"}),loadShows()]);
  const artists=new Map(shows.map(show=>[show.id,show.artist]));
  const rows=report.rows.map((row:LivePageRow & {showId:string; offer:string|null})=>{
   const page=row.page||"";
   const label=presenceLabels[page]||page||"Chưa xác định trang";
   const artist=artists.get(row.showId);
   const offer=row.offer&&row.offer!=="none"&&Object.prototype.hasOwnProperty.call(offers,row.offer)?offers[row.offer as keyof typeof offers].label:page==="/ve"&&row.offer?ticketPageLabels[row.offer]||"":"";
   const show=artist&&page!=="/minh-vuong-giai-dieu.html"?artist:"";
   return {page,label:[label,show,offer].filter(Boolean).join(" · "),region:row.region,stage:row.stage,sessions:row.sessions};
  });
  return NextResponse.json({checkedAt:report.checkedAt,rows},{headers:{"Cache-Control":"private, no-store"}});
 }catch{return NextResponse.json({error:"Chưa tải được số phiên trực tuyến"},{status:503});}
}
