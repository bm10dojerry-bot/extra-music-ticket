import {NextResponse} from "next/server";
import {readAllSaleReportRows} from "../../../../lib/sale-performance";
import {loadShows} from "../../../../lib/show-data";
import {staffDb} from "../../../../lib/staff-auth";
import {seatsFor} from "../../../../lib/venues";
import {loadShowLayoutRows} from "../../../../lib/show-seat-layout";

export const dynamic = "force-dynamic";

type Sale = {show_id:string; seats:string[]};
type Order = Sale & {status:"paid"|"pending"};
type LayoutRow = {venue_id:string; row_code:string; seat_count:number};
type Block = {show_id:string; seat_id:string};

function addSeats(index:Map<string,Set<string>>, showId:string, seats:string[]) {
  const group = index.get(showId) ?? new Set<string>();
  for (const seat of seats) group.add(seat);
  index.set(showId, group);
}

export async function GET() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({available:false, reason:"not_configured"}, {status:503});
  }
  try {
    const now = encodeURIComponent(new Date().toISOString());
    const [sales, orders, layout, blocks, shows, showLayouts] = await Promise.all([
      readAllSaleReportRows<Sale>(staffDb, "ticket_sales?select=show_id,seats&payment_verified=eq.true&show_id=not.is.null&order=id.asc"),
      readAllSaleReportRows<Order>(staffDb, "extra_payment_orders?select=show_id,seats,status&or=(status.eq.paid,and(status.eq.pending,expires_at.gt."+now+"))&order=id.asc"),
      readAllSaleReportRows<LayoutRow>(staffDb, "venue_seat_rows?select=venue_id,row_code,seat_count&order=venue_id.asc,row_code.asc"),
      readAllSaleReportRows<Block>(staffDb, "extra_show_blocked_seats?select=show_id,seat_id&order=show_id.asc,seat_id.asc"),
      loadShows(),
      loadShowLayoutRows(),
    ]);
    const sold = new Map<string,Set<string>>();
    const held = new Map<string,Set<string>>();
    const blocked = new Map<string,Set<string>>();
    for (const row of sales) addSeats(sold, row.show_id, row.seats);
    for (const row of orders) addSeats(row.status === "paid" ? sold : held, row.show_id, row.seats);
    for (const row of blocks) addSeats(blocked, row.show_id, [row.seat_id]);

    const seatRows:Record<string,Record<string,number>> = {};
    for (const row of layout) (seatRows[row.venue_id] ??= {})[row.row_code] = row.seat_count;
    for(const row of showLayouts)if(shows.some(s=>s.id===row.show_id&&s.venue===row.venue_id))seatRows[row.show_id]=row.row_counts;
    const inventory = shows.map(show => {
      const seats = seatsFor(show.venue, seatRows[show.venue], show.id, seatRows[show.id]);
      const valid = new Set(seats.map(seat => seat.id));
      const soldSeats = [...(sold.get(show.id) ?? [])];
      const blockedSeats = [...(blocked.get(show.id) ?? [])].filter(id => valid.has(id));
      const unavailable = new Set([...soldSeats.filter(id => valid.has(id)), ...blockedSeats]);
      const capacity = seats.length;
      // Holds expire. Only permanently unavailable seats count toward a sold-out show.
      const soldOut = capacity > 0 && unavailable.size === capacity;
      const heldSeats = [...(held.get(show.id) ?? [])];
      for (const id of heldSeats) if (valid.has(id)) unavailable.add(id);
      return {showId:show.id, capacity, sold:soldSeats.length, remaining:capacity-unavailable.size,
        soldOut, blockedSeats, soldSeats, heldSeats};
    });
    return NextResponse.json({available:true, inventory, seatRows}, {headers:{"Cache-Control":"no-store"}});
  } catch {
    return NextResponse.json({available:false, reason:"inventory_unavailable"}, {status:503, headers:{"Cache-Control":"no-store"}});
  }
}
