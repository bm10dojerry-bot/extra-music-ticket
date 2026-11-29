"use client";
import {useState} from "react";
import {hasPoster,offers,posterGifts,posterSelection,type Offer} from "../lib/poster-offers";

export function usePosterOffer(showId:string,seats:{id:string;zone:string}[]) {
  const [selection,setSelection]=useState<{id:string;offer:Offer}>({id:showId,offer:"none"});
  const offer=hasPoster(showId)&&selection.id===showId?selection.offer:"none";
  return {offer,count:seats.length,...posterSelection(offer,seats),setOffer:(value:Offer)=>setSelection({id:showId,offer:value})};
}
export function PosterOfferFields({value}:{value:ReturnType<typeof usePosterOffer>}) {
  return <div><fieldset style={{border:0,padding:0,margin:0}}>
    <legend>Ưu đãi (tuỳ chọn)</legend>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%, 145px),1fr))",gap:8}}>
      {(Object.keys(offers) as Offer[]).filter(id=>id!=="none").map(id=>(
        <label key={id} style={{display:"flex",alignItems:"center",gap:8,border:"1px solid #555",borderRadius:8,padding:8,minHeight:44,cursor:"pointer"}}>
          <input type="checkbox" style={{width:"auto"}} checked={value.offer===id}
            onChange={e=>value.setOffer(e.target.checked?id:"none")}/>
          {offers[id].label}
        </label>
      ))}
    </div>
  </fieldset>{value.offer!=="none" && <p>Chọn {value.limit} ghế cho ưu đãi này.
    {value.gifts.length>0 && <> Ghế tặng (0đ) gồm {value.gifts.join(", ")}.</>}</p>}
    {value.count>value.limit&&<p role="alert">Bỏ bớt {value.count-value.limit} ghế để áp dụng lựa chọn này.</p>}
    <p>{posterGifts}</p></div>;
}
