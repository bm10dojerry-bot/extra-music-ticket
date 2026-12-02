"use client";
import ShowMapLink from "./show-map-link";
import {useMemo,useState} from "react";
import {type Seat,type VenueId,zoneColors} from "../lib/venues";
import {tierName} from "../lib/poster-offers";
import {directionOrder,directionLabels,publicTierNames,publicTiers,publicRows,viewGroups,seatStatus,type PublicTier,type ViewDirection,type PublicInventory,type PublicPrices} from "../lib/public-seat-choice";
import "./public-seat-picker.css";
const money=(n:number)=>n.toLocaleString("vi-VN")+"đ";
const statusLabel={free:"còn trống",sold:"đã bán",held:"đang giữ",blocked:"đã khóa",unavailable:"chưa khả dụng"} as const;
type Props={showId:string;venue:VenueId;seats:Seat[];inventory?:PublicInventory|null;prices?:PublicPrices;open:boolean;chosen:string[];limit:number;locked?:boolean;total:number;canContinue:boolean;onToggle:(id:string)=>void;onContinue:()=>void;childSeatIds?:string[];giftMode?:boolean;highlighted?:string[]};
export default function PublicSeatPicker({showId,venue,seats,inventory,prices,open,chosen,limit,locked,total,canContinue,onToggle,onContinue,childSeatIds,giftMode=false,highlighted}:Props){
 const [tier,setTier]=useState<PublicTier|null>(null);
 const [row,setRow]=useState<string|null>(null);
 const [direction,setDirection]=useState<ViewDirection>("center");
 const selected=useMemo(()=>new Set(chosen),[chosen]);
 const status=useMemo(()=>new Map(seats.map(s=>[s.id,seatStatus(s,inventory,prices,open)])),[seats,inventory,prices,open]);
 const rows=tier?publicRows(seats,tier):[];
 const activeRow=row&&rows.includes(row)?row:null;
 const rowSeats=activeRow?seats.filter(s=>s.row===activeRow&&s.zone===tier):[];
 const groups=viewGroups(rowSeats,venue);
 const available=(ss:Seat[])=>ss.filter(s=>status.get(s.id)==="free"&&!selected.has(s.id)).length;
 const marked=new Set(highlighted??chosen);
 const picked=seats.filter(s=>marked.has(s.id));
 const noInventory=!inventory;
 const chooseTier=(z:PublicTier)=>{setTier(z);setRow(null);setDirection("center")};
 const pickRow=(r:string)=>{setRow(r);setDirection("center")};
 return <div className="extra-public-picker" style={{"--epp-tier":tier ? zoneColors[tier] : undefined} as React.CSSProperties}>
  <div className="epp-top"><div><small>BƯỚC 1 / 3</small><h3>{giftMode?"Chọn ghế tặng":"Chọn ghế của bạn"}</h3></div></div>
  {noInventory&&<p className="epp-alert" role="status">Đang tải tình trạng ghế. Chưa thể đặt ghế cho đến khi có dữ liệu.</p>}
  {!open&&<p className="epp-alert">Show chưa mở bán hoặc đã kết thúc.</p>}
  <div className="epp-tiers">{publicTiers.map(z=>{const ss=seats.filter(s=>s.zone===z),price=prices?.[z];return <button type="button" key={z} className={"epp-tier"+(tier===z?" active":"")} style={{"--epp-tier":zoneColors[z]} as React.CSSProperties} onClick={()=>chooseTier(z)} disabled={!ss.length} aria-pressed={tier===z}><span><strong>{publicTierNames[z]}</strong><small>{tierName(showId,z)} · {ss.length} ghế</small></span><span><b>{giftMode?"0đ · ghế tặng":price&&price>0?money(price):"Chưa có giá"}</b><small>{noInventory?"Đang cập nhật":available(ss)+" ghế trống"}</small></span></button>})}</div>
  {tier&&<><h4>Chọn hàng ghế · {publicTierNames[tier]}</h4><div className="epp-rows">{rows.map((r,i)=>{const ss=seats.filter(s=>s.row===r&&s.zone===tier);return <button type="button" key={r} aria-pressed={activeRow===r} className={activeRow===r?"active":""} onClick={()=>pickRow(r)}><strong>Hàng ghế {i+1} ({r})</strong><small>{ss.length} ghế · {noInventory?"Đang cập nhật":available(ss)+" còn trống"}</small></button>})}</div></>}
  {activeRow&&<><h4>Chọn hướng nhìn</h4><div className="epp-directions">{directionOrder.map(d=><button key={d} type="button" aria-pressed={direction===d} className={direction===d?"active":""} onClick={()=>setDirection(d)} disabled={!groups[d].length}><span><strong>{directionLabels[d]}</strong><small>{groups[d].length} ghế · {noInventory?"Đang cập nhật":available(groups[d])+" còn trống"}</small></span><b>›</b></button>)}</div>
   <h4>Chọn mã ghế · {activeRow}</h4><p className="epp-muted">Chạm mã ghế để chọn hoặc bỏ chọn. Trái/phải tính theo hướng khán giả nhìn về sân khấu.</p>
   <div className="epp-seats">{groups[direction].map(s=>{const st=status.get(s.id)??"unavailable",checked=selected.has(s.id);return <button type="button" key={s.id} className={checked?"chosen":st} data-child={checked && childSeatIds?.includes(s.id) || undefined} style={{"--epp-seat":zoneColors[s.zone]} as React.CSSProperties} disabled={Boolean(locked)||(!checked&&(st!=="free"||chosen.length>=limit))} aria-pressed={checked} aria-label={"Ghế "+s.id+" · "+(checked && childSeatIds?.includes(s.id)?"Vé trẻ em, đã chọn":checked?"đã chọn":statusLabel[st])} title={s.id+" · "+statusLabel[st]} onClick={()=>onToggle(s.id)}>{s.id}{checked && childSeatIds?.includes(s.id) && <small style={{color:"inherit",lineHeight:1.15}}>Vé trẻ em</small>}</button>})}</div>
   {!groups[direction].length&&<p className="epp-muted">Hàng này không có ghế ở hướng nhìn đã chọn.</p>}
   <div className="epp-key"><span>■ Còn trống (màu hạng)</span><span>▣ Viền trắng: đã chọn</span><span>× Xám: đã bán / giữ / khóa</span></div></>}
  <div className="epp-selected"><h4>Ghế đã chọn ({chosen.length})</h4><div className="epp-chips">{seats.filter(s=>selected.has(s.id)).map(s=><button type="button" key={s.id} disabled={locked} style={childSeatIds ? {backgroundColor:childSeatIds.includes(s.id)?"#146442":"#98263a",color:"#fff"} : undefined} onClick={()=>onToggle(s.id)} aria-label={"Bỏ ghế "+s.id}>{s.id}{childSeatIds && (childSeatIds.includes(s.id)?" · Vé trẻ em":" · Người lớn")} ×</button>)}</div>{!chosen.length&&<p className="epp-muted">Chưa chọn ghế.</p>}</div>
  <div className="epp-map"><h4>Kiểm tra vị trí của bạn trên sơ đồ</h4><ShowMapLink showId={showId} venue={venue}/><p aria-live="polite" className="epp-mark-label">{picked.length?"Vị trí đã chọn: "+picked.map(s=>s.id).join(" · "):"Vị trí đã chọn sẽ sáng đỏ trên sơ đồ."}</p><svg viewBox="0 0 1000 660" role="img" aria-label={"Sơ đồ toàn cảnh, "+(picked.length?"vị trí đã chọn "+picked.map(s=>s.id).join(", "):"chưa chọn ghế")}><rect width="1000" height="660" rx="18" fill="#101116"/>{(venue==="ccc"||venue==="the-bell")?<>{showId!=="dinh-dung-2811"&&<><rect x="20" y="291" width="850" height="78" rx="8" fill="#25262d" stroke="#65616a" strokeDasharray="8 6"/><text x="445" y="330" fill="#d9d9dd" fontSize="15" textAnchor="middle" dominantBaseline="middle">LỐI ĐI GIỮA · GIAO LƯU</text><rect x="20" y="4" width="850" height="25" rx="6" fill="#25262d"/><rect x="20" y="631" width="850" height="25" rx="6" fill="#25262d"/><text x="445" y="20" fill="#c6c7cc" fontSize="12" textAnchor="middle">LỐI ĐI BIÊN</text><text x="445" y="648" fill="#c6c7cc" fontSize="12" textAnchor="middle">LỐI ĐI BIÊN</text></>}<rect x="900" y="190" width="85" height="280" rx="18" fill="#bd2138"/><text x="942" y="330" transform="rotate(90 942 330)" textAnchor="middle" dominantBaseline="middle" fill="white" fontSize="23" fontWeight="800">SÂN KHẤU</text></>:<><rect x="300" y="10" width="400" height="43" rx="13" fill="#bd2138"/><text x="500" y="33" textAnchor="middle" dominantBaseline="middle" fill="white" fontSize="21" fontWeight="800">SÂN KHẤU</text></>}{venue==="laocai"&&<rect x="475" y="75" width="62" height="510" rx="8" fill="#25262d"/>}{seats.map(s=><circle key={s.id} cx={s.x*10} cy={s.y*6.6} r="3" fill={status.get(s.id)==="free"?zoneColors[s.zone]:"#555862"} opacity={selected.has(s.id)?0.4:0.9}/>)}{[...new Set(seats.map(s=>s.row))].map(r=>{const s=seats.find(x=>x.row===r)!;return <text key={r} x={(venue==="ccc"||venue==="the-bell")?s.x*10:Math.max(15,s.x*10-24)} y={(venue==="ccc"||venue==="the-bell")?Math.max(15,s.y*6.6-13):s.y*6.6+4} textAnchor="middle" fontSize="14" fill="#ddd">{r}</text>})}{picked.map(s=><g key={s.id} data-seat-marker={s.id}><circle className="epp-halo" cx={s.x*10} cy={s.y*6.6} r="11" fill="#ff304b" opacity=".35"/><circle cx={s.x*10} cy={s.y*6.6} r="5" fill="#ff304b" stroke="#fff" strokeWidth="1.3"/></g>)}</svg><p className="epp-muted">Sơ đồ minh họa vị trí tương đối, không dùng để bấm chọn ghế. Có thể xoay ngang để xem rộng hơn.</p></div>
  <div className="epp-next"><div><small>Tạm tính · {chosen.length} ghế</small><strong>{money(total)}</strong></div><button type="button" className="epp-primary" disabled={!canContinue||locked} onClick={onContinue}>Tiếp tục →</button></div>
  {chosen.length>0&&!canContinue&&!locked&&<p className="epp-alert" role="status">Kiểm tra số ghế, ưu đãi và tình trạng ghế trước khi tiếp tục.</p>}
 </div>
}
