import {defaultShows,loadAllShows} from "./show-data";

export async function openCheckinShows(){
 const managed=await loadAllShows();
 const overridden=new Set(managed.map(show=>show.id));
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"}).format(new Date());
 return [...defaultShows().filter(show=>!overridden.has(show.id)),...managed.filter(show=>show.rawStatus!=="hidden")]
  .filter(show=>show.status!=="ended" && show.date>=today)
  .sort((a,b)=>a.date.localeCompare(b.date));
}
