"use client";
import {type ReactNode,useState} from "react";
import {hasPoster,offers,posterGifts,posterSelection,type Offer} from "../lib/poster-offers";

export function usePosterOffer(showId:string,seats:{id:string;zone:string}[]) {
  const [selection,setSelection]=useState<{id:string;offer:Offer}>({id:showId,offer:"none"});
  const offer=hasPoster(showId)&&selection.id===showId?selection.offer:"none";
  return {offer,count:seats.length,...posterSelection(offer,seats),setOffer:(value:Offer)=>setSelection({id:showId,offer:value})};
}
export function PosterOfferFields({value,children}:{value:ReturnType<typeof usePosterOffer>;children?:ReactNode}) {
  return <div><fieldset style={{border:0,padding:0,margin:0,minWidth:0}}>
    <legend>Ưu đãi (tuỳ chọn)</legend>
    <div style={{display:"grid",gridAutoFlow:"column",gridAutoColumns:"minmax(max-content,1fr)",gridTemplateRows:"auto",overflowX:"auto",maxWidth:"100%",whiteSpace:"nowrap",gap:4}}>
      {(Object.keys(offers) as Offer[]).filter(id=>id!=="none").map(id=>(
        <label key={id} style={{display:"flex",flexDirection:"column",justifyContent:"center",alignItems:"center",textAlign:"center",gap:2,border:"1px solid #555",borderRadius:8,padding:"3px 1px",fontSize:13,minHeight:44,cursor:"pointer"}}>
          <input type="checkbox" aria-label={offers[id].label} style={{width:"auto",margin:0}} checked={value.offer===id}
            onChange={e=>value.setOffer(e.target.checked?id:"none")}/>
          {id==="couple5"?"Cặp đôi −5%":`${offers[id].paid} tặng ${offers[id].gifts}`}
        </label>
      ))}
      {children}
    </div>
  </fieldset>{value.offer!=="none" && <p>Chọn {value.limit} ghế cho ưu đãi này.
    {value.gifts.length>0 && <> Ghế tặng (0đ) gồm {value.gifts.join(", ")}.</>}</p>}
    {value.count>value.limit&&<p role="alert">Bỏ bớt {value.count-value.limit} ghế để áp dụng lựa chọn này.</p>}
    <p>{posterGifts}</p></div>;
}
