import "server-only";
import {staffDb} from "./staff-auth";
import {seatsFor,validShowRows,type VenueId} from "./venues";
export type ShowLayoutRow={show_id:string;venue_id:string;row_counts:Record<string,number>;revision:number};
export async function loadShowLayoutRows():Promise<ShowLayoutRow[]>{
 const rows=await staffDb("extra_show_seat_layouts?select=show_id,venue_id,row_counts,revision&limit=1000") as ShowLayoutRow[];
 if(!Array.isArray(rows)||rows.some(r=>!validShowRows(r.row_counts)))throw Error("Không tải được sơ đồ show");
 return rows;
}
export async function loadSeatsForShow(venue:VenueId,showId:string){
 const [rows,layout]=await Promise.all([
  staffDb("venue_seat_rows?venue_id=eq."+encodeURIComponent(venue)+"&select=row_code,seat_count") as Promise<{row_code:string;seat_count:number}[]>,
  staffDb("extra_show_seat_layouts?show_id=eq."+encodeURIComponent(showId)+"&venue_id=eq."+encodeURIComponent(venue)+"&select=row_counts&limit=1") as Promise<{row_counts:Record<string,number>}[]>
 ]);
 if(!Array.isArray(rows)||!Array.isArray(layout)||layout.some(r=>!validShowRows(r.row_counts)))throw Error("Không tải được sơ đồ ghế");
 return seatsFor(venue,Object.fromEntries(rows.map(r=>[r.row_code,r.seat_count])),showId,layout[0]?.row_counts);
}
