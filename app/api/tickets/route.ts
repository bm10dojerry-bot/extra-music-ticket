import {loadSeatsForShow} from "../../../lib/show-seat-layout";
import {NextRequest,NextResponse} from "next/server";
import {timingSafeEqual} from "node:crypto";
import {paidOrder,ticketsFor,ticketFare,seatQr} from "../../../lib/extra-ticketing";
import {resolveTicketLink} from "../../../lib/ticket-link";
import {groupCheckinQr} from "../../../lib/group-checkin";
import {loadShows} from "../../../lib/show-data";
import {venues,seatsFor,type VenueId} from "../../../lib/venues";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const ticket=req.nextUrl.searchParams.get("ticket")||"";
 const code=req.nextUrl.searchParams.get("code")||"",token=req.nextUrl.searchParams.get("token")||"";
 if(ticket&&!/^EX[0-9A-F]{16}\.[a-f0-9]{64}$/.test(ticket))return NextResponse.json({error:"Mã vé không hợp lệ"},{status:400});
 if(!ticket&&(!/^EX[0-9A-F]{16}$/.test(code)||!/^[a-f0-9]{48}$/.test(token)))return NextResponse.json({error:"Thông tin vé không hợp lệ"},{status:400});
 try{
 const o=ticket?await resolveTicketLink(ticket):await paidOrder(code);if(!o)return NextResponse.json({error:"Không tìm thấy vé hoặc liên kết không hợp lệ"},{status:404});
 if(!ticket){const a=Buffer.from(token),b=Buffer.from(o.access_token);if(a.length!==b.length||!timingSafeEqual(a,b))return NextResponse.json({error:"Không có quyền xem vé"},{status:403})}
 if(o.status!=="paid")return NextResponse.json({error:"Đơn hàng chưa được xác nhận thanh toán"},{status:409});
 const tickets=await ticketsFor(o.code);
 const shows=await loadShows();
 const show=shows.find(s=>s.id===o.show_id);
 const venueId=show?.venue||tickets[0]?.venue_id;
 const venue=venues.find(v=>v.id===venueId);
 const zones=new Map(venue?[...seatsFor(venue.id as VenueId,{},o.show_id),...(await loadSeatsForShow(venue.id as VenueId,o.show_id))].map(s=>[s.id,s.zone]):[]);
 return NextResponse.json({code:o.code,showId:o.show_id,showTitle:show?.title||o.show_id,artist:show?.artist||null,showDate:show?.date||null,showTime:show?.time||null,venueName:venue?.name||null,venueAddress:venue?.address||null,buyerName:o.buyer_name,groupQrValue:tickets.some(t=>ticketFare(o,t.seat_id)==="child")?null:groupCheckinQr(o.code,o.access_token),isVipInvitation:o.is_vip_invitation,amount:o.amount_vnd,tickets:tickets.map(t=>({id:t.id,seat:t.seat_id,zone:zones.get(t.seat_id)||null,checkedIn:Boolean(t.checked_in_at),promotional:o.commission_lines?.find(line=>line.seat===t.seat_id)?.promotional ?? (o.show_id==="minh-vuong-0512" && o.amount_vnd===99000*o.seats.length && o.seats.every(seat=>/^[GH](1[6-9]|[2-5][0-9]|6[0-5])$/.test(seat))),fare:ticketFare(o,t.seat_id),qrValue:seatQr(t)}))},{headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
 }catch{return NextResponse.json({error:"Chưa tải được vé. Kiểm tra SQL 013."},{status:503})}
}
