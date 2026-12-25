export type VenueId = "the-bell" | "moana" | "ccc" | "laocai";
export type Seat = { id:string; row:string; number:number; x:number; y:number; zone:string };
export const venues = [
  {id:"the-bell" as const,name:"The Bell Coffee",city:"Sa Pa",address:"Cạnh tu viện cổ Tả Phìn, tổ 2 Hàm Rồng, phường Sa Pa, tỉnh Lào Cai",capacity:500,description:"Điểm check-in bên tu viện cổ Tả Phìn mang dấu ấn gần 100 năm. Sân khấu vòm hoa nhìn ra khoảng sân lát đá, với 500 chỗ ngồi."},
  {id:"moana" as const, name:"Moana Sa Pa",city:"Sa Pa",address:"68 Violet, Sa Pa, Lào Cai",capacity:500,description:"385 ghế vòng cung · 115 ghế hàng sau"},
  {id:"ccc" as const,name:"Không gian Văn hóa Sa Pa – CCC",city:"Sa Pa",address:"002 Phan Xi Păng, Sa Pa, Lào Cai",capacity:500,description:"8 hàng A–H · 500 ghế · lối đi giữa và hai lối đi biên · sân khấu bên phải"},
  {id:"laocai" as const,name:"+1 Extra Music Show Lào Cai",city:"Lào Cai",address:"68P Phú Thịnh, Cam Đường, Lào Cai",capacity:600,description:"15 hàng × 40 ghế · lối đi giữa"}
];
export const zoneColors:Record<string,string>={A:"#ed2839",B:"#b8b7d6",C:"#6bb9bd",D:"#8faf84"};
const zoneFor=(r:number,total:number)=>r<Math.ceil(total*.18)?"A":r<Math.ceil(total*.36)?"B":r<Math.ceil(total*.64)?"C":"D";
export const MAX_SHOW_ROW_SEATS=84;
export const cccRowCounts=[50,50,52,52,68,68,80,80] as const;
export const cccLegacyShowId="dinh-dung-2811";
export function seatsFor(venue:VenueId,counts:Record<string,number>={},showId="",showRows?:Record<string,number>):Seat[]{
 if(showRows)return customShowSeats(venue,showRows,showId);
 const rowCount=(row:string,base:number)=>Number.isSafeInteger(counts[row])&&counts[row]>=2&&counts[row]<=MAX_SHOW_ROW_SEATS?counts[row]:base;
 const out:Seat[]=[];
 if(venue==="laocai"){
   for(let r=0;r<15;r++)for(let n=1;n<=rowCount(String.fromCharCode(65+r),40);n++){const count=rowCount(String.fromCharCode(65+r),40);const half=Math.ceil(count/2);const x=n<=half?7+(n-1)*39/Math.max(1,half-1):55+(n-half-1)*39/Math.max(1,count-half-1);out.push({id:String.fromCharCode(65+r)+String(n).padStart(2,"0"),row:String.fromCharCode(65+r),number:n,x,y:16+r*4.65,zone:zoneFor(r,15)});}
 } else if(venue==="ccc" || venue==="the-bell"){
   if(venue==="ccc" && showId===cccLegacyShowId){
   for(let r=0;r<11;r++)for(let n=1;n<=50;n++){const row=String.fromCharCode(65+r);const count=50;const center=Math.abs(n-(count+1)/2)/Math.max(1,(count-1)/2);const x=10+(10-r)*6.9+4.8*center*center;const y=6+(n-1)*87.22/(count-1);out.push({id:row+String(n).padStart(2,"0"),row,number:n,x,y,zone:zoneFor(r,11)});}
   }else{
    for(let r=0;r<cccRowCounts.length;r++){
     const row=String.fromCharCode(65+r),count=rowCount(row,cccRowCounts[r]),half=Math.floor(count/2),zone=r<2?"A":r<4?"B":r<6?"C":"D";
     for(let n=1;n<=count;n++){
      const center=Math.abs(n-(count+1)/2)/Math.max(1,(count-1)/2);
      const x=10+(cccRowCounts.length-1-r)*69/(cccRowCounts.length-1)+4.8*center*center;
      const y=n<=half?43-(half-n)*34/39:57+(n-half-1)*34/39;
      out.push({id:row+String(n).padStart(2,"0"),row,number:n,x,y,zone});
     }
    }
   }
 }else{
   // Moana: 25 / 35 / 45 premium seats (A-C), 7 further arcs of 40,
   // two existing rear rows of 50 (K-L), and a new rear D row of 15 (M).
   // Preserve every existing seat ID that still exists, including sold K/L seats.
   for(let r=0;r<10;r++){
    const row=String.fromCharCode(65+r);const count=rowCount(row,r===0?25:r===1?35:r===2?45:40);
    for(let n=1;n<=count;n++){
     const angle=Math.PI*.12+(n-1)/(count-1)*(Math.PI*.76);
     const radius=12+r*3.05+Math.min(r,2)*1.45;
     const x=50+radius*Math.cos(angle);
     const y=8+radius*Math.sin(angle)*1.42;
     out.push({id:String.fromCharCode(65+r)+String(n).padStart(2,"0"),row:String.fromCharCode(65+r),number:n,x,y,zone:zoneFor(r,12)});
    }
   }
   for(let r=0;r<2;r++)for(let n=1;n<=rowCount(String.fromCharCode(75+r),50);n++){
    const row=String.fromCharCode(75+r);
    out.push({id:row+String(n).padStart(2,"0"),row,number:n,x:5+(n-1)*89.67/(rowCount(row,50)-1),y:79+r*5.5,zone:"D"});
   }
   for(let n=1;n<=rowCount("M",15);n++){
    out.push({id:"M"+String(n).padStart(2,"0"),row:"M",number:n,x:28+(n-1)*44.1/(rowCount("M",15)-1),y:90.5,zone:"D"});
   }
 }
 return out;
}

/** Full show-specific layout. Row labels and existing fare zones never change. */
export const showRowCodes=Array.from({length:15},(_,i)=>String.fromCharCode(65+i));
export function validShowRows(value:unknown):value is Record<string,number>{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const entries=Object.entries(value);
 return entries.length>0&&entries.length<=15&&entries.every(([row,count])=>showRowCodes.includes(row)&&Number.isSafeInteger(count)&&count>=0&&count<=MAX_SHOW_ROW_SEATS)&&entries.some(([,count])=>count>0);
}
export function rowCountsFor(seats:Seat[]):Record<string,number>{
 return Object.fromEntries(showRowCodes.map(row=>[row,seats.filter(s=>s.row===row).length]));
}
function customShowSeats(venue:VenueId,rows:Record<string,number>,showId:string):Seat[]{
 if(!validShowRows(rows))throw Error("Sơ đồ show không hợp lệ");
 const base=seatsFor(venue,{},showId),baseZones=new Map(base.map(s=>[s.row,s.zone]));
 const active=showRowCodes.filter(row=>rows[row]>0);
 const original=[...new Set(base.map(s=>s.row))];
 // Reuse exactly the approved venue geometry where the number of rows is unchanged.
 if(active.join()===original.join()&&active.every(row=>rows[row]>=2)&&showId!==cccLegacyShowId)return seatsFor(venue,rows,showId);
 const side=venue==="ccc"||venue==="the-bell";
 return active.flatMap((row,r)=>{
  const count=rows[row],half=Math.ceil(count/2),depth=r/Math.max(1,active.length-1);
  const zone=baseZones.get(row)||"D";
  return Array.from({length:count},(_,i)=>{
   const number=i+1,position=count===1?50:number<=half?7+(number-1)*36/Math.max(1,half-1):57+(number-half-1)*36/Math.max(1,count-half-1);
   const curve=side?4.8*Math.pow(Math.abs(position-50)/43,2):0;
   return {id:row+String(number).padStart(2,"0"),row,number,zone,x:side?79-69*depth+curve:position,y:side?position:16+65*depth};
  });
 });
}
