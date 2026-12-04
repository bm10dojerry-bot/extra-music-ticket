export type LiveRegion={country:string;region:string;city:string;latitude:number|null;longitude:number|null};
export type LivePageRow={page:string;label:string;region:LiveRegion|null;stage:"viewing"|"selecting"|"payment";sessions:number};
export type LivePageReport={checkedAt:string;rows:LivePageRow[]};
export const regionKey=(region:LiveRegion|null)=>region?JSON.stringify([region.country,region.region,region.city]):"unknown";
const names=new Intl.DisplayNames(["vi"],{type:"region"});
export function regionLabel(region:LiveRegion|null){
 if(!region)return "Chưa xác định khu vực";
 const country=names.of(region.country)||region.country;
 return [region.city||region.region,country].filter(Boolean).join(" · ");
}
export function summarizeLivePages(rows:LivePageRow[]){
 const pages=new Map<string,{label:string;page:string;viewing:number;selecting:number;payment:number;total:number}>();
 const areas=new Map<string,{region:LiveRegion|null;sessions:number}>();
 let total=0;
 for(const row of rows){
  const key=JSON.stringify([row.page,row.label]);
  const page=pages.get(key)||{label:row.label,page:row.page,viewing:0,selecting:0,payment:0,total:0};
  page[row.stage]+=row.sessions;page.total+=row.sessions;pages.set(key,page);
  const id=regionKey(row.region),area=areas.get(id)||{region:row.region,sessions:0};
  if(row.region?.latitude!=null&&row.region.longitude!=null)area.region=row.region;
  area.sessions+=row.sessions;areas.set(id,area);
  total+=row.sessions;
 }
 return {total,pages:[...pages.values()].sort((a,b)=>b.total-a.total||a.label.localeCompare(b.label,"vi")),
  areas:[...areas.values()].sort((a,b)=>b.sessions-a.sessions||regionLabel(a.region).localeCompare(regionLabel(b.region),"vi"))};
}
export function rowsForMap(rows:LivePageRow[],scope:"site"|"vietnam"|"world"){
 if(scope==="vietnam")return rows.filter(row=>row.region?.country==="VN");
 if(scope==="world")return rows.map(row=>({...row,region:row.region?{
  country:row.region.country,region:"",city:"",latitude:null,longitude:null,
 }:null}));
 return rows;
}
// Natural Earth 1, using the same scale and translation as the bundled land outlines.
export function liveMapPoint(region:LiveRegion|null){
 if(region?.latitude==null||region.longitude==null)return null;
 const latitude=region.latitude*Math.PI/180,longitude=region.longitude*Math.PI/180;
 const p2=latitude*latitude,p4=p2*p2;
 const x=longitude*(.8707-.131979*p2+p4*(-.013791+p4*(.003971*p2-.001529*p4)));
 const y=latitude*(1.007226+p2*(.015085+p4*(-.044475+.028874*p2-.005916*p4)));
 return {x:400+145.0501960949437*x,y:239.41623551536887-145.0501960949437*y};
}
