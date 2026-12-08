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

function monthGrid(
  year: number,
  monthIndex: number,
  today: {year:number; month:number; day:number},
  dark: boolean
) {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= count; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const rows = [];
  for (let i = 0; i < cells.length; i += 7) {
    const weekStart = new Date(Date.UTC(year, monthIndex, 1 - firstDay + i));
    const days = cells.slice(i, i + 7);
    const isCurrentWeek = monthIndex + 1 === today.month &&
      days.some(d => d !== null && d === today.day);
    rows.push({
      week: sundayWeekNumber(weekStart),
      days,
      isCurrentWeek
    });
  }

  return (
    <div style={{
      display: "flex", flexDirection: "column", width: "100%",
      rowGap: 3, alignItems: "center"
    }}>
      {rows.map((row, rowIndex) => (
        <div key={rowIndex} style={{
          display: "flex", width: "100%", height: 26,
          alignItems: "center", justifyContent: "center"
        }}>
          <div style={{
            width: "14%", height: 24, boxSizing: "border-box",
            display: "flex", justifyContent: "center", alignItems: "center",
            color: row.isCurrentWeek ? (dark ? "#fff4dc" : "#59421d") : (dark ? "#d7eee9" : "#244a45"),
            background: row.isCurrentWeek
              ? (dark ? "#755b36" : "#f3e4c8")
              : (dark ? "#31534e" : "#dcece8"),
            borderRadius: 6, fontSize: 15, fontWeight: 800
          }}>{row.week}</div>
          {row.days.map((d, i) => {
            const isToday = d !== null && year === today.year &&
              monthIndex + 1 === today.month && d === today.day;
            return (
              <div key={i} style={{
                width: "12.2857%", height: 25, boxSizing: "border-box",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: isToday ? "#ffffff" : (dark ? "#ffffff" : "#111111"),
                background: isToday ? "#d92727" : "transparent",
                borderRadius: 999, fontSize: 17,
                fontWeight: isToday ? 800 : 700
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

  if (!Number.isFinite(lat) || !Number.isFinite(lon) ||
      Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return new Response(
      "Missing or invalid coordinates. Add lat and lon query parameters.",
      { status: 400 }
    );
  }

  const now = new Date();
  const today = getIndiaDate(now);
  const solar = SunCalc.getTimes(now, lat, lon);
  const dark = now < solar.sunrise || now >= solar.sunset;
  const bg = dark ? "#08090c" : "#ffffff";
  const fg = dark ? "#ffffff" : "#111111";
  const todayWeekday = new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay();

  const monthCards = months.map((name, index) => {
    const current = index + 1 === today.month;
    return (
      <div key={name} style={{
        display: "flex", flexDirection: "column", alignItems: "center",
        padding: "5px 8px 7px", width: "33.3333%",
        height: 250, boxSizing: "border-box"
      }}>
        <div style={{
          width: "100%", textAlign: "center",
          color: current ? "#e53935" : fg,
          fontFamily: "Georgia, serif",
          fontSize: 24, fontWeight: 800, marginBottom: 8
        }}>{name}</div>

        <div style={{
          display: "flex", width: "100%", height: 25,
          marginBottom: 5, alignItems: "center",
          justifyContent: "center", fontSize: 15, fontWeight: 800
        }}>
          <div style={{
            width: "14%", textAlign: "center",
            color: dark ? "#c4ded8" : "#456b65",
            fontWeight: 800
          }}>Wk</div>
          {["S", "M", "T", "W", "T", "F", "S"].map((day, i) => {
            const isTodayWeekday = current && i === todayWeekday;
            const isWeekend = i === 0 || i === 6;
            return (
              <div key={i} style={{
                width: "12.2857%", height: 24, boxSizing: "border-box",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: isWeekend
                  ? (dark ? "#e7a0a0" : "#b94b4b")
                  : (dark ? "#c4ded8" : "#456b65"),
                background: "transparent",
                border: isTodayWeekday ? "2px solid #d85b55" : "2px solid transparent",
                borderRadius: 5, fontWeight: 900
              }}>{day}</div>
            );
          })}
        </div>

        {monthGrid(today.year, index, today, dark)}
      </div>
    );
  });

  return new ImageResponse(
    <div style={{
      width: "900px", height: "1950px", display: "flex",
      flexDirection: "column", alignItems: "center",
      background: bg, color: fg, padding: "520px 55px 45px",
      fontFamily: "Arial, sans-serif", boxSizing: "border-box"
    }}>
      <div style={{
        width: "100%", display: "flex", justifyContent: "center",
        textAlign: "center", fontFamily: "Georgia, serif",
        fontSize: 46, fontWeight: 900, marginBottom: 30,
        letterSpacing: 1
      }}>{today.year}</div>
      <div style={{
        display: "flex", flexWrap: "wrap", alignContent: "flex-start",
        justifyContent: "center", width: "100%"
      }}>
        {monthCards}
      </div>
    </div>,
    { width: 900, height: 1950, headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
