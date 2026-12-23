export const FONT='"SF Pro Display", "SF Pro", Arial, sans-serif';
export const RED="#FF454B";
export const THEMES={
  light:{bg:"#2B3E2B",text:"#F7F2E4",month:"#F7F2E4",currentMonthBg:"#FFD479",currentMonthText:"#1F2E1F",wk:"#F5E6A8",weekday:"#8FE8BC",weekend:"#FF6B70",weekChipBg:"#456445",weekChipText:"#F7F2E4",curWeekBg:"#F0C65E",curWeekText:"#2B3E2B",footLeft:"#FFD479",footPct:"#8FF2C4",footDot:"#F5E6A8",footTamil:"#FFB199",holDate:"#FFD479",holName:"#F7F2E4",holSep:"#8FA58F",monthPast:"#A7BCA7",monthFuture:"#9FDFFF",starFill:"#FFB199",starText:"#3B1A10",pastDay:"#A3B3A0",year:"#FF9C8F",evBirth:"#FFB6C6",evAstro:"#9FDFFF"},
  dark:{bg:"#08090C",text:"#F5F7FA",month:"#F5F7FA",currentMonthBg:"#FFC857",currentMonthText:"#08090C",wk:"#F5E6A8",weekday:"#8FD3F0",weekend:"#FF6B70",weekChipBg:"#1F4A52",weekChipText:"#D9F3F7",curWeekBg:"#8A6A2F",curWeekText:"#FFF4DC",footLeft:"#FFC857",footPct:"#6FE3C8",footDot:"#6B7482",footTamil:"#FF9EC4",holDate:"#FFC857",holName:"#E6EAF0",holSep:"#6B7482",monthPast:"#8691A3",monthFuture:"#8CE6B4",starFill:"#FF9EC4",starText:"#2A0A18",pastDay:"#7F8999",year:"#FF6B70",evBirth:"#FF9EC4",evAstro:"#8FD3F0"},
};
export type Theme=typeof THEMES.light;
export function sundayWeekNumber(date:Date){
  const year=date.getUTCFullYear(),jan1=new Date(Date.UTC(year,0,1));
  const firstSunday=new Date(Date.UTC(year,0,1-jan1.getUTCDay()));
  return Math.floor((date.getTime()-firstSunday.getTime())/(7*86400000))+1;
}
export type MoonSets={full:Set<string>;news:Set<string>;stars:Set<string>};
export function starSrc(fill:string,stroke:string){
  const R=15,r=8.2,pts:string[]=[];
  for(let i=0;i<10;i++){
    const a=-Math.PI/2+i*Math.PI/5,rad=i%2===0?R:r;
    pts.push(`${(16+rad*Math.cos(a)).toFixed(2)},${(16.6+rad*Math.sin(a)).toFixed(2)}`);
  }
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><polygon points="${pts.join(" ")}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}
export function monthGrid(year:number,monthIndex:number,today:{year:number;month:number;day:number},t:Theme,moons:MoonSets|null,rowH:number){
  const firstDay=new Date(Date.UTC(year,monthIndex,1)).getUTCDay();
  const count=new Date(Date.UTC(year,monthIndex+1,0)).getUTCDate();
  const inToday=year===today.year&&monthIndex+1===today.month;
  const cells:Array<number|null>=[];
  for(let i=0;i<firstDay;i++)cells.push(null);
  for(let d=1;d<=count;d++)cells.push(d);
  while(cells.length%7!==0)cells.push(null);
  const rows=[];
  for(let i=0;i<cells.length;i+=7){
    const weekStart=new Date(Date.UTC(year,monthIndex,1-firstDay+i));
    const days=cells.slice(i,i+7);
    rows.push({week:sundayWeekNumber(weekStart),days,isCurrentWeek:inToday&&days.some(d=>d!==null&&d===today.day)});
  }
  return <div style={{display:"flex",flexDirection:"column",width:"100%",rowGap:2,alignItems:"center"}}>
    {rows.map((row,rowIndex)=><div key={rowIndex} style={{display:"flex",width:"100%",height:rowH,alignItems:"center",justifyContent:"center"}}>
      <div style={{width:"14%",height:26,boxSizing:"border-box",display:"flex",justifyContent:"center",alignItems:"center",color:row.isCurrentWeek?t.curWeekText:t.weekChipText,background:row.isCurrentWeek?t.curWeekBg:t.weekChipBg,borderRadius:6,fontSize:15,fontWeight:700}}>{row.week}</div>
      {row.days.map((d,i)=>{
        const isToday=d!==null&&inToday&&d===today.day;
        return <div key={i} style={{width:"12.2857%",height:rowH,display:"flex",alignItems:"center",justifyContent:"center",color:t.text,fontSize:16,fontWeight:400}}>
          {(()=>{
            const mk=d===null?"":`${monthIndex+1}-${d}`;
            const isFull=!!moons&&moons.full.has(mk),isNew=!!moons&&moons.news.has(mk),isStar=!!moons&&moons.stars.has(mk);
            if(isStar){
              // Krithigai: star with the date inside (gold if it is also Pournami, grey if Amavasai)
              const fill=isFull?"#FFE98A":isNew?"#8D98A6":t.starFill;
              const txt=isFull?"#4A3A00":isNew?"#FFFFFF":t.starText;
              const sz=isToday?28:32;
              const star=<div style={{width:sz,height:sz,display:"flex",alignItems:"center",justifyContent:"center",position:"relative"}}>
                <img src={starSrc(fill,isToday?"#FFFFFF":"rgba(0,0,0,0.25)")} width={sz} height={sz} style={{position:"absolute",left:0,top:0}} />
                <div style={{display:"flex",fontSize:isToday?11:12,fontWeight:700,color:txt,marginTop:2}}>{d}</div>
              </div>;
              return isToday?<div style={{width:30,height:30,display:"flex",alignItems:"center",justifyContent:"center",background:RED,borderRadius:999}}>{star}</div>:star;
            }
            if(isFull||isNew){
              const sz=isToday?22:25;
              const disc=<div style={{width:sz,height:sz,borderRadius:999,boxSizing:"border-box",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:700,color:isFull?"#4A3A00":"#FFFFFF",background:isFull?"#FFE98A":"#5B6673",border:isFull?"2px solid #FFF8D0":`2px solid ${isToday?"#FFFFFF":"#9FB4C8"}`}}>{d}</div>;
              return isToday?<div style={{width:28,height:28,display:"flex",alignItems:"center",justifyContent:"center",background:RED,borderRadius:999}}>{disc}</div>:disc;
            }
            if(isToday)return <div style={{width:28,height:28,display:"flex",alignItems:"center",justifyContent:"center",background:RED,borderRadius:999,color:"#FFFFFF",fontWeight:700}}>{d}</div>;
            if(d===null)return "";
            const isPast=year*10000+(monthIndex+1)*100+d<today.year*10000+today.month*100+today.day;
            return isPast?<div style={{display:"flex",color:t.pastDay}}>{d}</div>:d;
          })()}
        </div>;
      })}
    </div>)}
  </div>;
}
export function readInt(params:URLSearchParams,name:string){
  const raw=(params.get(name)??"").trim();
  if(raw==="")return {value:null as number|null,bad:false};
  if(!/^-?\d+$/.test(raw))return {value:null as number|null,bad:true};
  const value=Number(raw);
  return {value:Number.isSafeInteger(value)?value:null,bad:!Number.isSafeInteger(value)};
}

// ---- END OF FILE ui.tsx ----
