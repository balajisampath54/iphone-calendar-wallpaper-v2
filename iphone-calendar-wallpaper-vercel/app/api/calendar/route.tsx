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
const HOLIDAY_WINDOW_DAYS = 28;
const HOLIDAY_MAX_LINES = 4;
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
