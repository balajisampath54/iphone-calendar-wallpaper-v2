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
    "M43 -25H34Q31 -25 28 -24Q25 -24 22 -23Q21 -22 20 -20Q19 -19 19 -17Q19 -13 22 -11Q25 -10 30 -10Q34 -10 37 -11Q40 -12 41 -15Q43 -18 43 -24ZM28 