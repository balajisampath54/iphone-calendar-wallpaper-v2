import { ImageResponse } from "@vercel/og";
import SunCalc from "suncalc";
// @ts-ignore
import tzlookup from "tz-lookup";
import { TAMIL_SHAPES, LATIN_SHAPES } from "./glyphs";

export const runtime = "edge";
export const dynamic = "force-dynamic";
export const preferredRegion = ["bom1"];

const DEFAULT_TZ = "Asia/Kolkata";
const DEFAULT_LAT = 28.49;
const DEFAULT_LON = 77.09;
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const HOLIDAY_WINDOW_DAYS = 28;
const HOLIDAY_MAX_LINES = 6;
type Region = "TN" | "DL" | "HR";
type Holiday = { month: number; day: number; name: string; regions?: Region[] };
const NATIONAL: Holiday[] = [
  { month: 1, day: 26, name: "Republic Day" },
  { month: 8, day: 15, name: "Independence Day" },
  { month: 10, day: 2, name: "Gandhi Jayanti" },
];
// Review yearly against official state government gazette notifications.
const STATE: Record<number, Holiday[]> = {
  2026: [
    [1,1,"New Year",["TN"]], [1,15,"Pongal",["TN"]], [1,16,"Thiruvalluvar Day",["TN"]],
    [1,17,"Uzhavar Thirunal",["TN"]], [1,23,"Chhotu Ram Jayanti",["HR"]],
    [2,1,"Thaipusam",["TN"]], [3,4,"Holi",["DL","HR"]],
    [3,19,"Telugu New Year",["TN"]], [3,21,"Id-ul-Fitr",["TN","DL"]],
    [3,23,"Shaheedi Diwas",["HR"]], [3,26,"Ram Navami",["DL","HR"]],
    [3,31,"Mahavir Jayanti",["TN","DL","HR"]],
    [4,3,"Good Friday",["TN","DL"]], [4,14,"Tamil New Year",["TN"]],
    [4,14,"Ambedkar Jayanti",["HR"]], [5,1,"May Day",["TN"]],
    [5,1,"Buddha Purnima",["DL"]], [5,27,"Bakrid",["DL","HR"]],
    [5,28,"Bakrid",["TN"]], [6,17,"Maharana Pratap Jayanti",["HR"]],
    [6,26,"Muharram",["TN","DL"]], [6,29,"Sant Kabir Jayanti",["HR"]],
    [7,31,"Udham Singh Martyrdom",["HR"]], [8,26,"Milad-un-Nabi",["TN","DL"]],
    [8,28,"Raksha Bandhan",["HR"]], [9,4,"Janmashtami",["TN","DL","HR"]],
    [9,14,"Vinayakar Chaturthi",["TN"]], [9,23,"Haryana War Heroes Day",["HR"]],
    [10,19,"Ayudha Pooja",["TN"]], [10,20,"Dussehra",["TN","DL","HR"]],
    [10,26,"Valmiki Jayanti",["DL","HR"]], [11,8,"Diwali",["TN","DL"]],
    [11,9,"Vishwakarma Day",["HR"]], [11,24,"Guru Nanak Jayanti",["DL","HR"]],
    [12,25,"Christmas",["TN","DL","HR"]],
  ].map(([month,day,name,regions]) => ({month: month as number, day: day as number, name: name as string, regions: regions as Region[]})),
  2027: [
    [1,1,"New Year",["TN"]], [1,15,"Pongal",["TN"]], [1,16,"Thiruvalluvar Day",["TN"]],
    [1,17,"Uzhavar Thirunal",["TN"]], [1,22,"Thaipusam",["TN"]],
    [3,10,"Id-ul-Fitr",["TN","DL"]], [3,23,"Holi",["DL"]],
    [3,26,"Good Friday",["TN","DL"]], [4,7,"Telugu New Year",["TN"]],
    [4,14,"Tamil New Year",["TN"]], [4,15,"Ram Navami",["DL"]],
    [4,19,"Mahavir Jayanti",["TN","DL"]], [5,1,"May Day",["TN"]],
    [5,17,"Bakrid",["TN","DL"]], [5,20,"Buddha Purnima",["DL"]],
    [6,15,"Muharram",["TN"]], [6,16,"Muharram",["DL"]],
    [8,15,"Milad-un-Nabi",["TN","DL"]], [8,25,"Janmashtami",["TN","DL"]],
    [9,4,"Vinayakar Chaturthi",["TN"]], [10,8,"Ayudha Pooja",["TN"]],
    [10,9,"Dussehra",["TN","DL"]], [10,28,"Deepavali",["TN"]],
    [10,29,"Diwali",["DL"]], [11,14,"Guru Nanak Jayanti",["DL"]],
    [12,25,"Christmas",["TN","DL"]],
  ].map(([month,day,name,regions]) => ({month: month as number, day: day as number, name: name as string, regions: regions as Region[]})),
};
function upcomingHolidays(from: {year:number;month:number;day:number}, tamilEnabled:boolean) {
  const start = Date.UTC(from.year,from.month-1,from.day);
  const end = start + HOLIDAY_WINDOW_DAYS*86400000;
  const entries = [from.year,from.year+1].flatMap(y =>
    [...NATIONAL,...(tamilEnabled ? STATE[y]??[] : [])]
      .map(h => ({...h,time:Date.UTC(y,h.month-1,h.day)}))
  ).filter(h => h.time>=start && h.time<=end);

  // Combine the same holiday on the same date across regions.
  const grouped = new Map<string, typeof entries[number]>();
  for (const h of entries) {
    const key = `${h.time}:${h.name.toLowerCase()}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.regions = Array.from(new Set([...(existing.regions??[]),...(h.regions??[])]));
    } else {
      grouped.set(key,{...h,regions:h.regions ? [...h.regions] : undefined});
    }
  }
  const allRegions: Region[] = ["TN","DL","HR"];
  return Array.from(grouped.values())
    .sort((a,b)=>a.time-b.time||a.name.localeCompare(b.name))
    .slice(0,HOLIDAY_MAX_LINES)
    .map(h => {
      const regions = h.regions ?? [];
      let location = "";
      if (tamilEnabled && regions.length > 0 && !allRegions.every(r=>regions.includes(r))) {
        if (regions.includes("DL") && regions.includes("HR") && regions.length===2) location="NCR";
        else if (regions.length===1) location=regions[0];
        else location=regions.join("/");
      }
      return {
        date: String(h.day).padStart(2,"0"),
        name: h.name,
        location,
        time: h.time,
        isBirthday: false,
      };
    });
}

const MONTH_NUMBER: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function upcomingBirthdays(
  from: { year: number; month: number; day: number },
  raw: string
) {
  const start = Date.UTC(from.year, from.month - 1, from.day);
  const end = start + HOLIDAY_WINDOW_DAYS * 86400000;

  // Clean: any separator/newline/underscore/plus becomes a space,
  // then split before every "DD-Mon" so names can have several words.
  const cleaned = (raw || "")
    .replace(/[;,|_+\n\r\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned
    .split(/\s(?=\d{1,2}-[A-Za-z]{3}(?:\s|$))/)
    .map((entry) => {
      const match = entry.match(/^(\d{1,2})-([A-Za-z]{3})\s+(.+)$/);
      if (!match) return null;

      const day = Number(match[1]);
      const month = MONTH_NUMBER[match[2].toLowerCase()];
      const name = match[3].trim();
      if (!month || !name || day < 1 || day > 31) return null;

      let year = from.year;
      let time = Date.UTC(year, month - 1, day);
      if (time < start) {
        year += 1;
        time = Date.UTC(year, month - 1, day);
      }

      const check = new Date(time);
      if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day
      ) return null;
      if (time < start || time > end) return null;

      return {
        date: String(day).padStart(2, "0"),
        name,
        location: "🎂",
        time,
        isBirthday: true,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}
const TAMIL_MONTHS = ["சித்திரை","வைகாசி","ஆனி","ஆடி","ஆவணி","புரட்டாசி","ஐப்பசி","கார்த்திகை","மார்கழி","தை","மாசி","பங்குனி"];
function getTropicalSunLongitude(date:Date):number {
  const jd=date.getTime()/86400000+2440587.5,T=(jd-2451545)/36525,rad=Math.PI/180;
  const L0=280.46646+T*(36000.76983+T*0.0003032);
  const M=357.52911+T*(35999.05029-0.0001537*T);
  const C=Math.sin(M*rad)*(1.914602-T*(0.004817+0.000014*T))+Math.sin(2*M*rad)*(0.019993-0.000101*T)+Math.sin(3*M*rad)*0.000289;
  const omega=125.04-1934.136*T;
  return ((L0+C-0.00569-0.00478*Math.sin(omega*rad))%360+360)%360;
}
function getSunSign(date:Date):number {
  const year=date.getUTCFullYear()+date.getUTCMonth()/12;
  return Math.floor(((getTropicalSunLongitude(date)-(23.85675+(year-2000)*0.013968)+360)%360)/30);
}
function getLocalParts(now:Date,tz:string) {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric",second:"numeric",hourCycle:"h23"}).formatToParts(now);
  const get=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
  return {year:get("year"),month:get("month"),day:get("day"),hour:get("hour"),minute:get("minute"),second:get("second")};
}
function localDateToUTC(year:number,month:number,day:number,hour:number,tz:string):Date {
  let result=Date.UTC(year,month-1,day,hour);
  for(let i=0;i<3;i++) {
    const p=getLocalParts(new Date(result),tz);
    const represented=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);
    result+=Date.UTC(year,month-1,day,hour)-represented;
  }
  return new Date(result);
}
function getDateKey(date:Date,tz:string):string {
  const p=getLocalParts(date,tz);
  return [p.year,String(p.month).padStart(2,"0"),String(p.day).padStart(2,"0")].join("-");
}
function addLocalDays(key:string,amount:number):string {
  const [y,m,d]=key.split("-").map(Number),date=new Date(Date.UTC(y,m-1,d+amount));
  return [date.getUTCFullYear(),String(date.getUTCMonth()+1).padStart(2,"0"),String(date.getUTCDate()).padStart(2,"0")].join("-");
}
function findPreviousSankranti(target:Date,currentSign:number):Date {
  const six=21600000;let high=target.getTime(),low=high-six,found=false;
  for(let i=0;i<200;i++){if(getSunSign(new Date(low))!==currentSign){found=true;break;}high=low;low-=six;}
  if(!found)throw new Error("Unable to find previous Sankranti");
  for(let i=0;i<45;i++){const mid=(low+high)/2;if(getSunSign(new Date(mid))===currentSign)high=mid;else low=mid;}
  return new Date(high);
}
function getTamilDate(selected:{year:number;month:number;day:number},lat:number,lon:number,tz:string) {
  const target=localDateToUTC(selected.year,selected.month,selected.day,12,tz);
  const sign=getSunSign(target),sankranti=findPreviousSankranti(target,sign);
  const ingressKey=getDateKey(sankranti,tz),p=getLocalParts(sankranti,tz);
  const sunset=SunCalc.getTimes(localDateToUTC(p.year,p.month,p.day,12,tz),lat,lon).sunset;
  const monthStart=sankranti.getTime()<sunset.getTime()?ingressKey:addLocalDays(ingressKey,1);
  const [sy,sm,sd]=monthStart.split("-").map(Number);
  const day=Math.round((Date.UTC(selected.year,selected.month-1,selected.day)-Date.UTC(sy,sm-1,sd))/86400000)+1;
  return {day,month:sign};
}
function footerImage(
  parts: Array<{ text: string; color: string }>,
  tamil: { index: number; color: string } | null,
  height: number
) {
  let x = 0;
  let body = "";
  for (const part of parts) {
    for (const ch of part.text) {
      const g = LATIN_SHAPES[ch];
      if (!g) continue;
      if (g[1]) body += `<g transform="translate(${x} 0)" fill="${part.color}">${g[1]}</g>`;
      x += g[0];
    }
  }
  if (tamil) {
    const [w, d] = TAMIL_SHAPES[tamil.index];
    body += `<g transform="translate(${x} 0)" fill="${tamil.color}">${d}</g>`;
    x += w;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -100 ${x} 135">` + body + `</svg>`;
  const b64 = btoa(unescape(encodeURIComponent(svg)));
  return {
    src: "data:image/svg+xml;base64," + b64,
    width: Math.round((x * height) / 135),
    height,
  };
}

const FONT='"SF Pro Display", "SF Pro", Arial, sans-serif';
const RED="#FF454B";
const THEMES={
  light:{bg:"#2B3E2B",text:"#F7F2E4",month:"#F7F2E4",currentMonthBg:"#FFD479",currentMonthText:"#1F2E1F",wk:"#F5E6A8",weekday:"#8FE8BC",weekend:"#FF6B70",weekChipBg:"#456445",weekChipText:"#F7F2E4",curWeekBg:"#F0C65E",curWeekText:"#2B3E2B",footLeft:"#FFD479",footPct:"#8FF2C4",footDot:"#F5E6A8",footTamil:"#FFB199",holDate:"#FFD479",holName:"#F7F2E4",holSep:"#8FA58F"},
  dark:{bg:"#08090C",text:"#F5F7FA",month:"#F5F7FA",currentMonthBg:"#FFC857",currentMonthText:"#08090C",wk:"#F5E6A8",weekday:"#8FD3F0",weekend:"#FF6B70",weekChipBg:"#1F4A52",weekChipText:"#D9F3F7",curWeekBg:"#8A6A2F",curWeekText:"#FFF4DC",footLeft:"#FFC857",footPct:"#6FE3C8",footDot:"#6B7482",footTamil:"#FF9EC4",holDate:"#FFC857",holName:"#E6EAF0",holSep:"#6B7482"},
};
type Theme=typeof THEMES.light;
function sundayWeekNumber(date:Date){
  const year=date.getUTCFullYear(),jan1=new Date(Date.UTC(year,0,1));
  const firstSunday=new Date(Date.UTC(year,0,1-jan1.getUTCDay()));
  return Math.floor((date.getTime()-firstSunday.getTime())/(7*86400000))+1;
}
function monthGrid(year:number,monthIndex:number,today:{year:number;month:number;day:number},t:Theme){
  const firstDay=new Date(Date.UTC(year,monthIndex,1)).getUTCDay();
  const count=new Date(Date.UTC(year,monthIndex+1,0)).getUTCDate();
  const cells:Array<number|null>=[];
  for(let i=0;i<firstDay;i++)cells.push(null);
  for(let d=1;d<=count;d++)cells.push(d);
  while(cells.length%7!==0)cells.push(null);
  const rows=[];
  for(let i=0;i<cells.length;i+=7){
    const weekStart=new Date(Date.UTC(year,monthIndex,1-firstDay+i));
    const days=cells.slice(i,i+7);
    rows.push({week:sundayWeekNumber(weekStart),days,isCurrentWeek:monthIndex+1===today.month&&days.some(d=>d!==null&&d===today.day)});
  }
  return <div style={{display:"flex",flexDirection:"column",width:"100%",rowGap:3,alignItems:"center"}}>
    {rows.map((row,rowIndex)=><div key={rowIndex} style={{display:"flex",width:"100%",height:28,alignItems:"center",justifyContent:"center"}}>
      <div style={{width:"14%",height:26,boxSizing:"border-box",display:"flex",justifyContent:"center",alignItems:"center",color:row.isCurrentWeek?t.curWeekText:t.weekChipText,background:row.isCurrentWeek?t.curWeekBg:t.weekChipBg,borderRadius:6,fontSize:15,fontWeight:700}}>{row.week}</div>
      {row.days.map((d,i)=>{
        const isToday=d!==null&&year===today.year&&monthIndex+1===today.month&&d===today.day;
        return <div key={i} style={{width:"12.2857%",height:28,display:"flex",alignItems:"center",justifyContent:"center",color:t.text,fontSize:16,fontWeight:400}}>
          {isToday?<div style={{width:28,height:28,display:"flex",alignItems:"center",justifyContent:"center",background:RED,borderRadius:999,color:"#FFFFFF",fontWeight:700}}>{d}</div>:d??""}
        </div>;
      })}
    </div>)}
  </div>;
}
function readInt(params:URLSearchParams,name:string){
  const raw=(params.get(name)??"").trim();
  if(raw==="")return {value:null as number|null,bad:false};
  if(!/^-?\d+$/.test(raw))return {value:null as number|null,bad:true};
  const value=Number(raw);
  return {value:Number.isSafeInteger(value)?value:null,bad:!Number.isSafeInteger(value)};
}
export async function GET(request:Request){
  const {searchParams}=new URL(request.url);
  const tamilEnabled=(searchParams.get("tamil")||"").toLowerCase()==="true";
  const latParam=(searchParams.get("lat")??"").trim(),lonParam=(searchParams.get("lon")??"").trim();
  const hasCoords=latParam!==""&&lonParam!=="";
  const rawLat=hasCoords?Number(latParam):DEFAULT_LAT,rawLon=hasCoords?Number(lonParam):DEFAULT_LON;
  if(!Number.isFinite(rawLat)||!Number.isFinite(rawLon)||Math.abs(rawLat)>90||Math.abs(rawLon)>180)
    return new Response("Invalid coordinates. lat must be -90..90 and lon -180..180.",{status:400});
  const lat=Math.round(rawLat*100)/100,lon=Math.round(rawLon*100)/100;
  let tz=DEFAULT_TZ;
  try{tz=tzlookup(lat,lon);}catch{tz=DEFAULT_TZ;}
  const now=new Date(),local=getLocalParts(now,tz);
  const qDay=readInt(searchParams,"day"),qMonth=readInt(searchParams,"month"),qYear=readInt(searchParams,"year");
  if(qDay.bad||qMonth.bad||qYear.bad)return new Response("Invalid date. day, month and year must be whole numbers.",{status:400});
  const month=qMonth.value??local.month,year=qYear.value??local.year;
  if(month<1||month>12)return new Response("Invalid month. Use 1 to 12.",{status:400});
  if(year<1900||year>2200)return new Response("Invalid year. Use 1900 to 2200.",{status:400});
  const daysInMonth=new Date(Date.UTC(year,month,0)).getUTCDate();
  const day=qDay.value===null?Math.min(local.day,daysInMonth):qDay.value;
  if(day<1||day>daysInMonth)return new Response(`Invalid day. That month has ${daysInMonth} days.`,{status:400});
  // ---- Image size (any device): &width=1290&height=2796 ----
  const qW=readInt(searchParams,"width"),qH=readInt(searchParams,"height");
  if(qW.bad||qH.bad)return new Response("Invalid size. width and height must be whole numbers.",{status:400});
  const W=qW.value??900,H=qH.value??1950;
  if(W<300||W>2000||H<600||H>4500)return new Response("Invalid size. width must be 300-2000 and height 600-4500.",{status:400});
  // The design is drawn on a 900x1950 canvas and scaled to fit the requested size.
  // Short screens are fitted by height so nothing is cut off; the design is centred.
  const scale=Math.min(W/900,H/1950),designH=Math.round(H/scale),offsetX=Math.round((W-900*scale)/2);
  const topPad=Math.round(480*designH/1950);
  const today={year,month,day};
  let tamilDate:{day:number;month:number}|null=null;
  if(tamilEnabled){try{tamilDate=getTamilDate(today,lat,lon,tz);}catch{tamilDate=null;}}
  const dayOfYear=Math.round((Date.UTC(year,month-1,day)-Date.UTC(year,0,1))/86400000)+1;
  const daysInYear=Math.round((Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000);
  const daysLeft=daysInYear-dayOfYear,percentDone=Math.floor(dayOfYear/daysInYear*100);
  const birthdayParam = searchParams.get("birthday") ?? "";
  const footerEvents = [
    ...upcomingHolidays(today, tamilEnabled),
    ...upcomingBirthdays(today, birthdayParam),
  ]
    .sort((a, b) => a.time - b.time)
    .slice(0, HOLIDAY_MAX_LINES);

  const solar=SunCalc.getTimes(now,lat,lon),forced=(searchParams.get("theme")||"").toLowerCase();
  const dark=forced==="night"?true:forced==="day"?false:now<solar.sunrise||now>=solar.sunset;
  const t:Theme=dark?THEMES.dark:THEMES.light;
  const todayWeekday=new Date(Date.UTC(year,month-1,day)).getUTCDay();
  const nowMs=now.getTime();
  const secsToMidnight=Math.max(1,86400-(local.hour*3600+local.minute*60+local.second)-1);
  const secsToSun=[solar.sunrise,solar.sunset].map(d=>d.getTime()).filter(ms=>Number.isFinite(ms)&&ms>nowMs).map(ms=>Math.floor((ms-nowMs)/1000));
  const cacheSecs=Math.max(1,Math.min(600,secsToMidnight,...secsToSun));
  const monthCards=months.map((name,index)=>{
    const current=index+1===today.month;
    return <div key={name} style={{display:"flex",flexDirection:"column",alignItems:"center",padding:"5px 8px 7px",width:"33.3333%",height:256,boxSizing:"border-box"}}>
      <div style={{width:"100%",display:"flex",justifyContent:"center",marginBottom:8}}>
        <div style={{display:"flex",color:current?t.currentMonthText:t.month,background:current?t.currentMonthBg:"transparent",padding:current?"0px 18px":"0px",borderRadius:999,fontSize:22,fontWeight:600}}>{name}</div>
      </div>
      <div style={{display:"flex",width:"100%",height:28,marginBottom:5,alignItems:"center",justifyContent:"center",fontSize:14,fontWeight:700}}>
        <div style={{width:"14%",display:"flex",justifyContent:"center",color:t.wk,fontWeight:700}}>Wk</div>
        {["S","M","T","W","T","F","S"].map((dayName,i)=>{
          const isTodayWeekday=current&&i===todayWeekday,isWeekend=i===0||i===6;
          return <div key={i} style={{width:"12.2857%",height:26,boxSizing:"border-box",display:"flex",alignItems:"center",justifyContent:"center",color:isWeekend?t.weekend:t.weekday,borderRadius:6,fontWeight:700,...(isTodayWeekday?{border:`2px solid ${RED}`}:{})}}>{dayName}</div>;
        })}
      </div>
      {monthGrid(year,index,today,t)}
    </div>;
  });
  const image=new ImageResponse(<div style={{width:W,height:H,display:"flex",background:t.bg,paddingLeft:offsetX}}><div style={{width:900,flexShrink:0,height:designH,display:"flex",flexDirection:"column",alignItems:"center",background:t.bg,color:t.text,padding:`${topPad}px 55px 45px`,fontFamily:FONT,boxSizing:"border-box",transform:`scale(${scale})`,transformOrigin:"top left"}}>
    <div style={{width:"100%",display:"flex",justifyContent:"center",textAlign:"center",color:RED,fontSize:44,fontWeight:400,marginBottom:26}}>{year}</div>
    <div style={{display:"flex",flexWrap:"wrap",alignContent:"flex-start",justifyContent:"center",width:"100%"}}>{monthCards}</div>
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",marginTop:8}}>
      {(() => {
        const sep = " · ";
        const parts = [
          { text: `${daysLeft}d left`, color: t.footLeft },
          { text: sep, color: t.footDot },
          { text: `${percentDone}%`, color: t.footPct },
        ];
        if (tamilDate) {
          parts.push({ text: sep, color: t.footDot });
          parts.push({ text: `${tamilDate.day}-`, color: t.footTamil });
        }
        const img = footerImage(parts, tamilDate ? { index: tamilDate.month, color: t.footTamil } : null, 46);
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={img.src} width={img.width} height={img.height} />;
      })()}
    </div>
    <div style={{display:"flex",justifyContent:"center",marginTop:10,fontSize:24,fontWeight:400,width:"100%",flexWrap:"wrap",rowGap:8}}>
      {footerEvents.map((h,i)=><div key={i} style={{display:"flex",alignItems:"center"}}>
        {i>0?<div style={{display:"flex",margin:"0 12px",color:t.holSep}}>,</div>:null}
        <div style={{display:"flex",color:t.holDate}}>{h.date}</div>
        <div style={{display:"flex",color:t.holSep,margin:"0 2px"}}>-</div>
        <div style={{display:"flex",color:t.holName}}>{h.name}</div>
        {h.isBirthday
          ? <div style={{display:"flex",marginLeft:6,fontSize:21}}>🎂</div>
          : tamilEnabled&&h.location
            ? <div style={{display:"flex",color:t.holDate,marginLeft:6,fontSize:20,fontWeight:700}}>({h.location})</div>
            : null}
      </div>)}
    </div>
  </div></div>,{width:W,height:H});
  return new Response(image.body,{headers:{"Content-Type":"image/png","Cache-Control":`public, max-age=0, s-maxage=${cacheSecs}, stale-while-revalidate=0`}});
}