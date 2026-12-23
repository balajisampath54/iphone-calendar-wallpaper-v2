import { ImageResponse } from "@vercel/og";
import SunCalc from "suncalc";
// @ts-ignore
import tzlookup from "tz-lookup";

export const runtime = "edge";
export const dynamic = "force-dynamic";
export const preferredRegion = ["bom1"];

const DEFAULT_TZ = "Asia/Kolkata";
const DEFAULT_LAT = 28.49;
const DEFAULT_LON = 77.09;
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const HOLIDAY_WINDOW_DAYS = 45;
const HOLIDAY_MAX_LINES = 20; // upper bound inside the helpers
const FOOTER_DEFAULT_EVENTS = 14; // change with &events=NN in the URL
type Region = "TN" | "DL" | "HR";
type FooterItem = { time: number; date: string; name: string; location: string; isBirthday: boolean; note?: string };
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
// ---- Panchangam (Amavasai, Pournami, Krithigai) ----
// Moon longitude: compact lunar series fitted to a full ephemeris
// (accurate to about 0.014 degrees, i.e. roughly 2 minutes of tithi time).

const MOON_TERMS: Array<[number, number, number, number, number]> = [
  [0,0,1,0,6.28877],[2,0,-1,0,1.27402],[2,0,0,0,0.65830],[0,0,2,0,0.21361],[0,1,0,0,-0.18486],[0,0,0,2,-0.11433],[2,0,-2,0,0.05877],[2,-1,-1,0,0.05700],[2,0,1,0,0.05332],[2,-1,0,0,0.04570],[0,1,-1,0,-0.04087],[1,0,0,0,-0.03476],[0,1,1,0,-0.03035],[2,0,0,-2,0.01530],[0,0,1,2,-0.01253],[0,0,1,-2,0.01098],[4,0,-1,0,0.01068],[0,0,3,0,0.01004],[4,0,-2,0,0.00855],[2,1,-1,0,-0.00788],[2,1,0,0,-0.00676],[1,0,-1,0,-0.00515],[1,1,0,0,0.00507],[2,-1,1,0,0.00403],[2,0,2,0,0.00400],[4,0,0,0,0.00386],[2,0,-3,0,0.00366],[0,1,-2,0,-0.00268],[2,0,-1,2,-0.00260],[2,-1,-2,0,0.00237],[1,0,1,0,-0.00235],[2,-2,0,0,0.00223],[0,1,2,0,-0.00212],[0,2,0,0,-0.00174],[2,-2,-1,0,0.00205],[2,0,1,-2,-0.00178],[2,0,0,2,-0.00159],[4,-1,-1,0,0.00122],[0,0,2,2,-0.00111],[3,0,-1,0,-0.00089],[2,1,1,0,-0.00080],[4,-1,-2,0,0.00076],[0,2,-1,0,-0.00071],[2,2,-1,0,-0.00068],[2,1,-2,0,0.00062],[2,-1,0,-2,0.00058],[4,0,1,0,0.00055],[0,0,4,0,0.00054],[4,-1,0,0,0.00052],[1,0,-2,0,-0.00049]
];
const MOON_EXTRA = [-0.00793,0.00039,-0.00010,-0.00189,-0.00001];

function getMoonLongitude(date: Date): number {
  const jd = date.getTime() / 86400000 + 2440587.5 + 69 / 86400;
  const T = (jd - 2451545) / 36525, r = Math.PI / 180;
  const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T * T;
  const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T * T;
  const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T * T;
  const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T * T;
  const F = 93.272095 + 483202.0175233 * T - 0.0036539 * T * T;
  let s = 0;
  for (const [d, m, mp, f, c] of MOON_TERMS) s += c * Math.sin((d * D + m * M + mp * Mp + f * F) * r);
  s += MOON_EXTRA[0] * Math.sin((119.75 + 131.849 * T) * r)
     + MOON_EXTRA[1] * Math.sin((53.09 + 479264.29 * T) * r)
     + MOON_EXTRA[2] * Math.sin((313.45 + 481266.484 * T) * r)
     + MOON_EXTRA[3] * Math.sin((125.04 - 1934.136 * T) * r)
     + MOON_EXTRA[4] * Math.sin(2 * Lp * r);
  return (((Lp + s) % 360) + 360) % 360;
}

// Angle between Moon and Sun (0-360). Tithi = floor(elongation / 12) + 1.
function getElongation(date: Date): number {
  return (getMoonLongitude(date) - getTropicalSunLongitude(date) + 360) % 360;
}

// Moon's sidereal longitude. Krittika nakshatra = 26.667 to 40 degrees.
function getSiderealMoon(date: Date): number {
  const year = date.getUTCFullYear() + date.getUTCMonth() / 12;
  return (getMoonLongitude(date) - (23.85675 + (year - 2000) * 0.013968) + 720) % 360;
}

// All periods in [from, to] during which angle(date) lies in [start, start+width).
function findIntervals(
  angle: (d: Date) => number,
  startDeg: number,
  width: number,
  from: number,
  to: number
) {
  const STEP = 3600000;
  const inside = (ms: number) => ((angle(new Date(ms)) - startDeg + 360) % 360) < width;
  const edge = (a: number, b: number) => {
    const ia = inside(a);
    let lo = a, hi = b;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (inside(mid) === ia) lo = mid; else hi = mid;
    }
    return hi;
  };
  const result: Array<{ start: number; end: number }> = [];
  let prev = from, prevIn = inside(prev), open = prevIn ? from : -1;
  for (let t = from + STEP; t <= to; t += STEP) {
    const cur = inside(t);
    if (cur !== prevIn) {
      const e = edge(prev, t);
      if (cur) open = e;
      else if (open >= 0) { result.push({ start: open, end: e }); open = -1; }
    }
    prev = t; prevIn = cur;
  }
  return result;
}

function formatClock(ms: number, tz: string, baseKey: string) {
  const text = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true,
  }).format(new Date(ms));
  const key = getDateKey(new Date(ms), tz);
  return key === baseKey ? text : key > baseKey ? `${text} +1` : `${text} -1`;
}

// Tamil panchangam style: a tithi/nakshatra belongs to the day whose
// sunrise falls inside it (if it misses every sunrise, the day it starts).
function panchangamEvents(
  from: { year: number; month: number; day: number },
  lat: number,
  lon: number,
  tz: string,
  timeMode: string
): FooterItem[] {
  const DAY = 86400000;
  const dayStart = Date.UTC(from.year, from.month - 1, from.day);
  const dayEnd = dayStart + 40 * DAY;
  const searchFrom = localDateToUTC(from.year, from.month, from.day, 0, tz).getTime() - 2 * DAY;
  const searchTo = searchFrom + 45 * DAY;

  const defs = [
    { label: "Amavasai", angle: getElongation, startDeg: 348, width: 12, showTime: true },
    { label: "Pournami", angle: getElongation, startDeg: 168, width: 12, showTime: true },
    { label: "Krithigai", angle: getSiderealMoon, startDeg: 80 / 3, width: 40 / 3, showTime: true },
  ];

  const items: FooterItem[] = [];

  for (const def of defs) {
    for (const iv of findIntervals(def.angle, def.startDeg, def.width, searchFrom, searchTo)) {
      let key = getDateKey(new Date(iv.start), tz);
      const lastKey = getDateKey(new Date(iv.end), tz);
      let k = key;
      for (let guard = 0; guard < 4; guard++) {
        const [y, m, d] = k.split("-").map(Number);
        const rise = SunCalc.getTimes(localDateToUTC(y, m, d, 12, tz), lat, lon).sunrise.getTime();
        if (rise >= iv.start && rise < iv.end) { key = k; break; }
        if (k === lastKey) break;
        k = addLocalDays(k, 1);
      }

      const [y, m, d] = key.split("-").map(Number);
      const time = Date.UTC(y, m - 1, d);
      if (time < dayStart || time > dayEnd) continue;

      const name = def.label;
      let note = "";
      {
        // Compact: "-23:59 to 13:56" = started the day before; "14:00 to +12:00" = ends the next day.
        const rel = (ms: number) => {
          const k = getDateKey(new Date(ms), tz);
          const [ky, km, kd] = k.split("-").map(Number);
          const diff = Math.round((Date.UTC(ky, km - 1, kd) - time) / 86400000);
          const mark = diff === 0 ? "" : diff < 0 ? "-" : "+";
          return `${mark}${Math.abs(diff) > 1 ? Math.abs(diff) + " " : ""}${clock24(ms, tz)}`;
        };
        note = `${rel(iv.start)} to ${rel(iv.end)}`;
      }

      items.push({ time, date: String(d).padStart(2, "0"), name, location: "", isBirthday: false, note });
    }
  }
  return items;
}

// ---- Today's panchangam with start/end times (shown under the year) ----
function clock24(ms: number, tz: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
}
function dayWord(ms: number, tz: string, todayKey: string) {
  const k = getDateKey(new Date(ms), tz);
  if (k === todayKey) return "Today";
  if (k === addLocalDays(todayKey, -1)) return "Yesterday";
  if (k === addLocalDays(todayKey, 1)) return "Tomorrow";
  return `${k.slice(8, 10)}/${k.slice(5, 7)}`;
}
function todayPanchangam(
  from: { year: number; month: number; day: number },
  tz: string
): Array<{ name: string; when: string }> {
  const dayStartMs = localDateToUTC(from.year, from.month, from.day, 0, tz).getTime();
  const dayEndMs = dayStartMs + 86400000;
  const todayKey = getDateKey(new Date(dayStartMs + 3600000), tz);
  const defs = [
    { label: "Krithigai", angle: getSiderealMoon, startDeg: 80 / 3, width: 40 / 3 },
    { label: "Pournami", angle: getElongation, startDeg: 168, width: 12 },
    { label: "Amavasai", angle: getElongation, startDeg: 348, width: 12 },
  ];
  const out: Array<{ name: string; when: string }> = [];
  for (const def of defs) {
    for (const iv of findIntervals(def.angle, def.startDeg, def.width, dayStartMs - 2 * 86400000, dayEndMs + 2 * 86400000)) {
      if (iv.end <= dayStartMs || iv.start >= dayEndMs) continue;
      const sw = dayWord(iv.start, tz, todayKey), ew = dayWord(iv.end, tz, todayKey);
      const when = sw === ew
        ? `${sw} ${clock24(iv.start, tz)} to ${clock24(iv.end, tz)}`
        : `${sw} ${clock24(iv.start, tz)} to ${ew} ${clock24(iv.end, tz)}`;
      out.push({ name: def.label, when });
    }
  }
  return out;
}

// ---- Full moon / new moon days of a whole year (for the calendar grid) ----
function moonDays(year: number, lat: number, lon: number, tz: string) {
  const full = new Set<string>(), news = new Set<string>(), stars = new Set<string>();
  const from = localDateToUTC(year, 1, 1, 0, tz).getTime() - 2 * 86400000;
  const to = localDateToUTC(year + 1, 1, 1, 0, tz).getTime() + 2 * 86400000;
  const defs = [
    { set: news, angle: getElongation, startDeg: 348, width: 12 },
    { set: full, angle: getElongation, startDeg: 168, width: 12 },
    { set: stars, angle: getSiderealMoon, startDeg: 80 / 3, width: 40 / 3 },
  ];
  for (const def of defs) {
    for (const iv of findIntervals(def.angle, def.startDeg, def.width, from, to)) {
      let key = getDateKey(new Date(iv.start), tz);
      const lastKey = getDateKey(new Date(iv.end), tz);
      let k = key;
      for (let guard = 0; guard < 4; guard++) {
        const [y, m, d] = k.split("-").map(Number);
        const rise = SunCalc.getTimes(localDateToUTC(y, m, d, 12, tz), lat, lon).sunrise.getTime();
        if (rise >= iv.start && rise < iv.end) { key = k; break; }
        if (k === lastKey) break;
        k = addLocalDays(k, 1);
      }
      const [y, m, d] = key.split("-").map(Number);
      if (y === year) def.set.add(`${m}-${d}`);
    }
  }
  return { full, news, stars };
}
// ---- end Panchangam ----

const TAMIL_SHAPES: Array<[number, string]> = [
  // சித்திரை
  [523, "M29 1Q22 1 16 -1Q10 -3 7 -7Q4 -11 4 -16Q4 -22 7 -26Q10 -29 14 -31V-56H76V-46H57V-35H76V-25H57V-24Q57 -17 56 -13Q54 -9 52 -6Q48 -2 43 0Q37 1 29 1Z"+
    "M43 -25H34Q31 -25 28 -24Q25 -24 22 -23Q21 -22 20 -20Q19 -19 19 -17Q19 -13 22 -11Q25 -10 30 -10Q34 -10 37 -11Q40 -12 41 -15Q43 -18 43 -24ZM28 -34"+
    "Q32 -35 36 -35H43V-46H28ZM70 -85Q79 -85 85 -83Q91 -81 95 -77Q97 -75 99 -71Q101 -68 102 -62Q104 -56 104 -46V0H89V-43Q89 -50 88 -55Q88 -60 86 -64"+
    "Q85 -68 81 -71Q80 -72 77 -73Q74 -74 69 -74Q64 -74 61 -73Q58 -71 57 -68Q56 -66 56 -63Q56 -60 57 -57Q58 -55 59 -52H44Q43 -54 42 -57Q42 -60 42 -64"+
    "Q42 -69 44 -73Q46 -77 50 -80Q54 -83 59 -84Q64 -85 70 -85ZM141 1Q134 1 128 -1Q122 -3 119 -7Q116 -11 116 -16Q116 -22 119 -26Q121 -29 126 -31V-56H188V-46"+
    "H169V-35Q176 -34 182 -32Q190 -30 195 -24Q199 -19 199 -10Q199 -3 196 2Q193 7 188 10Q185 12 180 14Q175 15 169 16Q163 17 155 17H147Q141 17 138 17"+
    "Q136 18 134 19Q132 20 132 22Q131 24 131 27Q131 28 131 29Q131 30 131 31L116 32Q116 30 116 28Q116 26 116 24Q116 19 118 16Q119 12 122 10Q124 9 127 8"+
    "Q129 7 133 7Q137 6 142 6H151Q160 6 166 6Q171 5 175 4Q178 2 180 0Q182 -2 183 -5Q184 -8 184 -11Q184 -15 182 -18Q181 -21 178 -22Q174 -24 171 -24"+
    "Q170 -24 169 -24V-24Q169 -17 168 -13Q166 -9 164 -6Q160 -2 154 0Q148 1 141 1ZM154 -25H146Q143 -25 139 -24Q136 -24 134 -23Q132 -22 131 -20"+
    "Q130 -19 130 -17Q130 -13 134 -11Q137 -10 142 -10Q146 -10 149 -11Q151 -12 153 -15Q154 -18 154 -24ZM139 -34Q143 -35 148 -35H154V-46H139ZM160 -66"+
    "Q156 -66 154 -69Q152 -71 152 -74Q152 -78 154 -80Q156 -83 160 -83Q163 -83 166 -80Q168 -78 168 -74Q168 -71 166 -69Q163 -66 160 -66ZM232 1Q225 1 219 -1"+
    "Q213 -3 210 -7Q207 -11 207 -16Q207 -22 210 -26Q213 -29 217 -31V-56H279V-46H260V-35Q268 -34 274 -32Q281 -30 286 -24Q290 -19 290 -10Q290 -3 287 2"+
    "Q284 7 279 10Q276 12 271 14Q267 15 260 16Q254 17 246 17H238Q232 17 229 17Q227 18 225 19Q224 20 223 22Q222 24 222 27Q222 28 222 29Q222 30 222 31L208 32"+
    "Q207 30 207 28Q207 26 207 24Q207 19 209 16Q211 12 214 10Q216 9 218 8Q221 7 224 7Q228 6 234 6H242Q251 6 257 6Q262 5 266 4Q269 2 272 0Q274 -2 274 -5"+
    "Q276 -8 276 -11Q276 -15 274 -18Q272 -21 269 -22Q266 -24 262 -24Q261 -24 260 -24V-24Q260 -17 259 -13Q257 -9 255 -6Q251 -2 246 0Q240 1 232 1ZM246 -25"+
    "H237Q234 -25 231 -24Q228 -24 225 -23Q223 -22 222 -20Q222 -19 222 -17Q222 -13 225 -11Q228 -10 233 -10Q237 -10 240 -11Q243 -12 244 -15Q246 -18 246 -24Z"+
    "M230 -34Q234 -35 239 -35H246V-46H230ZM277 -85Q285 -85 292 -83Q298 -82 303 -78Q308 -75 311 -70Q314 -65 315 -58Q317 -51 317 -40V0H302V-38"+
    "Q302 -46 301 -52Q300 -58 298 -63Q296 -67 292 -70Q289 -72 286 -73Q282 -74 278 -74Q268 -74 264 -71Q258 -67 258 -61Q258 -58 259 -56Q260 -53 261 -51H247"+
    "Q246 -53 245 -56Q244 -59 244 -61Q244 -70 248 -75Q253 -80 260 -83Q267 -85 277 -85ZM352 1Q346 1 340 -2Q335 -4 332 -10Q329 -16 329 -24Q329 -34 334 -42"+
    "Q339 -49 349 -53Q358 -57 371 -57Q377 -57 382 -57Q387 -56 392 -54Q395 -53 398 -51Q402 -54 406 -55Q412 -57 418 -57Q429 -57 436 -53Q442 -49 445 -43"+
    "Q448 -36 448 -28Q448 -22 447 -17Q446 -11 444 -7Q442 -2 439 1L427 -5Q430 -9 432 -14Q433 -20 433 -27Q433 -33 431 -38Q429 -42 426 -44Q422 -46 416 -46"+
    "Q413 -46 409 -46Q408 -45 407 -45Q412 -40 415 -35Q419 -28 419 -19Q419 -13 417 -8Q414 -4 410 -1Q406 1 399 1Q392 1 388 -2Q383 -4 381 -9Q379 -13 379 -19"+
    "Q379 -24 381 -30Q382 -35 385 -39Q387 -41 388 -43Q386 -44 383 -45Q377 -46 371 -46Q363 -46 357 -44Q351 -41 347 -37Q345 -35 344 -33Q349 -35 355 -35"+
    "Q363 -35 368 -30Q373 -26 373 -17Q373 -12 370 -7Q368 -3 364 -1Q359 1 352 1ZM398 -37Q398 -37 398 -36Q395 -33 394 -29Q393 -25 393 -19Q393 -14 395 -11"+
    "Q396 -9 399 -9Q401 -9 403 -10Q404 -12 404 -14Q405 -17 405 -20Q405 -26 402 -32Q400 -35 398 -37ZM342 -21Q343 -17 344 -15Q345 -12 347 -10Q349 -9 352 -9"+
    "Q354 -9 356 -10Q357 -11 358 -13Q359 -14 359 -17Q359 -20 357 -22Q355 -25 351 -25Q347 -25 344 -22Q343 -22 342 -21ZM484 21 475 13 492 -3V-46H476V0H461"+
    "V-56H521V-46H507V0Z"],
  // வைகாசி
  [512, "M28 1Q21 1 16 -2Q10 -4 7 -10Q4 -16 4 -24Q4 -34 10 -42Q14 -49 24 -53Q33 -57 46 -57Q52 -57 57 -57Q62 -56 67 -54Q70 -53 73 -51Q77 -54 81 -55"+
    "Q87 -57 93 -57Q104 -57 111 -53Q117 -49 120 -43Q124 -36 124 -28Q124 -22 122 -17Q121 -11 119 -7Q117 -2 115 1L102 -5Q105 -9 107 -14Q109 -20 109 -27"+
    "Q109 -33 107 -38Q104 -42 101 -44Q97 -46 92 -46Q88 -46 84 -46Q83 -45 82 -45Q87 -40 90 -35Q94 -28 94 -19Q94 -13 92 -8Q90 -4 85 -1Q81 1 74 1Q67 1 63 -2"+
    "Q58 -4 56 -9Q54 -13 54 -19Q54 -24 56 -30Q58 -35 61 -39Q62 -41 64 -43Q61 -44 58 -45Q53 -46 46 -46Q38 -46 32 -44Q26 -41 22 -37Q21 -35 20 -33"+
    "Q24 -35 30 -35Q38 -35 43 -30Q48 -26 48 -17Q48 -12 46 -7Q43 -3 39 -1Q34 1 28 1ZM73 -37Q73 -37 73 -36Q70 -33 69 -29Q68 -25 68 -19Q68 -14 70 -11"+
    "Q72 -9 74 -9Q76 -9 78 -10Q79 -12 80 -14Q80 -17 80 -20Q80 -26 77 -32Q76 -35 73 -37ZM18 -21Q18 -17 19 -15Q20 -12 22 -10Q24 -9 27 -9Q29 -9 31 -10"+
    "Q32 -11 33 -13Q34 -14 34 -17Q34 -20 32 -22Q30 -25 26 -25Q22 -25 19 -22Q18 -22 18 -21ZM156 1Q149 1 144 -2Q139 -4 136 -10Q133 -16 133 -24"+
    "Q133 -35 138 -42Q143 -50 151 -54Q159 -57 169 -57Q178 -57 185 -55Q191 -53 195 -49Q199 -45 201 -39Q202 -34 202 -28Q202 -24 202 -19Q200 -15 199 -11H220"+
    "V-56H235V0H184L183 -8Q185 -12 186 -16Q188 -21 188 -27Q188 -33 185 -37Q183 -42 179 -44Q174 -46 168 -46Q161 -46 156 -43Q151 -40 149 -35Q148 -34 148 -32"+
    "Q153 -35 159 -35Q167 -35 172 -30Q177 -26 177 -17Q177 -12 174 -7Q172 -3 167 -1Q163 1 156 1ZM146 -21Q147 -17 148 -15Q149 -12 151 -10Q153 -9 156 -9"+
    "Q158 -9 159 -10Q161 -11 162 -13Q163 -14 163 -17Q163 -20 161 -23Q159 -25 155 -25Q151 -25 148 -22Q147 -22 146 -21ZM272 1Q265 1 259 -1Q253 -3 250 -7"+
    "Q247 -11 247 -16Q247 -22 250 -26Q253 -29 257 -31V-56H319V-46H300V-35H300Q307 -35 311 -34Q315 -34 318 -33Q321 -31 324 -30Q327 -27 329 -24"+
    "Q330 -20 330 -16Q330 -8 325 -3Q320 1 310 1Q308 1 305 1Q302 1 299 0L302 -10Q303 -10 304 -10Q306 -10 308 -10Q312 -10 314 -11Q316 -13 316 -17"+
    "Q316 -19 315 -21Q313 -22 311 -23Q309 -24 306 -24Q303 -25 300 -25V-24Q300 -17 299 -13Q298 -9 295 -6Q291 -2 286 0Q280 1 272 1ZM286 -25H277"+
    "Q274 -25 271 -24Q268 -24 265 -23Q264 -22 263 -20Q262 -19 262 -17Q262 -13 265 -11Q268 -9 273 -9Q277 -9 280 -11Q283 -12 284 -15Q286 -18 286 -24ZM271 -34"+
    "Q274 -35 279 -35H286V-46H271ZM342 0V-56H402V-46H388V0H373V-46H357V0ZM429 1Q422 1 416 -1Q410 -3 407 -7Q404 -11 404 -16Q404 -22 407 -26Q410 -29 414 -31"+
    "V-56H476V-46H457V-35H476V-25H457V-24Q457 -17 456 -13Q454 -9 452 -6Q448 -2 442 0Q437 1 429 1ZM443 -25H434Q431 -25 428 -24Q425 -24 422 -23"+
    "Q421 -22 420 -20Q419 -19 419 -17Q419 -13 422 -11Q425 -10 430 -10Q434 -10 437 -11Q440 -12 441 -15Q443 -18 443 -24ZM428 -34Q432 -35 436 -35H443V-46H428Z"+
    "M470 -85Q479 -85 484 -83Q490 -81 494 -77Q497 -75 499 -71Q501 -68 502 -62Q504 -56 504 -46V0H489V-43Q489 -50 488 -55Q488 -60 486 -64Q485 -68 481 -71"+
    "Q479 -72 477 -73Q474 -74 469 -74Q464 -74 461 -73Q458 -71 457 -68Q456 -66 456 -63Q456 -60 457 -57Q457 -55 459 -52H444Q443 -54 442 -57Q442 -60 442 -64"+
    "Q442 -69 444 -73Q446 -77 450 -80Q454 -83 459 -84Q464 -85 470 -85Z"],
  // ஆனி
  [306, "M35 14Q25 14 17 12Q10 9 6 4Q2 0 2 -6Q2 -9 4 -12Q5 -14 8 -16Q9 -17 11 -18Q13 -19 16 -19Q19 -19 23 -19H74Q74 -20 74 -21Q74 -23 74 -24Q74 -30 72 -35"+
    "Q71 -40 67 -43Q67 -43 67 -43Q67 -41 67 -39Q67 -36 66 -33Q65 -30 63 -28Q61 -25 57 -24Q54 -23 48 -23Q43 -23 39 -25Q34 -26 32 -30Q29 -34 29 -39"+
    "Q29 -46 32 -50Q36 -54 41 -56Q47 -57 54 -57Q62 -57 69 -55Q76 -52 80 -47Q84 -43 86 -37Q88 -31 88 -25Q88 -22 88 -20Q88 -20 88 -19H99V-56H114V-10"+
    "Q116 -10 117 -11Q120 -12 126 -12Q130 -12 135 -10Q139 -8 142 -4Q144 0 144 6Q144 13 139 19Q134 25 125 29Q116 32 102 32H100Q85 32 77 28Q70 23 70 15"+
    "Q70 12 72 9Q73 6 77 4Q80 2 85 2Q88 2 91 3Q93 3 96 4L94 14Q93 13 91 13Q90 13 88 13Q86 13 84 13Q83 14 83 16Q83 17 85 19Q86 20 90 21Q94 22 102 22H102"+
    "Q111 22 117 20Q123 18 127 15Q130 11 130 6Q130 3 128 1Q126 -1 122 -1Q118 -1 116 0Q115 0 114 0V12H99V-9H86Q83 -3 78 2Q70 8 60 11Q50 14 37 14ZM70 -9H24"+
    "Q22 -9 21 -8Q20 -8 19 -8Q18 -8 18 -8Q17 -6 17 -5Q17 -1 22 1Q26 3 37 3H38Q48 3 55 1Q62 -1 67 -5Q68 -7 70 -9ZM54 -47Q54 -47 53 -47Q50 -47 48 -47"+
    "Q46 -46 44 -44Q43 -43 43 -40Q43 -37 44 -35Q46 -33 49 -33Q52 -33 54 -35Q56 -36 56 -41Q56 -44 54 -47ZM167 1Q160 1 155 -2Q150 -4 147 -10Q144 -16 144 -24"+
    "Q144 -34 149 -42Q154 -49 163 -53Q172 -57 185 -57Q192 -57 197 -57Q202 -56 206 -54Q210 -53 213 -51Q216 -52 218 -53Q222 -55 228 -55Q233 -56 241 -56H273"+
    "V-46H259V0H244V-46H240Q235 -46 231 -45Q228 -45 225 -44Q224 -44 223 -44Q226 -40 229 -35Q234 -28 234 -19Q234 -13 231 -8Q229 -4 224 -1Q220 1 214 1"+
    "Q206 1 202 -2Q198 -4 195 -9Q193 -13 193 -19Q193 -24 195 -29Q197 -34 200 -39Q201 -41 203 -43Q200 -44 197 -45Q192 -46 186 -46Q177 -46 171 -44"+
    "Q165 -41 162 -37Q160 -35 159 -33Q163 -35 169 -35Q177 -35 182 -30Q187 -26 187 -17Q187 -12 185 -7Q183 -3 178 -1Q174 1 167 1ZM213 -36Q212 -36 212 -35"+
    "Q209 -32 208 -28Q207 -24 207 -20Q207 -14 209 -12Q211 -9 213 -9Q216 -9 217 -10Q218 -12 219 -14Q219 -17 219 -20Q219 -26 216 -32Q215 -34 213 -36ZM157 -21"+
    "Q157 -17 158 -15Q159 -12 161 -10Q163 -9 166 -9Q168 -9 170 -10Q172 -11 172 -13Q173 -14 173 -17Q173 -20 171 -22Q169 -25 166 -25Q161 -25 158 -22"+
    "Q158 -22 157 -21ZM267 -85Q275 -85 280 -83Q286 -81 290 -77Q292 -75 294 -71Q296 -68 297 -62Q298 -56 298 -47V0H283V-43Q283 -51 282 -56Q282 -61 281 -65"+
    "Q279 -68 277 -71Q275 -73 273 -74Q270 -75 267 -75Q263 -75 260 -73Q258 -71 257 -69Q256 -66 256 -64Q256 -61 256 -58Q257 -55 259 -52H244Q243 -54 242 -57"+
    "Q241 -60 241 -64Q241 -69 244 -73Q246 -77 250 -80Q253 -83 258 -84Q262 -85 267 -85Z"],
  // ஆடி
  [232, "M35 14Q25 14 17 12Q10 9 6 4Q2 0 2 -6Q2 -9 4 -12Q5 -14 8 -16Q9 -17 11 -18Q13 -19 16 -19Q19 -19 23 -19H74Q74 -20 74 -21Q74 -23 74 -24Q74 -30 72 -35"+
    "Q71 -40 67 -43Q67 -43 67 -43Q67 -41 67 -39Q67 -36 66 -33Q65 -30 63 -28Q61 -25 57 -24Q54 -23 48 -23Q43 -23 39 -25Q34 -26 32 -30Q29 -34 29 -39"+
    "Q29 -46 32 -50Q36 -54 41 -56Q47 -57 54 -57Q62 -57 69 -55Q76 -52 80 -47Q84 -43 86 -37Q88 -31 88 -25Q88 -22 88 -20Q88 -20 88 -19H99V-56H114V-10"+
    "Q116 -10 117 -11Q120 -12 126 -12Q130 -12 135 -10Q139 -8 142 -4Q144 0 144 6Q144 13 139 19Q134 25 125 29Q116 32 102 32H100Q85 32 77 28Q70 23 70 15"+
    "Q70 12 72 9Q73 6 77 4Q80 2 85 2Q88 2 91 3Q93 3 96 4L94 14Q93 13 91 13Q90 13 88 13Q86 13 84 13Q83 14 83 16Q83 17 85 19Q86 20 90 21Q94 22 102 22H102"+
    "Q111 22 117 20Q123 18 127 15Q130 11 130 6Q130 3 128 1Q126 -1 122 -1Q118 -1 116 0Q115 0 114 0V12H99V-9H86Q83 -3 78 2Q70 8 60 11Q50 14 37 14ZM70 -9H24"+
    "Q22 -9 21 -8Q20 -8 19 -8Q18 -8 18 -8Q17 -6 17 -5Q17 -1 22 1Q26 3 37 3H38Q48 3 55 1Q62 -1 67 -5Q68 -7 70 -9ZM54 -47Q54 -47 53 -47Q50 -47 48 -47"+
    "Q46 -46 44 -44Q43 -43 43 -40Q43 -37 44 -35Q46 -33 49 -33Q52 -33 54 -35Q56 -36 56 -41Q56 -44 54 -47ZM152 0V-56H167V-11H185Q182 -15 180 -19"+
    "Q178 -24 178 -29Q178 -34 181 -39Q183 -43 188 -46Q192 -48 199 -48Q205 -48 208 -46Q212 -45 214 -42Q217 -40 218 -37Q218 -33 218 -30Q218 -26 217 -21"+
    "Q216 -16 215 -11H230V0H212L204 28L190 25L197 0ZM200 -11H200L201 -12Q202 -17 203 -21Q204 -25 204 -29Q204 -33 203 -35Q201 -37 198 -37Q195 -37 194 -35"+
    "Q192 -33 192 -29Q192 -25 193 -21Q195 -18 197 -14Q198 -12 200 -11Z"],
  // ஆவணி
  [468, "M35 14Q25 14 17 12Q10 9 6 4Q2 0 2 -6Q2 -9 4 -12Q5 -14 8 -16Q9 -17 11 -18Q13 -19 16 -19Q19 -19 23 -19H74Q74 -20 74 -21Q74 -23 74 -24Q74 -30 72 -35"+
    "Q71 -40 67 -43Q67 -43 67 -43Q67 -41 67 -39Q67 -36 66 -33Q65 -30 63 -28Q61 -25 57 -24Q54 -23 48 -23Q43 -23 39 -25Q34 -26 32 -30Q29 -34 29 -39"+
    "Q29 -46 32 -50Q36 -54 41 -56Q47 -57 54 -57Q62 -57 69 -55Q76 -52 80 -47Q84 -43 86 -37Q88 -31 88 -25Q88 -22 88 -20Q88 -20 88 -19H99V-56H114V-10"+
    "Q116 -10 117 -11Q120 -12 126 -12Q130 -12 135 -10Q139 -8 142 -4Q144 0 144 6Q144 13 139 19Q134 25 125 29Q116 32 102 32H100Q85 32 77 28Q70 23 70 15"+
    "Q70 12 72 9Q73 6 77 4Q80 2 85 2Q88 2 91 3Q93 3 96 4L94 14Q93 13 91 13Q90 13 88 13Q86 13 84 13Q83 14 83 16Q83 17 85 19Q86 20 90 21Q94 22 102 22H102"+
    "Q111 22 117 20Q123 18 127 15Q130 11 130 6Q130 3 128 1Q126 -1 122 -1Q118 -1 116 0Q115 0 114 0V12H99V-9H86Q83 -3 78 2Q70 8 60 11Q50 14 37 14ZM70 -9H24"+
    "Q22 -9 21 -8Q20 -8 19 -8Q18 -8 18 -8Q17 -6 17 -5Q17 -1 22 1Q26 3 37 3H38Q48 3 55 1Q62 -1 67 -5Q68 -7 70 -9ZM54 -47Q54 -47 53 -47Q50 -47 48 -47"+
    "Q46 -46 44 -44Q43 -43 43 -40Q43 -37 44 -35Q46 -33 49 -33Q52 -33 54 -35Q56 -36 56 -41Q56 -44 54 -47ZM167 1Q160 1 155 -2Q150 -4 147 -10Q144 -16 144 -24"+
    "Q144 -35 148 -42Q153 -50 161 -54Q169 -57 179 -57Q189 -57 195 -55Q201 -53 205 -49Q209 -45 211 -39Q213 -34 213 -28Q213 -24 212 -19Q211 -15 209 -11H231"+
    "V-56H245V0H194L194 -8Q196 -12 197 -16Q198 -21 198 -27Q198 -33 196 -37Q194 -42 189 -44Q185 -46 178 -46Q172 -46 167 -43Q162 -40 159 -35Q159 -34 159 -32"+
    "Q163 -35 169 -35Q177 -35 182 -30Q187 -26 187 -17Q187 -12 185 -7Q183 -3 178 -1Q173 1 167 1ZM157 -21Q157 -17 158 -15Q159 -12 161 -10Q163 -9 166 -9"+
    "Q168 -9 170 -10Q172 -11 172 -13Q173 -14 173 -17Q173 -20 171 -23Q169 -25 166 -25Q161 -25 158 -22Q158 -22 157 -21ZM281 1Q274 1 269 -2Q264 -4 261 -10"+
    "Q258 -16 258 -24Q258 -34 263 -42Q268 -49 277 -53Q286 -57 300 -57Q306 -57 311 -57Q316 -56 320 -54Q323 -53 327 -51Q331 -54 336 -56Q342 -57 351 -57"+
    "Q357 -57 361 -57Q365 -56 369 -54Q372 -53 376 -51Q378 -52 380 -53Q384 -55 389 -55Q395 -56 403 -56H435V-46H421V0H406V-46H401Q396 -46 393 -45"+
    "Q389 -45 387 -44Q386 -44 385 -44Q386 -42 388 -40Q391 -36 393 -30Q395 -25 395 -19Q395 -13 393 -8Q390 -4 386 -1Q382 1 375 1Q368 1 364 -2Q359 -4 357 -9"+
    "Q355 -13 355 -19Q355 -24 357 -29Q358 -34 361 -39Q363 -41 366 -44Q363 -45 360 -46Q356 -46 351 -46Q344 -46 340 -45Q338 -44 337 -44Q340 -40 343 -35"+
    "Q348 -28 348 -19Q348 -13 345 -8Q343 -4 339 -1Q334 1 328 1Q321 1 316 -2Q312 -4 310 -9Q308 -13 308 -19Q308 -24 309 -29Q311 -34 314 -39Q316 -41 317 -43"+
    "Q315 -44 312 -45Q306 -46 300 -46Q291 -46 285 -44Q279 -41 276 -37Q274 -35 273 -33Q277 -35 283 -35Q292 -35 296 -30Q301 -26 301 -17Q301 -12 299 -7"+
    "Q297 -3 292 -1Q288 1 281 1ZM375 -37Q374 -36 373 -35Q371 -32 370 -28Q369 -24 369 -20Q369 -14 371 -12Q372 -9 375 -9Q377 -9 379 -10Q380 -12 380 -14"+
    "Q381 -17 381 -20Q381 -24 380 -28Q378 -32 376 -36Q375 -36 375 -37ZM327 -36Q327 -36 326 -36Q324 -33 323 -29Q322 -25 322 -20Q322 -14 323 -12"+
    "Q325 -9 328 -9Q330 -9 331 -10Q332 -12 333 -14Q334 -17 334 -20Q334 -26 331 -32Q329 -34 327 -36ZM271 -21Q271 -17 272 -15Q273 -12 275 -10Q277 -9 280 -9"+
    "Q283 -9 284 -10Q286 -11 287 -13Q287 -14 287 -17Q287 -20 285 -22Q283 -25 280 -25Q276 -25 272 -22Q272 -22 271 -21ZM429 -85Q436 -85 442 -83"+
    "Q448 -81 451 -77Q453 -75 455 -71Q457 -68 458 -62Q460 -56 460 -47V0H445V-43Q445 -51 444 -56Q444 -61 442 -65Q441 -68 439 -71Q437 -73 434 -74"+
    "Q432 -75 429 -75Q425 -75 422 -73Q419 -71 418 -69Q417 -66 417 -64Q417 -61 418 -58Q419 -55 421 -52H406Q405 -54 404 -57Q403 -60 403 -64Q403 -69 405 -73"+
    "Q407 -77 411 -80Q415 -83 419 -84Q424 -85 429 -85Z"],
  // புரட்டாசி
  [478, "M60 28V0H8V-56H23V-11H60V-56H75V28ZM114 21 105 13 122 -3V-46H106V0H91V-56H151V-46H136V0ZM160 0V-56H175V-11H225V0ZM192 -66Q189 -66 187 -69"+
    "Q184 -71 184 -74Q184 -78 187 -80Q189 -83 192 -83Q196 -83 198 -80Q201 -78 201 -74Q201 -71 198 -69Q196 -66 192 -66ZM235 0V-56H250V-11H299V0ZM309 0V-56"+
    "H369V-46H354V0H339V-46H324V0ZM396 1Q388 1 383 -1Q377 -3 374 -7Q371 -11 371 -16Q371 -22 374 -26Q376 -29 381 -31V-56H443V-46H424V-35H443V-25H424V-24"+
    "Q424 -17 422 -13Q421 -9 418 -6Q415 -2 409 0Q403 1 396 1ZM409 -25H401Q398 -25 394 -24Q391 -24 389 -23Q387 -22 386 -20Q385 -19 385 -17Q385 -13 388 -11"+
    "Q392 -10 397 -10Q401 -10 404 -11Q406 -12 408 -15Q409 -18 409 -24ZM394 -34Q398 -35 403 -35H409V-46H394ZM436 -85Q445 -85 451 -83Q457 -81 461 -77"+
    "Q464 -75 466 -71Q468 -68 469 -62Q470 -56 470 -46V0H455V-43Q455 -50 455 -55Q454 -60 453 -64Q451 -68 448 -71Q446 -72 443 -73Q440 -74 436 -74"+
    "Q431 -74 428 -73Q425 -71 424 -68Q422 -66 422 -63Q422 -60 423 -57Q424 -55 426 -52H411Q410 -54 409 -57Q408 -60 408 -64Q408 -69 410 -73Q413 -77 417 -80"+
    "Q421 -83 426 -84Q431 -85 436 -85Z"],
  // ஐப்பசி
  [390, "M34 32Q24 32 18 29Q11 26 8 21Q5 16 5 9Q5 3 7 -1Q9 -5 12 -8Q15 -11 20 -12Q24 -14 29 -15Q35 -15 41 -15H61Q66 -15 71 -16Q76 -16 80 -17Q84 -18 86 -20"+
    "Q89 -22 91 -25Q92 -28 92 -32Q92 -37 90 -40Q89 -44 86 -45Q83 -47 79 -47Q77 -47 75 -46Q73 -45 71 -43Q70 -42 69 -39Q68 -36 68 -29V-21H53V-28"+
    "Q53 -32 52 -36Q51 -40 49 -42Q47 -45 44 -46Q40 -47 35 -47Q36 -47 37 -46Q40 -44 42 -41Q44 -38 44 -34Q44 -26 39 -22Q34 -17 24 -17Q18 -17 13 -19"+
    "Q9 -22 7 -26Q5 -30 5 -35Q5 -42 9 -47Q13 -52 20 -55Q26 -57 35 -57Q43 -57 48 -56Q54 -54 57 -51Q59 -49 60 -48Q62 -50 63 -51Q66 -54 71 -56Q75 -57 80 -57"+
    "Q89 -57 95 -54Q101 -51 104 -45Q107 -40 107 -33Q107 -24 104 -19Q101 -14 96 -10Q92 -8 87 -7Q83 -6 77 -5Q71 -4 65 -4H41Q37 -4 34 -4Q30 -4 28 -3"+
    "Q26 -2 24 -1Q22 1 21 3Q20 6 20 9Q20 13 22 16Q24 19 27 20Q31 21 36 21Q41 21 44 20Q48 19 50 16Q52 14 52 12Q53 9 53 4V2H68V5Q68 10 69 12Q69 14 70 16"+
    "Q72 19 75 20Q78 21 81 21Q84 21 87 20Q90 18 91 16Q92 13 92 10Q92 7 92 4Q91 2 90 0L105 -5Q106 -2 107 2Q107 6 107 9Q107 16 104 21Q102 26 96 29"+
    "Q90 32 82 32Q75 32 70 30Q66 29 63 26Q61 24 60 22Q58 24 56 26Q53 28 47 30Q42 32 34 32ZM22 -44Q19 -42 18 -40Q18 -37 18 -35Q18 -32 19 -29Q21 -27 25 -27"+
    "Q28 -27 30 -29Q32 -31 32 -34Q32 -36 30 -39Q29 -41 26 -42Q24 -43 22 -44ZM120 0V-56H135V-11H172V-56H187V0ZM154 -66Q150 -66 148 -69Q146 -71 146 -74"+
    "Q146 -78 148 -80Q150 -83 154 -83Q157 -83 160 -80Q162 -78 162 -74Q162 -71 160 -69Q157 -66 154 -66ZM203 0V-56H218V-11H256V-56H270V0ZM308 1Q300 1 295 -1"+
    "Q289 -3 286 -7Q283 -11 283 -16Q283 -22 286 -26Q288 -29 293 -31V-56H355V-46H336V-35H355V-25H336V-24Q336 -17 334 -13Q333 -9 330 -6Q327 -2 321 0"+
    "Q315 1 308 1ZM321 -25H313Q310 -25 306 -24Q303 -24 301 -23Q299 -22 298 -20Q297 -19 297 -17Q297 -13 300 -11Q304 -10 309 -10Q313 -10 316 -11"+
    "Q318 -12 320 -15Q321 -18 321 -24ZM306 -34Q310 -35 315 -35H321V-46H306ZM348 -85Q357 -85 363 -83Q369 -81 373 -77Q376 -75 378 -71Q380 -68 381 -62"+
    "Q382 -56 382 -46V0H367V-43Q367 -50 367 -55Q366 -60 365 -64Q363 -68 360 -71Q358 -72 355 -73Q352 -74 348 -74Q343 -74 340 -73Q337 -71 336 -68"+
    "Q334 -66 334 -63Q334 -60 335 -57Q336 -55 338 -52H323Q322 -54 321 -57Q320 -60 320 -64Q320 -69 322 -73Q325 -77 329 -80Q333 -83 338 -84Q343 -85 348 -85Z"],
  // கார்த்திகை
  [660, "M29 1Q22 1 16 -1Q10 -3 7 -7Q4 -11 4 -16Q4 -22 7 -26Q10 -29 14 -31V-56H76V-46H57V-35H58Q64 -35 68 -34Q72 -34 75 -33Q78 -31 81 -30Q84 -27 86 -24"+
    "Q87 -20 87 -16Q87 -8 82 -3Q77 1 68 1Q65 1 62 1Q59 1 56 0L59 -10Q60 -10 62 -10Q63 -10 65 -10Q69 -10 71 -11Q73 -13 73 -17Q73 -19 72 -21Q70 -22 68 -23"+
    "Q66 -24 63 -24Q60 -25 57 -25V-24Q57 -17 56 -13Q55 -9 52 -6Q48 -2 43 0Q37 1 29 1ZM43 -25H34Q31 -25 28 -24Q25 -24 22 -23Q21 -22 20 -20Q19 -19 19 -17"+
    "Q19 -13 22 -11Q25 -9 30 -9Q34 -9 37 -11Q40 -12 41 -15Q43 -18 43 -24ZM28 -34Q32 -35 36 -35H43V-46H28ZM99 0V-56H159V-46H145V0H130V-46H114V0Z"+
    "M192 21 182 13 199 -3V-46H184V0H169V-56H228V-46H214V0ZM196 -66Q192 -66 190 -69Q187 -71 187 -74Q187 -78 190 -80Q192 -83 196 -83Q199 -83 201 -80"+
    "Q204 -78 204 -74Q204 -71 201 -69Q199 -66 196 -66ZM256 1Q248 1 242 -1Q237 -3 234 -7Q230 -11 230 -16Q230 -22 234 -26Q236 -29 241 -31V-56H302V-46H284V-35"+
    "Q291 -34 297 -32Q305 -30 309 -24Q314 -19 314 -10Q314 -3 311 2Q308 7 303 10Q299 12 295 14Q290 15 284 16Q278 17 269 17H262Q256 17 253 17Q250 18 249 19"+
    "Q247 20 246 22Q245 24 245 27Q245 28 246 29Q246 30 246 31L231 32Q231 30 231 28Q230 26 230 24Q230 19 232 16Q234 12 237 10Q239 9 242 8Q244 7 248 7"+
    "Q252 6 257 6H266Q275 6 280 6Q286 5 289 4Q293 2 295 0Q297 -2 298 -5Q299 -8 299 -11Q299 -15 297 -18Q295 -21 292 -22Q289 -24 286 -24Q285 -24 284 -24V-24"+
    "Q284 -17 282 -13Q281 -9 278 -6Q275 -2 269 0Q263 1 256 1ZM269 -25H261Q257 -25 254 -24Q251 -24 249 -23Q247 -22 246 -20Q245 -19 245 -17Q245 -13 248 -11"+
    "Q251 -10 257 -10Q261 -10 263 -11Q266 -12 268 -15Q269 -18 269 -24ZM254 -34Q258 -35 263 -35H269V-46H254ZM274 -66Q271 -66 269 -69Q266 -71 266 -74"+
    "Q266 -78 269 -80Q271 -83 274 -83Q278 -83 280 -80Q283 -78 283 -74Q283 -71 280 -69Q278 -66 274 -66ZM347 1Q339 1 334 -1Q328 -3 325 -7Q322 -11 322 -16"+
    "Q322 -22 325 -26Q327 -29 332 -31V-56H394V-46H375V-35Q382 -34 388 -32Q396 -30 400 -24Q405 -19 405 -10Q405 -3 402 2Q399 7 394 10Q391 12 386 14"+
    "Q381 15 375 16Q369 17 361 17H353Q347 17 344 17Q342 18 340 19Q338 20 338 22Q337 24 337 27Q337 28 337 29Q337 30 337 31L322 32Q322 30 322 28"+
    "Q322 26 322 24Q322 19 324 16Q325 12 328 10Q330 9 333 8Q335 7 339 7Q343 6 348 6H357Q366 6 372 6Q377 5 381 4Q384 2 386 0Q388 -2 389 -5Q390 -8 390 -11"+
    "Q390 -15 388 -18Q386 -21 383 -22Q380 -24 377 -24Q376 -24 375 -24V-24Q375 -17 373 -13Q372 -9 370 -6Q366 -2 360 0Q354 1 347 1ZM360 -25H352"+
    "Q348 -25 345 -24Q342 -24 340 -23Q338 -22 337 -20Q336 -19 336 -17Q336 -13 339 -11Q343 -10 348 -10Q352 -10 355 -11Q357 -12 359 -15Q360 -18 360 -24Z"+
    "M345 -34Q349 -35 354 -35H360V-46H345ZM392 -85Q400 -85 406 -83Q413 -82 418 -78Q422 -75 425 -70Q428 -65 430 -58Q432 -51 432 -40V0H417V-38"+
    "Q417 -46 416 -52Q415 -58 413 -63Q411 -67 407 -70Q404 -72 400 -73Q397 -74 392 -74Q383 -74 378 -71Q373 -67 373 -61Q373 -58 374 -56Q374 -53 375 -51H361"+
    "Q361 -53 360 -56Q359 -59 359 -61Q359 -70 363 -75Q367 -80 375 -83Q382 -85 392 -85ZM467 1Q460 1 455 -2Q450 -4 447 -10Q444 -16 444 -24Q444 -34 449 -42"+
    "Q454 -49 463 -53Q473 -57 486 -57Q492 -57 497 -57Q502 -56 506 -54Q509 -53 512 -51Q516 -54 520 -55Q527 -57 533 -57Q544 -57 550 -53Q557 -49 560 -43"+
    "Q563 -36 563 -28Q563 -22 562 -17Q560 -11 558 -7Q556 -2 554 1L542 -5Q544 -9 546 -14Q548 -20 548 -27Q548 -33 546 -38Q544 -42 540 -44Q536 -46 531 -46"+
    "Q527 -46 524 -46Q523 -45 522 -45Q526 -40 529 -35Q534 -28 534 -19Q534 -13 531 -8Q529 -4 525 -1Q520 1 514 1Q507 1 502 -2Q498 -4 496 -9Q494 -13 494 -19"+
    "Q494 -24 495 -30Q497 -35 500 -39Q502 -41 503 -43Q500 -44 498 -45Q492 -46 486 -46Q477 -46 471 -44Q465 -41 462 -37Q460 -35 459 -33Q464 -35 470 -35"+
    "Q478 -35 483 -30Q488 -26 488 -17Q488 -12 485 -7Q483 -3 478 -1Q474 1 467 1ZM513 -37Q512 -37 512 -36Q510 -33 509 -29Q508 -25 508 -19Q508 -14 509 -11"+
    "Q511 -9 514 -9Q516 -9 517 -10Q519 -12 519 -14Q520 -17 520 -20Q520 -26 517 -32Q515 -35 513 -37ZM457 -21Q457 -17 458 -15Q459 -12 461 -10Q464 -9 466 -9"+
    "Q469 -9 470 -10Q472 -11 473 -13Q474 -14 474 -17Q474 -20 471 -22Q469 -25 466 -25Q462 -25 458 -22Q458 -22 457 -21ZM598 1Q590 1 584 -1Q579 -3 576 -7"+
    "Q572 -11 572 -16Q572 -22 576 -26Q578 -29 582 -31V-56H644V-46H626V-35H626Q632 -35 636 -34Q640 -34 644 -33Q646 -31 649 -30Q652 -27 654 -24"+
    "Q656 -20 656 -16Q656 -8 650 -3Q645 1 636 1Q633 1 630 1Q627 1 625 0L627 -10Q628 -10 630 -10Q631 -10 633 -10Q637 -10 639 -11Q641 -13 641 -17"+
    "Q641 -19 640 -21Q639 -22 636 -23Q634 -24 631 -24Q628 -25 626 -25V-24Q626 -17 624 -13Q623 -9 620 -6Q617 -2 611 0Q605 1 598 1ZM611 -25H603"+
    "Q599 -25 596 -24Q593 -24 591 -23Q589 -22 588 -20Q587 -19 587 -17Q587 -13 590 -11Q593 -9 599 -9Q602 -9 605 -11Q608 -12 610 -15Q611 -18 611 -24ZM596 -34"+
    "Q600 -35 604 -35H611V-46H596Z"],
  // மார்கழி
  [444, "M62 -57Q72 -57 77 -53Q83 -50 86 -43Q89 -36 89 -27Q89 -19 87 -14Q85 -9 81 -6Q79 -4 75 -2Q72 -1 67 -1Q62 0 55 0H8V-56H23V-11H41V-36Q41 -42 43 -46"+
    "Q44 -50 46 -52Q49 -55 53 -56Q57 -57 62 -57ZM63 -47Q62 -47 61 -46Q60 -46 58 -45Q57 -44 57 -41Q56 -39 56 -34V-11H60Q65 -11 68 -12Q71 -14 73 -17"+
    "Q74 -21 74 -27Q74 -32 73 -37Q72 -41 70 -44Q67 -47 63 -47ZM102 0V-56H161V-46H147V0H132V-46H116V0ZM194 21 184 13 201 -3V-46H186V0H171V-56H230V-46H216V0Z"+
    "M198 -66Q194 -66 192 -69Q189 -71 189 -74Q189 -78 192 -80Q194 -83 198 -83Q201 -83 203 -80Q206 -78 206 -74Q206 -71 203 -69Q201 -66 198 -66ZM258 1"+
    "Q250 1 245 -1Q239 -3 236 -7Q232 -11 232 -16Q232 -22 236 -26Q238 -29 243 -31V-56H304V-46H286V-35H286Q292 -35 296 -34Q301 -34 304 -33Q307 -31 309 -30"+
    "Q312 -27 314 -24Q316 -20 316 -16Q316 -8 311 -3Q306 1 296 1Q294 1 290 1Q287 1 285 0L287 -10Q289 -10 290 -10Q291 -10 293 -10Q297 -10 299 -11"+
    "Q302 -13 302 -17Q302 -19 300 -21Q299 -22 297 -23Q294 -24 291 -24Q288 -25 286 -25V-24Q286 -17 284 -13Q283 -9 280 -6Q277 -2 271 0Q265 1 258 1ZM271 -25"+
    "H263Q259 -25 256 -24Q253 -24 251 -23Q249 -22 248 -20Q247 -19 247 -17Q247 -13 250 -11Q254 -9 259 -9Q263 -9 265 -11Q268 -12 270 -15Q271 -18 271 -24Z"+
    "M256 -34Q260 -35 265 -35H271V-46H256ZM382 -57Q392 -57 397 -53Q403 -50 406 -43Q409 -36 409 -27Q409 -19 407 -14Q405 -9 401 -6Q399 -4 395 -2"+
    "Q392 -1 387 -1Q382 0 376 0Q376 2 377 4Q377 6 379 7Q381 7 382 8Q384 8 387 8H398V18H379Q377 23 374 25Q370 29 364 30Q359 32 351 32H347Q342 32 337 31"+
    "Q333 30 330 28Q328 26 326 24Q325 21 325 18Q325 12 329 8Q334 4 343 4Q345 4 347 4Q349 5 351 5L350 15Q349 15 348 15Q346 15 345 15Q342 15 340 15"+
    "Q339 16 339 18Q339 20 340 20Q341 21 343 21Q345 22 347 22H350Q354 22 358 21Q361 20 363 18Q365 16 367 13Q365 12 363 9Q361 5 361 0H328V-56H343V-11H361"+
    "V-36Q361 -42 362 -46Q364 -50 366 -52Q369 -55 373 -56Q377 -57 382 -57ZM383 -47Q382 -47 381 -46Q379 -46 378 -45Q377 -44 377 -41Q376 -39 376 -34V-11H380"+
    "Q385 -11 388 -12Q391 -14 392 -17Q394 -21 394 -27Q394 -32 393 -37Q392 -41 389 -44Q387 -47 383 -47ZM405 -85Q413 -85 419 -83Q424 -81 428 -77"+
    "Q430 -75 432 -71Q434 -68 435 -62Q436 -56 436 -47V0H421V-43Q421 -51 421 -56Q420 -61 419 -65Q418 -68 415 -71Q414 -73 411 -74Q409 -75 406 -75"+
    "Q401 -75 399 -73Q396 -71 395 -69Q394 -66 394 -64Q394 -61 395 -58Q396 -55 397 -52H383Q381 -54 381 -57Q380 -60 380 -64Q380 -69 382 -73Q384 -77 388 -80"+
    "Q392 -83 396 -84Q401 -85 405 -85Z"],
  // தை
  [220, "M28 1Q21 1 16 -2Q10 -4 7 -10Q4 -16 4 -24Q4 -34 10 -42Q14 -49 24 -53Q33 -57 46 -57Q52 -57 57 -57Q62 -56 67 -54Q70 -53 73 -51Q77 -54 81 -55"+
    "Q87 -57 93 -57Q104 -57 111 -53Q117 -49 120 -43Q124 -36 124 -28Q124 -22 122 -17Q121 -11 119 -7Q117 -2 115 1L102 -5Q105 -9 107 -14Q109 -20 109 -27"+
    "Q109 -33 107 -38Q104 -42 101 -44Q97 -46 92 -46Q88 -46 84 -46Q83 -45 82 -45Q87 -40 90 -35Q94 -28 94 -19Q94 -13 92 -8Q90 -4 85 -1Q81 1 74 1Q67 1 63 -2"+
    "Q58 -4 56 -9Q54 -13 54 -19Q54 -24 56 -30Q58 -35 61 -39Q62 -41 64 -43Q61 -44 58 -45Q53 -46 46 -46Q38 -46 32 -44Q26 -41 22 -37Q21 -35 20 -33"+
    "Q24 -35 30 -35Q38 -35 43 -30Q48 -26 48 -17Q48 -12 46 -7Q43 -3 39 -1Q34 1 28 1ZM73 -37Q73 -37 73 -36Q70 -33 69 -29Q68 -25 68 -19Q68 -14 70 -11"+
    "Q72 -9 74 -9Q76 -9 78 -10Q79 -12 80 -14Q80 -17 80 -20Q80 -26 77 -32Q76 -35 73 -37ZM18 -21Q18 -17 19 -15Q20 -12 22 -10Q24 -9 27 -9Q29 -9 31 -10"+
    "Q32 -11 33 -13Q34 -14 34 -17Q34 -20 32 -22Q30 -25 26 -25Q22 -25 19 -22Q18 -22 18 -21ZM158 1Q151 1 145 -1Q139 -3 136 -7Q133 -11 133 -16Q133 -22 136 -26"+
    "Q139 -29 143 -31V-56H205V-46H186V-35Q194 -34 200 -32Q207 -30 212 -24Q216 -19 216 -10Q216 -3 213 2Q210 7 205 10Q202 12 197 14Q193 15 186 16"+
    "Q180 17 172 17H164Q158 17 155 17Q153 18 151 19Q150 20 149 22Q148 24 148 27Q148 28 148 29Q148 30 148 31L134 32Q133 30 133 28Q133 26 133 24"+
    "Q133 19 135 16Q137 12 140 10Q142 9 144 8Q147 7 150 7Q154 6 159 6H168Q177 6 183 6Q188 5 192 4Q195 2 197 0Q199 -2 200 -5Q201 -8 201 -11Q201 -15 200 -18"+
    "Q198 -21 195 -22Q192 -24 188 -24Q187 -24 186 -24V-24Q186 -17 185 -13Q183 -9 181 -6Q177 -2 171 0Q166 1 158 1ZM172 -25H163Q160 -25 157 -24"+
    "Q153 -24 151 -23Q149 -22 148 -20Q148 -19 148 -17Q148 -13 151 -11Q154 -10 159 -10Q163 -10 166 -11Q169 -12 170 -15Q172 -18 172 -24ZM156 -34"+
    "Q160 -35 165 -35H172V-46H156Z"],
  // மாசி
  [271, "M62 -57Q72 -57 77 -53Q83 -50 86 -43Q89 -36 89 -27Q89 -19 87 -14Q85 -9 81 -6Q79 -4 75 -2Q72 -1 67 -1Q62 0 55 0H8V-56H23V-11H41V-36Q41 -42 43 -46"+
    "Q44 -50 46 -52Q49 -55 53 -56Q57 -57 62 -57ZM63 -47Q62 -47 61 -46Q60 -46 58 -45Q57 -44 57 -41Q56 -39 56 -34V-11H60Q65 -11 68 -12Q71 -14 73 -17"+
    "Q74 -21 74 -27Q74 -32 73 -37Q72 -41 70 -44Q67 -47 63 -47ZM102 0V-56H161V-46H147V0H132V-46H116V0ZM189 1Q181 1 175 -1Q170 -3 166 -7Q163 -11 163 -16"+
    "Q163 -22 167 -26Q169 -29 173 -31V-56H235V-46H216V-35H235V-25H216V-24Q216 -17 215 -13Q214 -9 211 -6Q207 -2 202 0Q196 1 189 1ZM202 -25H194"+
    "Q190 -25 187 -24Q184 -24 182 -23Q180 -22 179 -20Q178 -19 178 -17Q178 -13 181 -11Q184 -10 190 -10Q193 -10 196 -11Q199 -12 200 -15Q202 -18 202 -24Z"+
    "M187 -34Q191 -35 195 -35H202V-46H187ZM229 -85Q238 -85 244 -83Q250 -81 254 -77Q256 -75 258 -71Q260 -68 261 -62Q263 -56 263 -46V0H248V-43"+
    "Q248 -50 247 -55Q247 -60 245 -64Q244 -68 240 -71Q239 -72 236 -73Q233 -74 228 -74Q224 -74 220 -73Q218 -71 216 -68Q215 -66 215 -63Q215 -60 216 -57"+
    "Q217 -55 218 -52H204Q202 -54 201 -57Q201 -60 201 -64Q201 -69 203 -73Q205 -77 209 -80Q213 -83 218 -84Q224 -85 229 -85Z"],
  // பங்குனி
  [486, "M8 0V-56H23V-11H60V-56H75V0ZM91 0V-56H156V-46H135V-33Q138 -34 141 -35Q144 -36 148 -36Q155 -36 159 -34Q163 -32 164 -28Q166 -24 166 -21Q166 -18 165 -15"+
    "Q164 -12 163 -11H178V-56H193V0H120V-11H148Q150 -12 150 -14Q151 -16 151 -18Q151 -22 149 -24Q147 -26 144 -26Q142 -26 140 -25Q137 -24 135 -22V-16H120V-46"+
    "H106V0ZM142 -66Q139 -66 136 -69Q134 -71 134 -74Q134 -78 136 -80Q139 -83 142 -83Q146 -83 148 -80Q150 -78 150 -74Q150 -71 148 -69Q146 -66 142 -66ZM257 1"+
    "Q250 1 244 -1Q238 -3 235 -7Q232 -11 232 -16Q232 -22 235 -26Q238 -29 242 -31V-56H304V-46H285V-34Q291 -34 295 -32Q302 -30 307 -26Q311 -21 313 -16"+
    "Q315 -11 315 -5Q315 3 312 9Q309 16 304 20Q300 24 293 27Q287 30 279 31Q272 32 264 32H262Q249 32 240 29Q231 27 224 22Q218 17 214 11Q210 5 209 -1"+
    "Q207 -8 207 -14V-16Q207 -24 209 -32Q211 -39 214 -46Q217 -52 220 -57L232 -50Q229 -46 226 -40Q224 -34 222 -29Q221 -23 221 -18V-15Q221 -8 223 -1"+
    "Q226 6 230 11Q235 16 243 18Q251 21 262 21H262Q271 21 278 20Q285 18 290 15Q295 12 297 7Q300 2 300 -5Q300 -12 297 -16Q294 -20 288 -22Q287 -23 285 -24"+
    "Q285 -17 284 -13Q282 -9 280 -6Q276 -2 270 0Q265 1 257 1ZM271 -25H262Q259 -25 256 -24Q252 -24 250 -23Q248 -22 248 -20Q247 -19 247 -17Q247 -13 250 -11"+
    "Q253 -10 258 -10Q262 -10 265 -11Q268 -12 269 -15Q271 -18 271 -24ZM256 -34Q260 -35 264 -35H271V-46H256ZM346 1Q340 1 334 -2Q329 -4 326 -10"+
    "Q323 -16 323 -24Q323 -34 328 -42Q333 -49 343 -53Q352 -57 365 -57Q371 -57 376 -57Q381 -56 386 -54Q389 -53 393 -51Q395 -52 398 -53Q402 -55 407 -55"+
    "Q413 -56 421 -56H453V-46H439V0H424V-46H420Q414 -46 411 -45Q407 -45 405 -44Q404 -44 402 -44Q406 -40 409 -35Q413 -28 413 -19Q413 -13 411 -8"+
    "Q409 -4 404 -1Q400 1 393 1Q386 1 382 -2Q377 -4 375 -9Q373 -13 373 -19Q373 -24 375 -29Q376 -34 380 -39Q381 -41 383 -43Q380 -44 377 -45Q372 -46 365 -46"+
    "Q357 -46 351 -44Q345 -41 341 -37Q340 -35 338 -33Q343 -35 349 -35Q357 -35 362 -30Q367 -26 367 -17Q367 -12 365 -7Q362 -3 358 -1Q353 1 346 1ZM393 -36"+
    "Q392 -36 391 -35Q389 -32 388 -28Q387 -24 387 -20Q387 -14 389 -12Q390 -9 393 -9Q395 -9 397 -10Q398 -12 399 -14Q399 -17 399 -20Q399 -26 396 -32"+
    "Q395 -34 393 -36ZM337 -21Q337 -17 338 -15Q339 -12 341 -10Q343 -9 346 -9Q348 -9 350 -10Q351 -11 352 -13Q353 -14 353 -17Q353 -20 351 -22Q349 -25 345 -25"+
    "Q341 -25 338 -22Q337 -22 337 -21ZM447 -85Q454 -85 460 -83Q466 -81 469 -77Q472 -75 473 -71Q475 -68 476 -62Q478 -56 478 -47V0H463V-43Q463 -51 462 -56"+
    "Q462 -61 460 -65Q459 -68 457 -71Q455 -73 452 -74Q450 -75 447 -75Q443 -75 440 -73Q438 -71 436 -69Q435 -66 435 -64Q435 -61 436 -58Q437 -55 439 -52H424"+
    "Q423 -54 422 -57Q421 -60 421 -64Q421 -69 423 -73Q426 -77 429 -80Q433 -83 437 -84Q442 -85 447 -85Z"],
];

const LATIN_SHAPES: Record<string, [number, string]> = {
  "0": [57, "M54 -36Q54 -27 52 -20Q51 -14 48 -9Q45 -4 40 -2Q35 1 28 1Q20 1 14 -3Q9 -8 6 -16Q4 -24 4 -36Q4 -47 6 -56Q8 -64 14 -68Q19 -72 28 -72Q37 -72 43 -68"+
    "Q48 -64 51 -56Q54 -47 54 -36ZM19 -36Q19 -28 20 -22Q20 -17 23 -14Q25 -11 28 -11Q32 -11 34 -14Q37 -17 38 -22Q38 -28 38 -36Q38 -44 38 -49Q37 -55 34 -58"+
    "Q32 -60 28 -60Q25 -60 23 -58Q20 -55 20 -49Q19 -44 19 -36Z"],
  "1": [57, "M41 0H26V-41Q26 -43 26 -46Q26 -48 26 -51Q26 -53 27 -56Q26 -55 24 -53Q23 -52 21 -51L13 -44L6 -53L29 -71H41Z"],
  "2": [57, "M54 0H4V-10L22 -29Q27 -34 31 -38Q34 -42 35 -45Q37 -48 37 -51Q37 -56 35 -58Q32 -60 28 -60Q24 -60 20 -58Q16 -56 12 -52L4 -62Q7 -65 10 -67Q14 -70 18 -71"+
    "Q23 -72 29 -72Q36 -72 41 -70Q46 -67 49 -63Q52 -59 52 -53Q52 -47 50 -42Q47 -37 43 -33Q38 -28 32 -22L23 -13V-13H54Z"],
  "3": [57, "M51 -55Q51 -50 49 -47Q47 -43 44 -41Q40 -39 36 -38V-37Q44 -36 49 -32Q53 -28 53 -21Q53 -15 50 -10Q47 -5 41 -2Q34 1 24 1Q18 1 13 0Q8 -1 4 -3V-16"+
    "Q8 -13 13 -12Q18 -11 23 -11Q31 -11 34 -14Q37 -17 37 -22Q37 -25 36 -27Q34 -29 31 -30Q27 -31 20 -31H15V-42H20Q27 -42 30 -44Q34 -45 35 -47Q36 -49 36 -52"+
    "Q36 -56 34 -58Q32 -60 26 -60Q23 -60 20 -59Q17 -58 15 -57Q13 -56 11 -55L4 -65Q8 -68 14 -70Q19 -72 27 -72Q38 -72 45 -68Q51 -64 51 -55Z"],
  "4": [57, "M56 -15H47V0H32V-15H2V-25L33 -71H47V-26H56ZM32 -39Q32 -40 32 -43Q32 -45 32 -47Q32 -50 33 -52Q33 -53 33 -54H32Q32 -52 30 -50Q30 -48 28 -46L15 -26H32Z"],
  "5": [57, "M30 -46Q36 -46 42 -43Q47 -41 50 -36Q53 -31 53 -24Q53 -16 49 -11Q46 -5 40 -2Q34 1 24 1Q18 1 14 0Q9 -1 5 -3V-16Q9 -14 14 -13Q19 -11 24 -11Q28 -11 31 -12"+
    "Q34 -14 36 -16Q37 -19 37 -23Q37 -28 34 -31Q30 -33 23 -33Q20 -33 17 -33Q14 -32 12 -32L6 -35L9 -71H48V-59H22L21 -45Q23 -45 25 -45Q26 -46 30 -46Z"],
  "6": [57, "M4 -30Q4 -36 4 -42Q5 -48 8 -54Q10 -59 14 -63Q18 -68 24 -70Q30 -72 39 -72Q41 -72 44 -72Q47 -72 49 -72V-59Q47 -60 45 -60Q42 -60 40 -60Q34 -60 29 -59"+
    "Q25 -57 22 -54Q20 -51 19 -47Q18 -43 17 -38H18Q19 -40 21 -42Q24 -44 26 -45Q30 -46 34 -46Q40 -46 44 -44Q49 -41 51 -36Q54 -31 54 -24Q54 -16 51 -10"+
    "Q48 -5 43 -2Q37 1 30 1Q24 1 19 -1Q15 -3 11 -7Q8 -10 6 -16Q4 -22 4 -30ZM29 -11Q34 -11 36 -14Q39 -17 39 -24Q39 -29 37 -32Q34 -35 30 -35Q26 -35 24 -33"+
    "Q21 -32 20 -30Q18 -27 18 -25Q18 -22 19 -20Q20 -18 21 -16Q23 -14 25 -12Q27 -11 29 -11Z"],
  "7": [57, "M11 0 38 -59H3V-71H54V-62L27 0Z"],
  "8": [57, "M29 -72Q35 -72 40 -70Q45 -68 48 -65Q51 -61 51 -55Q51 -51 50 -48Q48 -44 45 -42Q42 -40 39 -38Q42 -36 46 -33Q49 -30 51 -27Q54 -23 54 -18Q54 -13 50 -8"+
    "Q47 -4 42 -1Q36 1 29 1Q21 1 15 -1Q9 -4 6 -8Q4 -12 4 -18Q4 -23 5 -27Q7 -30 10 -33Q13 -36 17 -37Q14 -39 11 -42Q9 -44 7 -48Q6 -51 6 -55Q6 -61 9 -65"+
    "Q12 -68 17 -70Q23 -72 29 -72ZM18 -19Q18 -15 20 -13Q23 -10 28 -10Q34 -10 37 -12Q40 -15 40 -19Q40 -22 38 -24Q36 -26 34 -27Q32 -29 29 -30L28 -31"+
    "Q25 -30 22 -28Q20 -26 19 -24Q18 -22 18 -19ZM28 -61Q25 -61 22 -59Q20 -58 20 -54Q20 -52 21 -50Q22 -48 24 -47Q26 -45 29 -44Q31 -45 33 -46Q35 -48 36 -50"+
    "Q37 -51 37 -54Q37 -58 35 -59Q32 -61 28 -61Z"],
  "9": [57, "M54 -41Q54 -35 53 -29Q52 -23 50 -17Q47 -12 43 -8Q39 -4 33 -1Q27 1 18 1Q16 1 13 1Q10 1 8 0V-12Q10 -11 12 -11Q15 -11 17 -11Q24 -11 28 -12Q32 -14 35 -17"+
    "Q37 -20 38 -24Q40 -28 40 -33H39Q38 -31 36 -29Q34 -27 31 -26Q28 -25 23 -25Q17 -25 13 -27Q8 -30 6 -35Q3 -40 3 -47Q3 -55 6 -61Q9 -66 15 -69Q20 -72 28 -72"+
    "Q33 -72 38 -70Q42 -68 46 -65Q50 -61 52 -55Q54 -49 54 -41ZM28 -60Q23 -60 21 -57Q18 -54 18 -48Q18 -42 20 -39Q23 -36 28 -36Q31 -36 33 -38Q36 -39 37 -42"+
    "Q39 -44 39 -46Q39 -49 38 -51Q37 -54 36 -56Q34 -58 32 -59Q30 -60 28 -60Z"],
  "d": [63, "M25 1Q16 1 10 -6Q5 -13 5 -27Q5 -41 10 -48Q16 -56 26 -56Q30 -56 32 -55Q35 -54 37 -52Q40 -50 41 -48H42Q41 -49 41 -53Q41 -56 41 -59V-76H56V0H44L41 -7H41"+
    "Q39 -5 37 -3Q35 -1 32 0Q29 1 25 1ZM30 -11Q37 -11 39 -15Q42 -18 42 -26V-27Q42 -35 39 -39Q37 -43 30 -43Q26 -43 23 -39Q20 -35 20 -27Q20 -19 23 -15"+
    "Q26 -11 30 -11Z"],
  " ": [26, ""],
  "l": [30, "M22 0H7V-76H22Z"],
  "e": [60, "M31 -56Q38 -56 44 -53Q49 -50 52 -44Q55 -39 55 -31V-24H20Q20 -17 24 -14Q27 -10 34 -10Q39 -10 43 -11Q48 -12 52 -14V-3Q48 -1 44 0Q39 1 32 1Q24 1 18 -2"+
    "Q12 -5 8 -11Q5 -18 5 -27Q5 -36 8 -43Q11 -49 17 -52Q23 -56 31 -56ZM31 -45Q26 -45 24 -42Q21 -39 20 -34H41Q41 -37 40 -39Q39 -42 37 -43Q34 -45 31 -45Z"],
  "f": [39, "M38 -43H25V0H10V-43H2V-51L10 -55V-59Q10 -66 13 -69Q15 -73 19 -75Q24 -76 30 -76Q34 -76 37 -76Q41 -75 43 -74L39 -63Q38 -64 36 -64Q34 -65 31 -65Q28 -65 27 -63Q25 -61 25 -58V-55H38Z"],
  "t": [43, "M31 -11Q33 -11 36 -11Q38 -12 40 -13V-2Q38 0 34 0Q31 1 26 1Q22 1 18 -1Q14 -2 12 -6Q9 -10 9 -17V-43H2V-50L10 -55L15 -66H24V-55H40V-43H24V-17Q24 -14 26 -12Q28 -11 31 -11Z"],
  "%": [90, "M20 -72Q28 -72 32 -67Q37 -61 37 -50Q37 -40 33 -34Q28 -28 20 -28Q12 -28 8 -34Q3 -40 3 -50Q3 -61 7 -67Q12 -72 20 -72ZM20 -63Q17 -63 16 -59Q15 -56 15 -50"+
    "Q15 -44 16 -41Q17 -37 20 -37Q23 -37 24 -40Q25 -44 25 -50Q25 -56 24 -59Q23 -63 20 -63ZM71 -71 31 0H19L59 -71ZM70 -44Q78 -44 83 -38Q87 -32 87 -22"+
    "Q87 -11 83 -5Q78 1 70 1Q62 1 58 -5Q53 -11 53 -22Q53 -32 57 -38Q62 -44 70 -44ZM70 -34Q67 -34 66 -31Q65 -28 65 -22Q65 -15 66 -12Q67 -9 70 -9"+
    "Q73 -9 74 -12Q75 -15 75 -22Q75 -28 74 -31Q73 -34 70 -34Z"],
  "·": [28, "M5 -35Q5 -40 8 -42Q10 -44 14 -44Q18 -44 20 -42Q23 -40 23 -35Q23 -31 20 -29Q18 -27 14 -27Q10 -27 8 -29Q5 -31 5 -35Z"],
  "-": [32, "M3 -21V-33H29V-21Z"],
};

// The footer line is drawn as ONE vector image so Tamil and numbers share
// the same bold weight and size (Noto Sans / Noto Sans Tamil Bold, SIL OFL).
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
      if (g[1]) body += `<path transform="translate(${x} 0)" fill="${part.color}" d="${g[1]}"/>`;
      x += g[0];
    }
  }
  if (tamil) {
    const [w, d] = TAMIL_SHAPES[tamil.index];
    body += `<path transform="translate(${x} 0)" fill="${tamil.color}" d="${d}"/>`;
    x += w;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -90 ${x} 130">` + body + `</svg>`;
  return {
    src: "data:image/svg+xml;base64," + btoa(svg),
    width: Math.round((x * height) / 130),
    height,
  };
}

const FONT='"SF Pro Display", "SF Pro", Arial, sans-serif';
const RED="#FF454B";
const THEMES={
  light:{bg:"#2B3E2B",text:"#F7F2E4",month:"#F7F2E4",currentMonthBg:"#FFD479",currentMonthText:"#1F2E1F",wk:"#F5E6A8",weekday:"#8FE8BC",weekend:"#FF6B70",weekChipBg:"#456445",weekChipText:"#F7F2E4",curWeekBg:"#F0C65E",curWeekText:"#2B3E2B",footLeft:"#FFD479",footPct:"#8FF2C4",footDot:"#F5E6A8",footTamil:"#FFB199",holDate:"#FFD479",holName:"#F7F2E4",holSep:"#8FA58F",monthPast:"#A7BCA7",monthFuture:"#9FDFFF",starFill:"#FFB199",starText:"#3B1A10",pastDay:"#A3B3A0",year:"#FF9C8F",evBirth:"#FFB6C6",evAstro:"#9FDFFF"},
  dark:{bg:"#08090C",text:"#F5F7FA",month:"#F5F7FA",currentMonthBg:"#FFC857",currentMonthText:"#08090C",wk:"#F5E6A8",weekday:"#8FD3F0",weekend:"#FF6B70",weekChipBg:"#1F4A52",weekChipText:"#D9F3F7",curWeekBg:"#8A6A2F",curWeekText:"#FFF4DC",footLeft:"#FFC857",footPct:"#6FE3C8",footDot:"#6B7482",footTamil:"#FF9EC4",holDate:"#FFC857",holName:"#E6EAF0",holSep:"#6B7482",monthPast:"#8691A3",monthFuture:"#8CE6B4",starFill:"#FF9EC4",starText:"#2A0A18",pastDay:"#7F8999",year:"#FF6B70",evBirth:"#FF9EC4",evAstro:"#8FD3F0"},
};
type Theme=typeof THEMES.light;
function sundayWeekNumber(date:Date){
  const year=date.getUTCFullYear(),jan1=new Date(Date.UTC(year,0,1));
  const firstSunday=new Date(Date.UTC(year,0,1-jan1.getUTCDay()));
  return Math.floor((date.getTime()-firstSunday.getTime())/(7*86400000))+1;
}
type MoonSets={full:Set<string>;news:Set<string>;stars:Set<string>};
function starSrc(fill:string,stroke:string){
  const R=15,r=8.2,pts:string[]=[];
  for(let i=0;i<10;i++){
    const a=-Math.PI/2+i*Math.PI/5,rad=i%2===0?R:r;
    pts.push(`${(16+rad*Math.cos(a)).toFixed(2)},${(16.6+rad*Math.sin(a)).toFixed(2)}`);
  }
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><polygon points="${pts.join(" ")}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}
function monthGrid(year:number,monthIndex:number,today:{year:number;month:number;day:number},t:Theme,moons:MoonSets|null,rowH:number){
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
  const CONTENT_W = 790, CARD_H = 236, SUBYEAR_H = 44, MIN_K = 0.9;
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
