"use client";
import {type ReactNode,useState,useRef,useEffect} from "react";
import {hasPoster,offers,posterGifts,posterSelection,type Offer} from "../lib/poster-offers";

export function usePosterOffer(showId:string,seats:{id:string;zone:string}[]) {
  const [selection,setSelection]=useState<{id:string;offer:Offer}>({id:showId,offer:"none"});
  const offer=hasPoster(showId)&&selection.id===showId?selection.offer:"none";
  return {offer,count:seats.length,...posterSelection(offer,seats),setOffer:(value:Offer)=>setSelection({id:showId,offer:value})};
}
export function PosterOfferFields({value,children}:{value:ReturnType<typeof usePosterOffer>;children?:ReactNode}) {
  const strip=useRef<HTMLDivElement>(null);
  const [edges,setEdges]=useState({left:false,right:false});
  useEffect(()=>{
    const row=strip.current;
    if(!row)return;
    function measure(){
      if(!row)return;
      setEdges({left:row.scrollLeft>1,right:row.scrollLeft+row.clientWidth<row.scrollWidth-1});
    }
    const observer=new ResizeObserver(measure);
    observer.observe(row);
    for(const child of Array.from(row.children))observer.observe(child);
    row.addEventListener("scroll",measure,{passive:true});
    measure();
    return ()=>{observer.disconnect();row.removeEventListener("scroll",measure)};
  },[Boolean(children)]);
  function shift(direction:number){
    const row=strip.current;
    if(row)row.scrollBy({left:direction*Math.max(60,row.clientWidth*.7),behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  }
  return <div><fieldset style={{border:0,padding:0,margin:0,minWidth:0}}>
    <legend>Ưu đãi (tuỳ chọn) {edges.left&&<button type="button" aria-label="Cuộn sang trái" onClick={()=>shift(-1)}>←</button>} {edges.right&&<button type="button" aria-label="Cuộn sang phải" onClick={()=>shift(1)}>→</button>}</legend>
    <div className="ticket-offer-strip" ref={strip} style={{display:"grid",gridAutoFlow:"column",gridAutoColumns:"minmax(max-content, 1fr)",gridTemplateRows:"auto",overflowX:"auto",maxWidth:"100%",whiteSpace:"nowrap",gap:4}}>
      {children}
      {(Object.keys(offers) as Offer[]).filter(id=>id!=="none").map(id=>(
        <label key={id} style={{display:"flex",flexDirection:"column",justifyContent:"center",alignItems:"center",textAlign:"center",gap:2,border:"1px solid #555",borderRadius:8,padding:"2px 4px",fontSize:12,minHeight:44,cursor:"pointer"}}>
          <input type="checkbox" aria-label={offers[id].label} style={{width:"auto",margin:0}} checked={value.offer===id}
            onChange={e=>value.setOffer(e.target.checked?id:"none")}/>
          {id==="couple5"?"Cặp đôi −5%":`${offers[id].paid} tặng ${offers[id].gifts}`}
        </label>
      ))}
    </div>
  </fieldset>{value.offer!=="none" && <p>Chọn {value.limit} ghế cho ưu đãi này.
    {value.gifts.length>0 && <> Ghế tặng (0đ) gồm {value.gifts.join(", ")}.</>}</p>}
    {value.count>value.limit&&<p role="alert">Bỏ bớt {value.count-value.limit} ghế để áp dụng lựa chọn này.</p>}
    <p>{posterGifts}</p></div>;
}
