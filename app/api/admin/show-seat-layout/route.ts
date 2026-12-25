import {NextRequest,NextResponse} from "next/server";
import {requireRole,staffDb} from "../../../../lib/staff-auth";
import {loadAllShows} from "../../../../lib/show-data";
import {seatsFor,validShowRows,venues,MAX_SHOW_ROW_SEATS} from "../../../../lib/venues";
export const dynamic="force-dynamic";
export async function POST(req:NextRequest){
 if(!await requireRole(["admin"]))return NextResponse.json({error:"Chỉ Admin được chỉnh sơ đồ show."},{status:403});
 const input=await req.json().catch(()=>null);
 const showId=input?.showId,rows=input?.rows,revision=input?.revision;
 if(typeof showId!=="string"||!/^[a-z0-9-]{3,100}$/.test(showId)||!validShowRows(rows)||!Number.isSafeInteger(revision)||revision<0)return NextResponse.json({error:`Số ghế mỗi hàng từ 0 đến ${MAX_SHOW_ROW_SEATS}; phải có ít nhất một ghế.`},{status:400});
 try{
  const show=(await loadAllShows()).find(s=>s.id===showId);
  if(!show||!venues.some(v=>v.id===show.venue)||!["announced","pending","sold_out"].includes(show.rawStatus||show.status))return NextResponse.json({error:"Chỉ chỉnh sơ đồ show chưa diễn."},{status:409});
  const seats=seatsFor(show.venue,{},showId,rows);
  const result=await staffDb("rpc/extra_save_show_seat_layout",{method:"POST",body:JSON.stringify({p_show:showId,p_venue:show.venue,p_rows:rows,p_revision:revision})}) as {ok:boolean;revision?:number;conflicts?:string[];error?:string};
  if(!result.ok)return NextResponse.json({error:result.conflicts?.length?"Không thể loại bỏ ghế có vé, đơn thanh toán hoặc khóa bán: "+result.conflicts.join(", "):result.error||"Sơ đồ đã thay đổi. Tải lại trước khi lưu.",conflicts:result.conflicts||[]},{status:409});
  return NextResponse.json({ok:true,showId,rows,revision:result.revision,capacity:seats.length},{headers:{"Cache-Control":"no-store"}});
 }catch(e){console.error("[show-layout]",e instanceof Error?e.message:"unknown");return NextResponse.json({error:"Không lưu được sơ đồ. Chưa có ghế nào được thay đổi."},{status:503});}
}
