"use client";
import TransferCountdown from "../transfer-countdown";
import {ChildFareFields,useChildSeats} from "../child-fare-fields";
import {seatFare} from "../../lib/show-family-policy";
import {tierName,posterGifts,hasPoster} from "../../lib/poster-offers";
import {useEffect,useMemo,useRef,useState} from "react";
import {seatsFor,venues,type VenueId} from "../../lib/venues";
import TicketLinkActions from "./ticket-link-actions";
import PublicSeatPicker from "../public-seat-picker";
import {selectionAvailable,type PublicPrices} from "../../lib/public-seat-choice";
import {SALE_OFFER_SHOW_ID,saleShowOffers,isSaleShowOffer,saleShowOfferAmount,saleShowOfferValidation} from "../../lib/sale-show-offers";
type Show={id:string;artist:string;date:string;time:string;venue:string;status:string;prices?:Record<string,number|null>};
type Inventory={showId:string;soldSeats:string[];heldSeats:string[];blockedSeats?:string[];soldOut:boolean};
type Payment={code:string;token:string;amount:number;expiresAt:string;qr:string;bank:string;account:string;holder:string;status:string;paymentUrl?:string};
function checkedPaymentUrl(payment:Payment|null){
 if(!payment?.paymentUrl)return "";
 try{const url=new URL(payment.paymentUrl);return url.origin==="https://iextra.net"&&url.pathname==="/thanh-toan-sale.html"&&!url.username&&!url.password&&!url.search&&/^#EX[0-9A-F]{16}\.[a-f0-9]{64}$/.test(url.hash)&&url.hash.startsWith("#"+payment.code+".")?url.href:""}catch{return ""}
}
const money=(n:number)=>new Intl.NumberFormat("vi-VN").format(n)+"đ";
const venueShortName=(venue:string)=>({"the-bell":"The Bell Coffee",ccc:"CCC Sa Pa",moana:"Moana Sa Pa",laocai:"Extra Lào Cai"} as Record<string,string>)[venue]||venue;
export default function SeatBooking({shows,active=true,onPaid}:{shows:Show[];active?:boolean;onPaid?:()=>void}){
 const [seatRows,setSeatRows]=useState<Record<string,Record<string,number>>>({});const [promotion,setPromotion]=useState("none"),[giftMode,setGiftMode]=useState(false),[giftSeats,setGiftSeats]=useState<string[]>([]);
 const [showId,setShowId]=useState(""),[inventory,setInventory]=useState<Record<string,Inventory>|null>(null),[chosen,setChosen]=useState<string[]>([]);
 const [name,setName]=useState(""),[phone,setPhone]=useState(""),[email,setEmail]=useState(""),[payment,setPayment]=useState<Payment|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [reservationShow,setReservationShow]=useState<Show|null>(null);
 const [detailsStep,setDetailsStep]=useState(false);
 const [residentVerified,setResidentVerified]=useState(false),[copyState,setCopyState]=useState<"idle"|"copying"|"copied"|"manual">("idle");
 const paymentLinkInput=useRef<HTMLInputElement|null>(null),copying=useRef(false),paymentCodeRef=useRef("");
 paymentCodeRef.current=payment?.code||"";
 const paymentUrl=checkedPaymentUrl(payment);
 useEffect(()=>{setCopyState("idle");copying.current=false;},[payment?.code]);
 useEffect(()=>{if(copyState==="manual"){paymentLinkInput.current?.focus();paymentLinkInput.current?.select();}},[copyState]);
 async function copyPaymentLink(){
  if(!payment||payment.status!=="pending"||!paymentUrl||copying.current)return;
  const code=payment.code;copying.current=true;setCopyState("copying");
  try{if(!navigator.clipboard?.writeText)throw Error("Manual copy required");await navigator.clipboard.writeText(paymentUrl);if(paymentCodeRef.current===code)setCopyState("copied")}
  catch{if(paymentCodeRef.current===code)setCopyState("manual")}
  finally{if(paymentCodeRef.current===code)copying.current=false}
 }
 const onPaidRef=useRef(onPaid),notifiedPayment=useRef("");onPaidRef.current=onPaid;
 const selectedShowId=shows.some(s=>s.id===showId)?showId:(shows[0]?.id||"");
 const show=payment&&reservationShow?reservationShow:shows.find(s=>s.id===selectedShowId),activeShowId=show?.id||"";
 const previousShowId=useRef(activeShowId);
 useEffect(()=>{if(previousShowId.current===activeShowId)return;previousShowId.current=activeShowId;if(!payment){setChosen([]);setGiftSeats([]);setPromotion("none");setGiftMode(false);setResidentVerified(false);setDetailsStep(false);setError("")}},[activeShowId,payment]);
 const seats=useMemo(()=>show?seatsFor(show.venue as VenueId,seatRows[show.venue]||{},show.id):[],[show?.venue,show?.id,seatRows]);
 const bellVenue=show?.venue==="the-bell"?venues.find(v=>v.id==="the-bell"):undefined;
 const [venueMedia,setVenueMedia]=useState<Record<string,string>>({});
 useEffect(()=>{
  if(!bellVenue||!active)return;
  const controller=new AbortController();
  fetch("/api/public/media",{cache:"no-store",signal:controller.signal})
   .then(response=>response.ok?response.json():null)
   .then(data=>{if(data?.images&&!controller.signal.aborted)setVenueMedia(data.images)})
   .catch(()=>{});
  return ()=>controller.abort();
 },[bellVenue,active]);
 const activeInventory=inventory?.[activeShowId]??null;
 const unavailable=new Set([...(activeInventory?.soldSeats||[]),...(activeInventory?.heldSeats||[]),...(activeInventory?.blockedSeats||[])]);
 const prices:PublicPrices={A:show?.prices?.A??null,B:show?.prices?.B??null,C:show?.prices?.C??null,D:show?.prices?.D??null};
 const giftPrices:PublicPrices={A:1,B:1,C:1,D:1};
 const saleOpen=!!show&&!["sold_out","ended","live","pending"].includes(show.status)&&!activeInventory?.soldOut;
 const selected=seats.filter(s=>chosen.includes(s.id));
 const saleOffer=activeShowId===SALE_OFFER_SHOW_ID&&isSaleShowOffer(promotion)?promotion:null;
 const saleOfferRule=saleOffer?saleShowOffers[saleOffer]:null;
 const giftLimit=saleOfferRule?.gifts??(promotion==="buy5"?1:promotion==="buy10"?2:promotion==="buy20"?3:0);
 const required=saleOfferRule?.paid??(promotion==="buy5"?5:promotion==="buy10"?10:promotion==="buy20"?20:promotion==="couple5"?2:12);
 const rank:Record<string,number>={A:0,B:1,C:2,D:3};
 const lowest=selected.length?Math.max(...selected.map(s=>rank[s.zone])):3;
 const eligibleGift=(id:string)=>{const seat=seats.find(s=>s.id===id);return !!seat&&rank[seat.zone]>=lowest};
 const family=useChildSeats(activeShowId+"-"+promotion,chosen);
 const childSeats=saleOffer?[]:family.children;
 const paidLines=selected.map(s=>({id:s.id,zone:s.zone,price:show?.prices?.[s.zone]||0}));
 const giftLines=seats.filter(s=>giftSeats.includes(s.id)).map(s=>({id:s.id,zone:s.zone,price:show?.prices?.[s.zone]||0}));
 const subtotal=selected.reduce((sum,s)=>sum+seatFare(show?.prices?.[s.zone]||0,childSeats.includes(s.id)),0);
 const promoReady=promotion==="none"?giftSeats.length===0:saleOffer==="tdq_all5"?chosen.length>=1&&chosen.length<=12&&giftSeats.length===0:chosen.length===required&&giftSeats.length===giftLimit;
 const saleOfferError=saleOffer?saleShowOfferValidation(saleOffer,paidLines,giftLines,childSeats):null;
 const total=saleOffer&&promoReady&&!saleOfferError?saleShowOfferAmount(saleOffer,paidLines):subtotal-(promotion==="couple5"?Math.round(subtotal*5/100):0);
 const discount=subtotal-total;
 const eligiblePaid=(id:string)=>saleOffer!=="tdq_solo50"||seats.some(s=>s.id===id&&["A","B","C"].includes(s.zone));
 const pickerInventory=giftMode&&activeInventory?{...activeInventory,blockedSeats:[...new Set([...(activeInventory.blockedSeats||[]),...chosen,...seats.filter(s=>!eligibleGift(s.id)).map(s=>s.id)])]}:saleOffer==="tdq_solo50"&&activeInventory?{...activeInventory,blockedSeats:[...new Set([...(activeInventory.blockedSeats||[]),...seats.filter(s=>!eligiblePaid(s.id)).map(s=>s.id)])]}:activeInventory;
 const validSelection=selectionAvailable(chosen,seats,activeInventory,prices,saleOpen)&&chosen.every(eligiblePaid)&&giftSeats.every(id=>eligibleGift(id)&&!chosen.includes(id))&&(giftSeats.length===0||selectionAvailable(giftSeats,seats,activeInventory,giftPrices,saleOpen));
 const canContinue=validSelection&&promoReady&&total>0&&(!saleOffer||!saleOfferError&&(saleOffer==="tdq_all5"||residentVerified));
 useEffect(()=>{if(!active)return;const controller=new AbortController();let live=true,refreshing=false;const refresh=async()=>{if(!live||refreshing)return;refreshing=true;try{const r=await fetch("/api/public/show-inventory",{cache:"no-store",signal:controller.signal});if(!r.ok)throw Error("Không tải được trạng thái ghế");const d=await r.json();if(!d.available)throw Error("Trạng thái ghế chưa sẵn sàng");if(live){setSeatRows(d.seatRows||{});setInventory(Object.fromEntries(d.inventory.map((x:Inventory)=>[x.showId,x])))}}catch{if(live)setInventory(null)}finally{refreshing=false}};void refresh();const t=setInterval(refresh,10000);return()=>{live=false;controller.abort();clearInterval(t)}},[active]);
 useEffect(()=>{if(!payment||payment.status!=="pending")return;let active=true;const check=async()=>{try{const r=await fetch("/api/payments/sepay/status?code="+encodeURIComponent(payment.code)+"&token="+encodeURIComponent(payment.token),{cache:"no-store"});if(!r.ok)return;const d=await r.json();if(active&&d.status!=="pending")setPayment(p=>p&&p.code===d.code?{...p,status:d.status}:p)}catch{}};void check();const t=setInterval(check,5000);return()=>{active=false;clearInterval(t)}},[payment?.code,payment?.status]);
 useEffect(()=>{if(payment?.status==="paid"&&notifiedPayment.current!==payment.code){notifiedPayment.current=payment.code;onPaidRef.current?.();}},[payment?.code,payment?.status]);
 const select=(id:string)=>{if(payment||busy)return;
 if(giftMode&&giftSeats.includes(id)){setGiftSeats(old=>old.filter(x=>x!==id));return;}
 if(!giftMode&&chosen.includes(id)){setChosen(old=>old.filter(x=>x!==id));setGiftSeats([]);return;}
 if(!activeInventory||!saleOpen||unavailable.has(id))return;
 if(giftMode){if(!eligibleGift(id)||chosen.includes(id)||!selectionAvailable([id],seats,pickerInventory,giftPrices,saleOpen))return;setGiftSeats(old=>old.length>=giftLimit?old:[...old,id]);return;}
 if(!eligiblePaid(id)||!selectionAvailable([id],seats,activeInventory,prices,saleOpen)||giftSeats.includes(id))return;
 setGiftSeats([]);setChosen(old=>old.length>=required?old:[...old,id]);};
 async function reserve(e:React.FormEvent){e.preventDefault();if(!show||!canContinue){setError("Vui lòng kiểm tra lại ghế trống và ưu đãi trước khi giữ ghế.");setDetailsStep(false);return;}if(promotion!=="none"&&!(promotion==="tdq_all5"?chosen.length>=1&&chosen.length<=12&&giftSeats.length===0:chosen.length===required&&giftSeats.length===giftLimit)){setError("Vui lòng chọn đủ số ghế mua và ghế tặng theo ưu đãi.");return;}setBusy(true);setError("");try{const r=await fetch("/api/staff/sale-reserve",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({showId:show.id,seats:chosen,childSeats,promotion,giftSeats,name,phone,email,...(saleOffer?{residentVerified}: {})})});const d=await r.json();if(!r.ok)throw Error(d.error||"Không giữ được ghế");setReservationShow(show);setPayment(d);const inv=await fetch("/api/public/show-inventory",{cache:"no-store"}).then(x=>x.json());if(inv.available){setSeatRows(inv.seatRows||{});setInventory(Object.fromEntries(inv.inventory.map((x:Inventory)=>[x.showId,x])))}}catch(e){setError(e instanceof Error?e.message:"Lỗi giữ ghế")}finally{setBusy(false)}}
 return <section style={{background:"#1b202b",padding:22,borderRadius:12,marginBottom:20,width:"100%",minWidth:0,maxWidth:"100%",boxSizing:"border-box"}}><h2>Chọn ghế trực tiếp cho khách</h2><p style={{color:"#cbd5e1"}}>Ghế giữ tại đây sẽ đồng bộ ngay với website bán vé. Chỉ xác nhận đã bán khi SePay báo thanh toán thành công.</p>
 <label style={{display:"grid",gridTemplateColumns:"minmax(0,1fr)",gap:6,width:"100%",minWidth:0,maxWidth:600,marginBottom:16}}>Chọn show<select value={activeShowId} disabled={Boolean(payment)||busy} onChange={e=>{setShowId(e.target.value);setDetailsStep(false);setChosen([]);setGiftSeats([]);setPromotion("none");setGiftMode(false);setResidentVerified(false);setError("")}} style={{display:"block",width:"100%",minWidth:0,maxWidth:"100%",boxSizing:"border-box",padding:12,borderRadius:7,textOverflow:"ellipsis"}}>{shows.length===0&&!payment&&<option value="">Chưa có show đang mở bán</option>}{payment&&reservationShow&&!shows.some(s=>s.id===reservationShow.id)&&<option value={reservationShow.id}>{reservationShow.artist} · {reservationShow.date.split("-").reverse().join("/")}</option>}{shows.map(s=><option key={s.id} value={s.id}>{s.artist} · {s.date.split("-").reverse().join("/")} · {s.time} · {venueShortName(s.venue)}</option>)}</select></label>
 {bellVenue&&<aside style={{marginBottom:16}}>
  <p>{bellVenue.address} · {seats.length} ghế</p>
  <div style={{display:"flex",flexWrap:"wrap",gap:16}}>
   <a target="_blank" rel="noreferrer" href={venueMedia["venue-the-bell"]||"/the-bell/stage.webp"}>Ảnh sân khấu chính</a>
   <a target="_blank" rel="noreferrer" href={venueMedia["venue-the-bell-2"]||"/the-bell/entrance.webp"}>Ảnh cổng vào</a>

  </div>
 </aside>}
 {!show&&<p role="status" style={{color:"#fbbf24"}}>Chưa có show nào để chọn. Vui lòng báo Admin kiểm tra danh sách show.</p>}
 {show&&<><div style={{display:"flex",gap:15,flexWrap:"wrap",marginBottom:10}}><span>Địa điểm: {venueShortName(show.venue)}</span><span>Đã chọn: {chosen.length+giftSeats.length} ghế ({chosen.length} mua{giftSeats.length>0&&<> + {giftSeats.length} tặng</>})</span><strong>Thanh toán: {money(total)}</strong>{discount>0&&<span>Giá gốc: {money(subtotal)} · Giảm {promotion==="couple5"?"5%":"theo ưu đãi"}: -{money(discount)}</span>}</div>{!inventory&&<p role="alert" style={{color:"#fca5a5"}}>Chưa đồng bộ được trạng thái ghế. Tạm khóa chọn ghế để tránh trùng.</p>}<div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr)",gap:10,margin:"15px 0",width:"100%",minWidth:0,maxWidth:600}}><label style={{minWidth:0}}>Chương trình khuyến mại<select value={promotion} disabled={!!payment||busy} onChange={e=>{setPromotion(e.target.value);setDetailsStep(false);setChosen([]);setGiftSeats([]);setGiftMode(false);setResidentVerified(false);setError("")}} style={{display:"block",padding:12,width:"100%",minWidth:0,maxWidth:"100%",boxSizing:"border-box",textOverflow:"ellipsis"}}><option value="none">Không áp dụng</option>{activeShowId===SALE_OFFER_SHOW_ID?Object.entries(saleShowOffers).map(([id,rule])=><option key={id} value={id}>{rule.label}</option>):<><option value="couple5">Vé cặp đôi (2 ghế) - Giảm 5%</option><option value="buy5">Mua 5 vé - Tặng 1 ghế</option><option value="buy10">Mua 10 vé - Tặng 2 ghế</option><option value="buy20">Mua 20 vé - Tặng 3 ghế</option></>}</select></label>{saleOffer&&<div style={{padding:12,border:"1px solid #57534e",borderRadius:8}}><strong>Ưu đãi qua Sale · Trịnh Đình Quang</strong><p>{saleOffer==="tdq_all5"?"Giảm 5% tổng tiền vé cho khách ngoài Lào Cai/Sa Pa, không cần xác minh cư trú.":saleOffer==="tdq_solo50"?"Đi một mình: giảm 50% giá một vé Chạm Sao, Mộng Mơ hoặc Ngân Vang.":saleOffer==="tdq_pair50"?"Mua 2 vé giảm 50% 1 vé":saleOffer==="tdq_buy3gift1"?"Mua 3 vé + tặng 1 vé = nhận 4 vé.":"Mua 5 vé + tặng 2 vé = nhận 7 vé."}</p>{saleOffer!=="tdq_all5"&&<><p id="sale-resident-conditions">Kiểm tra Facebook của khách công khai nơi sống tại Lào Cai hoặc Sa Pa trước khi chốt. Ưu đãi không cộng dồn với giá vé trẻ em.</p><label style={{display:"flex",alignItems:"flex-start",gap:8}}><input type="checkbox" checked={residentVerified} disabled={Boolean(payment)||busy} aria-describedby="sale-resident-conditions" onChange={e=>setResidentVerified(e.target.checked)} style={{width:"auto",marginTop:3}}/><span>Đã xác minh khách đủ điều kiện ưu đãi cư dân Lào Cai/Sa Pa</span></label></>}{promoReady&&saleOfferError&&<p role="alert">{saleOfferError}</p>}</div>}{giftLimit>0&&<div><button type="button" disabled={Boolean(payment)||busy} onClick={()=>{setGiftMode(false);setDetailsStep(false)}} style={{padding:10,background:!giftMode?"#2563eb":"#ddd",color:!giftMode?"white":"black"}}>Chọn ghế mua ({chosen.length}/{required})</button><button type="button" onClick={()=>{setGiftMode(true);setDetailsStep(false)}} disabled={Boolean(payment)||busy||chosen.length!==required} style={{padding:10,background:giftMode?"#b45309":"#ddd",color:giftMode?"white":"black"}}>Chọn ghế tặng ({giftSeats.length}/{giftLimit})</button><p>Ghế tặng chỉ cùng hạng hoặc thấp hơn hạng vé mua thấp nhất. Ghế tặng viền vàng, tính 0đ.</p></div>}</div><p>Ghế mua: {chosen.join(", ")||"Chưa chọn"} · Ghế tặng: {giftSeats.join(", ")||"Chưa chọn"}.</p>
 {!payment&&!detailsStep&&<PublicSeatPicker key={activeShowId+(giftMode?"-gift":"-paid")} showId={activeShowId} venue={show.venue as VenueId} seats={seats} inventory={pickerInventory} prices={giftMode?giftPrices:prices} open={saleOpen} chosen={giftMode?giftSeats:chosen} limit={giftMode?giftLimit:required} locked={busy} total={total} canContinue={canContinue} onToggle={select} onContinue={()=>setDetailsStep(true)} giftMode={giftMode} highlighted={[...chosen,...giftSeats]}/>}
 {!payment&&detailsStep&&<button type="button" onClick={()=>setDetailsStep(false)} style={{padding:10,marginBottom:12}}>‹ Quay lại chọn ghế</button>}
 {show&&!payment&&detailsStep&&!saleOffer&&<ChildFareFields showId={activeShowId} seats={chosen} childrenIds={family.children} toggle={family.toggle}/>}{show&&hasPoster(activeShowId)&&<p>{posterGifts}</p>}{!payment?(detailsStep?<form onSubmit={reserve} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(185px,100%),1fr))",gap:12,alignItems:"end",width:"100%",minWidth:0}}><label style={{minWidth:0}}>Tên khách<input required minLength={2} value={name} onChange={e=>setName(e.target.value)} style={{display:"block",padding:"9px 11px",width:"100%",boxSizing:"border-box",borderRadius:6,minHeight:40}}/></label><label style={{minWidth:0}}>Số điện thoại<input required value={phone} onChange={e=>setPhone(e.target.value)} style={{display:"block",padding:12,width:"100%",boxSizing:"border-box"}}/></label><label style={{minWidth:0}}>Email nhận vé<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} style={{display:"block",padding:12,width:"100%",boxSizing:"border-box"}}/></label><button disabled={busy||!canContinue} style={{padding:"11px 14px",background:"#c53d46",color:"white",border:0,borderRadius:8,minHeight:40,fontSize:12,fontWeight:700}}>{busy?"Đang giữ ghế...":"GIỮ GHẾ 15 PHÚT & TẠO QR ACB"}</button></form>:null):<div style={{background:"#10141e",padding:18,borderRadius:12,maxWidth:560}}><h3>{payment.status==="paid"?"ĐÃ THANH TOÁN":payment.status==="pending"?"CHỜ THANH TOÁN":payment.status==="expired"?"ĐÃ HẾT THỜI GIAN CHUYỂN KHOẢN":"ĐƠN CẦN KIỂM TRA"}</h3><p>Mã đơn: <strong>{payment.code}</strong></p><p>Số tiền: <strong>{money(payment.amount)}</strong></p>{payment.status==="pending"&&<TransferCountdown key={payment.expiresAt} expiresAt={payment.expiresAt}><p>Giữ ghế đến: {new Date(payment.expiresAt).toLocaleString("vi-VN")}</p><img src={payment.qr} alt="QR chuyển khoản ACB" width={280} style={{maxWidth:"100%",background:"white",padding:10,borderRadius:8}}/><p>Ngân hàng: {payment.bank} · STK: {payment.account} · {payment.holder}</p><p>Khách cần chuyển đúng số tiền và nội dung {payment.code}.</p>{paymentUrl&&<div style={{display:"grid",gap:8,marginTop:14}}><button type="button" disabled={copyState==="copying"} aria-busy={copyState==="copying"} onClick={()=>void copyPaymentLink()} style={{padding:12,borderRadius:8}}>{copyState==="copying"?"Đang sao chép…":"Sao chép link thanh toán cho khách"}</button><label>Link thanh toán của đơn này<input ref={paymentLinkInput} aria-label={"Link thanh toán "+payment.code} readOnly value={paymentUrl} onFocus={e=>e.currentTarget.select()} style={{display:"block",width:"100%",minWidth:0,boxSizing:"border-box",padding:10,marginTop:5}}/></label>{copyState==="copied"&&<p role="status">Đã sao chép. Dán link vào tin nhắn để gửi khách.</p>}{copyState==="manual"&&<p role="status">Chọn và sao chép đường dẫn trong ô bên trên để gửi khách.</p>}<a href={paymentUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở trang thanh toán của khách ↗</a></div>}</TransferCountdown>}{payment.status==="paid"&&<div style={{display:"grid",gap:12,margin:"16px 0"}}><p style={{color:"#a3e5c7",margin:0}}>Đã xác nhận thanh toán. Email nhận vé: <strong>{email}</strong>.</p><TicketLinkActions orderCode={payment.code}/></div>}<button type="button" onClick={()=>{setPayment(null);setReservationShow(null);setDetailsStep(false);setChosen([]);setGiftSeats([]);setPromotion("none");setGiftMode(false);setResidentVerified(false);setCopyState("idle");setName("");setPhone("");setEmail("")}} style={{padding:12}}>Tạo đơn mới</button></div>}</>}
 {error&&<p role="alert" style={{color:"#fca5a5"}}>{error}</p>}</section>;
}
