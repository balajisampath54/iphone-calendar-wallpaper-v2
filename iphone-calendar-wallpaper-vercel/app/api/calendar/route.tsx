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

function sundayWeekNumber(date: Date) {
  const year = date.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const firstSunday = new Date(Date.UTC(year, 0, 1 - jan1.getUTCDay()));
  return Math.floor((date.getTime() - firstSunday.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1;
}

function monthGrid(year: number, monthIndex: number, today: {year:number; month:number; day:number}, dark: boolean) {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= count; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const rows = [];
  for (let i = 0; i < cells.length; i += 7) {
    const weekStart = new Date(Date.UTC(year, monthIndex, 1 - firstDay + i));
    rows.push({ week: sundayWeekNumber(weekStart), days: cells.slice(i, i + 7) });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", rowGap: 3 }}>
      {rows.map((row, rowIndex) => (
        <div key={rowIndex} style={{ display: "flex", width: "100%", height: 26, alignItems: "center" }}>
          <div style={{
            width: "14%", display: "flex", justifyContent: "center", alignItems: "center",
            color: dark ? "#101827" : "#ffffff",
            background: dark ? "#9fc5ff" : "#244fa8",
            borderRadius: 7, fontSize: 14, fontWeight: 800, height: 23
          }}>{row.week}</div>
          {row.days.map((d, i) => {
            const isToday = d !== null && year === today.year && monthIndex + 1 === today.month && d === today.day;
            return (
              <div key={i} style={{
                width: "12.2857%", height: 24, display: "flex", alignItems: "center", justifyContent: "center",
                color: isToday ? "#ffffff" : (dark ? "#ffffff" : "#111111"),
                background: isToday ? "#d92727" : "transparent",
                borderRadius: 999, fontSize: 17, fontWeight: isToday ? 800 : 700
              }}>{d ?? ""}</div>
            );
          })}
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
  const fg = dark ? "#ffffff" : "#111111";

  const monthCards = months.map((name, index) => {
    const current = index + 1 === today.month;
    return (
      <div key={name} style={{
        display: "flex", flexDirection: "column", padding: "5px 8px 7px",
        width: "33.3333%", height: 250, boxSizing: "border-box"
      }}>
        <div style={{
          color: current ? "#e53935" : fg,
          fontSize: 23, fontWeight: 800, marginBottom: 7
        }}>{name}</div>
        <div style={{
          display: "flex", width: "100%", marginBottom: 5,
          fontSize: 15, fontWeight: 800
        }}>
          <div style={{
            width: "14%", textAlign: "center",
            color: dark ? "#9fc5ff" : "#244fa8"
          }}>Wk</div>
          {["S", "M", "T", "W", "T", "F", "S"].map((day, i) => (
            <div key={i} style={{
              width: "12.2857%", textAlign: "center",
              color: i === 0
                ? (dark ? "#ff9292" : "#c62828")
                : (dark ? "#9fc5ff" : "#244fa8")
            }}>{day}</div>
          ))}
        </div>
        {monthGrid(today.year, index, today, dark)}
      </div>
    );
  });

  return new ImageResponse(
    <div style={{
      width: "900px", height: "1950px", display: "flex", flexDirection: "column",
      background: bg, color: fg, padding: "520px 55px 45px",
      fontFamily: "Arial, sans-serif", boxSizing: "border-box"
    }}>
      <div style={{
        display: "flex", justifyContent: "center",
        fontSize: 36, fontWeight: 800, marginBottom: 28
      }}>{today.year}</div>
      <div style={{
        display: "flex", flexWrap: "wrap", alignContent: "flex-start", width: "100%"
      }}>
        {monthCards}
      </div>
    </div>,
    { width: 900, height: 1950, headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
