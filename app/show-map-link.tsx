export default function ShowMapLink({showId,venue}:{showId:string;venue:string}){
 if(!showId||!["ccc","laocai","the-bell"].includes(venue))return null;
 return <a href={"https://iextra.net/show/"+encodeURIComponent(showId)+"/so-do"} target="_blank" rel="noreferrer">Mở ảnh sơ đồ ghế theo show</a>;
}
