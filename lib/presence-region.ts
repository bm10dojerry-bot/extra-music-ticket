export function approximateRegion(headers:Headers,allowed:boolean){
 if(!allowed)return null;
 const country=headers.get("x-vercel-ip-country")||"";
 if(!/^[A-Z]{2}$/.test(country)||country==="XX")return null;
 const region=(headers.get("x-vercel-ip-country-region")||"").slice(0,16);
 let city="";
 try{city=decodeURIComponent(headers.get("x-vercel-ip-city")||"").replace(/[\u0000-\u001f]/g,"").slice(0,80)}catch{}
 function coordinate(name:string,limit:number){
  const raw=headers.get("x-vercel-ip-"+name);
  if(!raw?.trim())return null;
  const coordinate=Number(raw);
  return Number.isFinite(coordinate)&&Math.abs(coordinate)<=limit?Math.round(coordinate*10)/10:null;
 }
 return {country,region,city,latitude:coordinate("latitude",90),longitude:coordinate("longitude",180)};
}
