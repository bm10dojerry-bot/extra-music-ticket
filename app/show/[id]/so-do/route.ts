import {NextResponse} from "next/server";
import {loadShows} from "../../../../lib/show-data";

export const dynamic="force-dynamic";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 const show=(await loadShows()).find(item=>item.id===id);
 if(!show)return NextResponse.json({error:"Không tìm thấy show"},{status:404});
 const url=new URL("/show/"+encodeURIComponent(id),"https://iextra.net");
 if(show.status==="announced" && ["ccc","laocai","the-bell"].includes(show.venue)){
  url.pathname="/api/public/seat-map/"+show.venue;
  url.searchParams.set("show",id);
 }
 return NextResponse.redirect(url,{status:307,headers:{"Cache-Control":"no-store"}});
}
