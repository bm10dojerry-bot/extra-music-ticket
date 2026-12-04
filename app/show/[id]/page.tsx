import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {loadShows} from "../../../lib/show-data";
import {venues} from "../../../lib/venues";
import {formatShowDate} from "../../../lib/shows";
import {EndedShowPresence} from "../../live-presence";
import ShowLanding from "./show-landing";
type Props={params:Promise<{id:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {id}=await params;const show=(await loadShows()).find(s=>s.id===id);
 if(!show)return {title:"Show không tồn tại | +1 EXTRA"};
 const showName=show.title.toLowerCase().includes(show.artist.toLowerCase())?show.title:show.artist+" – "+show.title;
 const ended=show.status==="ended";
 const title=showName+(ended?" | Đã kết thúc · +1 EXTRA":" | Đặt vé +1 EXTRA");
 const date=formatShowDate(show.date);
 const venue=venues.find(v=>v.id===show.venue)?.name;
 const description=showName+" ngày "+date+(venue?" tại "+venue:"")+". "+(ended?"Đêm diễn đã kết thúc. Xem lịch các đêm diễn tiếp theo của +1 EXTRA MUSIC SHOW.":"Xem sơ đồ ghế, giá vé, chọn chỗ và nhận vé điện tử QR trực tiếp từ +1 EXTRA MUSIC SHOW.");
 return {title,description,alternates:{canonical:"https://iextra.net/show/"+encodeURIComponent(id)},openGraph:{title,description,url:"https://iextra.net/show/"+encodeURIComponent(id),images:show.posterUrl?[{url:show.posterUrl}]:undefined}};
}
export default async function Page({params}:Props){
 const {id}=await params;const show=(await loadShows()).find(s=>s.id===id);
 if(!show)notFound();
 if(show.status==="ended"){
  const venue=venues.find(v=>v.id===show.venue);
  return <main className="extra-show-page">
   <EndedShowPresence showId={id}/>
   <header className="extra-show-header"><a className="extra-show-brand" href="/">+1 <b>EXTRA</b> MUSIC SHOW</a></header>
   <section className="extra-show-intro" aria-labelledby="ended-show-title">
    <div>
     <span className="extra-show-eyebrow">Đêm diễn đã kết thúc</span>
     <h1 id="ended-show-title">{show.title}</h1>
     <p>{show.artist} · <time dateTime={show.date}>{formatShowDate(show.date)}</time></p>
     {venue&&<p><strong>{venue.name}</strong><br/>{venue.address}</p>}
     <a className="extra-show-main-cta" href="/#lich-show">Xem lịch các đêm diễn</a>
    </div>
    {show.posterUrl&&<img src={show.posterUrl} alt={"Poster "+show.title} style={{width:"100%",maxHeight:"65vh",objectFit:"contain"}}/>}
   </section>
  </main>;
 }
 return <ShowLanding show={show}/>;
}
