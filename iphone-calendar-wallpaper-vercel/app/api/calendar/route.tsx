import { ImageResponse } from "@vercel/og";
import SunCalc from "suncalc";
// @ts-ignore
import tzlookup from "tz-lookup";
import { getLocalParts, getTamilDate, moonDays, panchangamEvents, todayPanchangam } from "./astro";
import { DEFAULT_LAT, DEFAULT_LON, DEFAULT_TZ, FOOTER_DEFAULT_EVENTS, months, upcomingBirthdays, upcomingHolidays } from "./data";
import type { FooterItem } from "./data";
import { footerImage } from "./glyphs";
import { FONT, RED, THEMES, monthGrid, readInt } from "./ui";
import type { MoonSets, Theme } from "./ui";

export const runtime = "edge";
export const dynamic = "force-dynamic";
export const preferredRegion = ["bom1"];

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
  const topPad=Math.round(527*designH/1950);   // clears the phone clock and date
  const bottomPad=Math.round(0.105*designH);   // keeps the footer clear of flashlight / camera buttons
  const today={year,month,day};
  let tamilDate:{day:number;month:number}|null=null;
  if(tamilEnabled){try{tamilDate=getTamilDate(today,lat,lon,tz);}catch{tamilDate=null;}}
  const dayOfYear=Math.round((Date.UTC(year,month-1,day)-Date.UTC(year,0,1))/86400000)+1;
  const daysInYear=Math.round((Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000);
  const daysLeft=daysInYear-dayOfYear,percentDone=Math.floor(dayOfYear/daysInYear*100);
  const birthdayParam = searchParams.get("birthday") ?? "";
  // &atime=end (default) | start | both  -> time shown for Amavasai
  const atime=(searchParams.get("atime")||"end").toLowerCase();
  let panchangam:FooterItem[]=[];
  if(tamilEnabled){try{panchangam=panchangamEvents(today,lat,lon,tz,atime);}catch{panchangam=[];}}
  const todayUTC=Date.UTC(year,month-1,day);
  const allEvents: FooterItem[] = [
    ...upcomingHolidays(today, tamilEnabled),
    ...upcomingBirthdays(today, birthdayParam),
    ...panchangam,
  ].sort((a, b) => a.time - b.time);
  // Today's items go under the year (with start/end times); the footer lists what is coming next.
  const todayLines: Array<{name:string;when:string}> = allEvents
    .filter(e => e.time === todayUTC && !panchangam.includes(e))
    .map(e => ({ name: e.name + (e.isBirthday ? " \u{1F382}" : tamilEnabled && e.location ? ` (${e.location})` : ""), when: "" }));
  if (tamilEnabled) { try { todayLines.push(...todayPanchangam(today, tz)); } catch {} }
  // Footer: the next Krithigai, Pournami and Amavasai are always listed; other events fill the rest.
  // Footer window: after today up to the same date next month (e.g. 22 Dec -> 22 Jan).
  const nextMonth = month === 12 ? 1 : month + 1, nextYear = month === 12 ? year + 1 : year;
  const nextDay = Math.min(day, new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate());
  const windowEnd = Date.UTC(nextYear, nextMonth - 1, nextDay);
  const upcoming = allEvents.filter(e => e.time > todayUTC && e.time <= windowEnd);
  const must = new Set<FooterItem>();
  for (const label of ["Krithigai","Pournami","Amavasai"]) {
    const first = upcoming.find(e => panchangam.includes(e) && e.name.startsWith(label));
    if (first) must.add(first);
  }
  const qEv = readInt(searchParams, "events");
  const maxEvents = qEv.value !== null ? Math.min(20, Math.max(3, qEv.value)) : FOOTER_DEFAULT_EVENTS;
  const room = Math.max(0, maxEvents - must.size);
  const others = upcoming.filter(e => !must.has(e)).slice(0, room);
  const footerFull = [...Array.from(must), ...others].sort((a, b) => a.time - b.time);

  // ---- Quarter layout: previous, current, next (and next-to-next) quarters ----
  const qat3 = (searchParams.get("qat") || "").trim() === "3";
  const quarterIdx = today.year * 4 + Math.floor((today.month - 1) / 3);
  const quarters = (qat3 ? [-1, 0, 1] : [-1, 0, 1, 2]).map(o => {
    const idx = quarterIdx + o;
    return { year: Math.floor(idx / 4), q: idx % 4, rel: o };
  });
  const firstYear = quarters[0].year;
  const moonByYear: Record<number, MoonSets | null> = {};
  for (const y of Array.from(new Set(quarters.map(q => q.year)))) {
    moonByYear[y] = null;
    if (tamilEnabled) { try { moonByYear[y] = moonDays(y, lat, lon, tz); } catch { moonByYear[y] = null; } }
  }

  // ---- Fit: the grid shrinks a little if needed; if it would shrink too much, the least important footer events are dropped ----
  const CONTENT_W = 790, CARD_H = 236, SUBYEAR_H = 44, MIN_K = 0.82;
  const nHead = todayLines.length;
  const headH = nHead ? nHead * 32 + 14 : 0;
  const yearH = 46 + 14;
  const estFootLines = (list: FooterItem[]) => {
    let lines = 1, rowW = 0;
    for (const e of list) {
      const w = 13.5 * (e.date.length + 1 + e.name.length) + (e.note ? 10 * e.note.length + 8 : 0)
        + (e.isBirthday ? 30 : e.location ? 14 * (e.location.length + 2) + 6 : 0) + 22;
      if (rowW + w > CONTENT_W && rowW > 0) { lines++; rowW = 0; }
      rowW += w;
    }
    return lines;
  };
  const subYears0 = quarters.filter((q, i) => i > 0 && q.year !== quarters[i - 1].year).length;
  const naturalH0 = quarters.length * CARD_H + subYears0 * SUBYEAR_H;
  let footerEvents = footerFull.slice();
  const footHFor = (list: FooterItem[]) => 54 + estFootLines(list) * 38 + 10;
  const availFor = (list: FooterItem[]) => designH - bottomPad - topPad - yearH - headH - footHFor(list) - 16;
  while (availFor(footerEvents) / naturalH0 < MIN_K && footerEvents.length > 3) {
    // drop the last event that is not one of the reserved Krithigai/Pournami/Amavasai items
    let drop = -1;
    for (let i = footerEvents.length - 1; i >= 0; i--) { if (!must.has(footerEvents[i])) { drop = i; break; } }
    if (drop < 0) break;
    footerEvents.splice(drop, 1);
  }
  const availH = availFor(footerEvents);
  const subYears = quarters.filter((q, i) => i > 0 && q.year !== quarters[i - 1].year).length;
  const naturalH = quarters.length * CARD_H + subYears * SUBYEAR_H;
  let gridK = 1, dayRowH = 26;
  if (availH >= naturalH) {
    if (qat3) dayRowH = Math.max(26, Math.min(38, 26 + Math.floor((availH - naturalH) / quarters.length / 6)));
  } else {
    gridK = Math.max(0.6, availH / naturalH);
  }
  const cardH = CARD_H + 6 * (dayRowH - 26);
  const GRID_H = quarters.length * cardH + subYears * SUBYEAR_H;
  const gridMargin = Math.round(CONTENT_W * (1 - gridK) / 2);

  const solar=SunCalc.getTimes(now,lat,lon),forced=(searchParams.get("theme")||"").toLowerCase();
  const dark=forced==="night"?true:forced==="day"?false:now<solar.sunrise||now>=solar.sunset;
  const t:Theme=dark?THEMES.dark:THEMES.light;
  const todayWeekday=new Date(Date.UTC(year,month-1,day)).getUTCDay();
  const nowMs=now.getTime();
  const secsToMidnight=Math.max(1,86400-(local.hour*3600+local.minute*60+local.second)-1);
  const secsToSun=[solar.sunrise,solar.sunset].map(d=>d.getTime()).filter(ms=>Number.isFinite(ms)&&ms>nowMs).map(ms=>Math.floor((ms-nowMs)/1000));
  const cacheSecs=Math.max(1,Math.min(600,secsToMidnight,...secsToSun));
  const nowIdx = today.year * 12 + today.month;
  const quarterRows: any[] = [];
  quarters.forEach((qt, qi) => {
    if (qi > 0 && qt.year !== quarters[qi - 1].year) {
      quarterRows.push(<div key={"y" + qt.year} style={{width:"100%",height:SUBYEAR_H,flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",color:t.year,fontSize:34,fontWeight:400}}>{qt.year}</div>);
    }
    const qColor = qt.rel < 0 ? t.monthPast : qt.rel === 0 ? t.currentMonthBg : t.monthFuture;
    quarterRows.push(<div key={"q" + qi} style={{display:"flex",width:"100%",height:cardH,flexShrink:0}}>
      {[0, 1, 2].map(mi => {
        const index = qt.q * 3 + mi, name = months[index];
        const cy = qt.year, current = cy === today.year && index + 1 === today.month;
        const rel = cy * 12 + index + 1 - nowIdx;
        const nameColor = current ? t.currentMonthText : rel < 0 ? t.monthPast : t.monthFuture;
        return <div key={name + cy} style={{display:"flex",flexDirection:"column",alignItems:"center",padding:"3px 8px 4px",width:"33.3333%",height:cardH,boxSizing:"border-box"}}>
          <div style={{width:"100%",display:"flex",justifyContent:"center",alignItems:"center",marginBottom:4,position:"relative"}}>
            {mi === 0 ? <div style={{display:"flex",position:"absolute",left:2,top:5,fontSize:15,fontWeight:700,color:qColor}}>{"Q" + (qt.q + 1)}</div> : null}
            <div style={{display:"flex",color:nameColor,background:current?t.currentMonthBg:"transparent",padding:current?"0px 18px":"0px",borderRadius:999,fontSize:22,fontWeight:600}}>{name}</div>
          </div>
          <div style={{display:"flex",width:"100%",height:26,marginBottom:4,alignItems:"center",justifyContent:"center",fontSize:14,fontWeight:700}}>
            <div style={{width:"14%",display:"flex",justifyContent:"center",color:t.wk,fontWeight:700}}>Wk</div>
            {["S","M","T","W","T","F","S"].map((dayName,i)=>{
              const isTodayWeekday=current&&i===todayWeekday,isWeekend=i===0||i===6;
              return <div key={i} style={{width:"12.2857%",height:26,boxSizing:"border-box",display:"flex",alignItems:"center",justifyContent:"center",color:isWeekend?t.weekend:t.weekday,borderRadius:6,fontWeight:700,...(isTodayWeekday?{border:`2px solid ${RED}`}:{})}}>{dayName}</div>;
            })}
          </div>
          {monthGrid(cy,index,today,t,moonByYear[cy]??null,dayRowH)}
        </div>;
      })}
    </div>);
  });
  const image=new ImageResponse(<div style={{width:W,height:H,display:"flex",background:t.bg,paddingLeft:offsetX}}><div style={{width:900,flexShrink:0,height:designH,display:"flex",flexDirection:"column",alignItems:"center",background:t.bg,color:t.text,padding:`${topPad}px 55px ${bottomPad}px`,fontFamily:FONT,boxSizing:"border-box",transform:`scale(${scale})`,transformOrigin:"top left"}}>
    {todayLines.length?<div style={{display:"flex",flexDirection:"column",alignItems:"center",width:"100%",flexShrink:0,marginBottom:14}}>{todayLines.map((l,i)=><div key={i} style={{display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,fontWeight:400,height:30,marginTop:i?4:0}}><div style={{display:"flex",color:t.holName,fontWeight:700}}>{l.name}</div>{l.when?<div style={{display:"flex",color:t.holDate,marginLeft:10}}>{l.when}</div>:null}</div>)}</div>:null}
    <div style={{width:"100%",display:"flex",justifyContent:"center",textAlign:"center",color:t.year,fontSize:36,fontWeight:400,height:46,flexShrink:0,marginBottom:14}}>{firstYear}</div>
    <div style={{display:"flex",width:"100%",flexShrink:0,height:Math.round(GRID_H*gridK)}}><div style={{display:"flex",flexDirection:"column",width:CONTENT_W,height:GRID_H,flexShrink:0,marginLeft:gridMargin,transform:`scale(${gridK})`,transformOrigin:"top left"}}>{quarterRows}</div></div>
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginTop:8}}>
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
    <div style={{display:"flex",justifyContent:"center",marginTop:10,fontSize:24,fontWeight:400,width:"100%",flexWrap:"wrap",rowGap:6}}>
      {footerEvents.map((h,i)=>{
        const dateColor=h.isBirthday?t.evBirth:h.note?t.evAstro:t.holDate;
        return <div key={i} style={{display:"flex",alignItems:"center",margin:"0 10px"}}>
        <div style={{display:"flex",color:dateColor,fontWeight:700}}>{h.date}</div>
        <div style={{display:"flex",color:t.holSep,margin:"0 3px"}}>-</div>
        <div style={{display:"flex",color:t.holName}}>{h.name}</div>
        {h.note?<div style={{display:"flex",color:t.evAstro,marginLeft:8,fontSize:18}}>{h.note}</div>:null}
        {h.isBirthday
          ? <div style={{display:"flex",marginLeft:6,fontSize:21}}>🎂</div>
          : tamilEnabled&&h.location
            ? <div style={{display:"flex",color:t.holDate,marginLeft:6,fontSize:20,fontWeight:700}}>({h.location})</div>
            : null}
        </div>;
      })}
    </div>
  </div></div>,{width:W,height:H});
  return new Response(image.body,{headers:{"Content-Type":"image/png","Cache-Control":`public, max-age=0, s-maxage=${cacheSecs}, stale-while-revalidate=0`}});
}

// ---- END OF FILE route.tsx ----
