import { ImageResponse } from "@vercel/og";
import SunCalc from "suncalc";

export const runtime = "edge";
export const dynamic = "force-dynamic";

const INDIA_TZ = "Asia/Kolkata";
const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

function getIndiaDate(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: INDIA_TZ, year: "numeric", month: "numeric", day: "numeric"
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function monthGrid(year: number, monthIndex: number, today: {year:number; month:number; day:number}, dark: boolean) {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: Array<JSX.Element | null> = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= count; d++) {
    const isToday = year === today.year && monthIndex + 1 === today.month && d === today.day;
    cells.push(
      <div key={d} style={{
        width: "100%", height: 19, display: "flex", alignItems: "center",
        justifyContent: "center", color: isToday ? "#ffffff" : (dark ? "#f1f1f1" : "#171717"),
        background: isToday ? "#e53935" : "transparent",
        borderRadius: 999, fontSize: 14, fontWeight: isToday ? 700 : 400
      }}>{d}</div>
    );
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", width: "100%", rowGap: 2 }}>
      {cells.map((cell, i) => (
        <div key={i} style={{ width: "14.2857%", height: 21, display: "flex", justifyContent: "center", alignItems: "center" }}>
          {cell}
        </div>
      ))}
    </div>
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return new Response("Missing or invalid coordinates. Add lat and lon query parameters.", { status: 400 });
  }

  const now = new Date();
  const today = getIndiaDate(now);
  const solar = SunCalc.getTimes(now, lat, lon);
  const dark = now < solar.sunrise || now >= solar.sunset;
  const bg = dark ? "#08090c" : "#ffffff";
  const fg = dark ? "#f1f1f1" : "#171717";

  const monthCards = months.map((name, index) => {
    const current = index + 1 === today.month;
    return (
      <div key={name} style={{ display: "flex", flexDirection: "column", padding: "4px 8px 5px", width: "33.3333%", height: 25 + 7 * 22, boxSizing: "border-box" }}>
        <div style={{ color: current ? "#e53935" : fg, fontSize: 19, fontWeight: 700, marginBottom: 5 }}>{name}</div>
        {monthGrid(today.year, index, today, dark)}
      </div>
    );
  });

  return new ImageResponse(
    <div style={{
      width: "900px", height: "1950px", display: "flex", flexDirection: "column",
      background: bg, color: fg, padding: "465px 55px 45px",
      fontFamily: "Arial, sans-serif", boxSizing: "border-box"
    }}>
      <div style={{ display: "flex", justifyContent: "center", fontSize: 30, fontWeight: 700, marginBottom: 24 }}>{today.year}</div>
      <div style={{ display: "flex", flexWrap: "wrap", alignContent: "flex-start", width: "100%" }}>
        {monthCards}
      </div>
    </div>,
    { width: 900, height: 1950, headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
