"use client";
import {useEffect} from "react";
import {usePathname} from "next/navigation";

import {startVisitorPresence} from "../public/visitor-presence.mjs";
import {presencePage} from "../lib/presence-pages";

type VisitorStage="viewing"|"selecting"|"payment";
export function useLiveVisitorPresence(showId:string,stage:VisitorStage,offer="none"){
 const pathname=usePathname();
 const page=presencePage(pathname || "");
 useEffect(()=>{
  if(!page||!showId)return;
  return startVisitorPresence(()=>({page,showId,stage,offer}));
 },[page,pathname,showId,stage,offer]);
}
export function EndedShowPresence({showId}:{showId:string}){
 useLiveVisitorPresence(showId,"viewing");
 return null;
}
export function OtherPublicPresence(){
 const path=usePathname()||"";
 useLiveVisitorPresence(path==="/"||path==="/ve"||path.startsWith("/show/")?"":"site","viewing");
 return null;
}
export function useLiveSalePresence(){
 useEffect(()=>{
  const pulse=()=>{
   if(document.visibilityState!=="visible")return;
   void fetch("/api/staff/live-presence",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}",cache:"no-store"}).catch(()=>{});
  };
  pulse();const timer=window.setInterval(pulse,20000);
  document.addEventListener("visibilitychange",pulse);
  return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",pulse)};
 },[]);
}
