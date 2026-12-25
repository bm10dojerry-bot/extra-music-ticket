import {NextResponse} from "next/server";
import {staffDb} from "../../../../lib/staff-auth";
import {loadShowLayoutRows} from "../../../../lib/show-seat-layout";
import {loadShows} from "../../../../lib/show-data";
export const dynamic="force-dynamic";
export async function GET(){
 try{
  const rows=await staffDb("venue_seat_rows?select=venue_id,row_code,seat_count&limit=1000") as {venue_id:string;row_code:string;seat_count:number}[];
  const counts:Record<string,Record<string,number>>={};
  for(const row of rows){(counts[row.venue_id]??={})[row.row_code]=row.seat_count}
  const [layouts,shows]=await Promise.all([loadShowLayoutRows(),loadShows()]);
  const revisions:Record<string,number>={};
  for(const layout of layouts){revisions[layout.show_id]=layout.revision;if(shows.some(s=>s.id===layout.show_id&&s.venue===layout.venue_id))counts[layout.show_id]=layout.row_counts;}
  return NextResponse.json({counts,revisions},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"Chưa tải được cấu hình sơ đồ ghế"},{status:503})}
}
