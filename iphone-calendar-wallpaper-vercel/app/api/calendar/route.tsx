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
  const image=new ImageResponse(<div style={{width:"900px",height:"1950px",display:"flex",flexDirection:"column",alignItems:"center",background:t.bg,color:t.text,padding:"480px 55px 45px",fontFamily:FONT,boxSizing:"border-box"}}>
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
  </div>,{width:900,height:1950});
  return new Response(image.body,{headers:{"Content-Type":"image/png","Cache-Control":`public, max-age=0, s-maxage=${cacheSecs}, stale-while-revalidate=0`}});
}
