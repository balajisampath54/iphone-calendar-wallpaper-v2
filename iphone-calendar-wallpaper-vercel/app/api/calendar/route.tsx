
import { ImageResponse } from "@vercel/og";
import SunCalc from "suncalc";
// @ts-ignore
import tzlookup from "tz-lookup";

export const runtime = "edge";
export const dynamic = "force-dynamic";
export const preferredRegion = ["bom1"];

const DEFAULT_TZ = "Asia/Kolkata";

const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const FONT = '"SF Pro Display", "SF Pro", Arial, sans-serif';
const RED = "#FF454B";

const THEMES = {
  light: {
    bg: "#E9E2D5",
    text: "#30343B",
    month: "#30343B",
    currentMonthBg: "#D8C6A3",
    currentMonthText: "#30343B",
    wk: "#746B5E",
    weekday: "#596C65",
    weekend: "#B65B5B",
    weekChipBg: "#D5D0C5",
    weekChipText: "#414A46",
    curWeekBg: "#C6A86D",
    curWeekText: "#292D32",
  },
  dark: {
    bg: "#15191D",
    text: "#E8E9E7",
    month: "#E8E9E7",
    currentMonthBg: "#6B5740",
    currentMonthText: "#FFF2D7",
    wk: "#C5D4CE",
    weekday: "#B9D9CC",
    weekend: "#E49A9A",
    weekChipBg: "#354641",
    weekChipText: "#E1EBE5",
    curWeekBg: "#755D3C",
    curWeekText: "#FFF0D0",
  },
};

type Theme = typeof THEMES.light;

function getLocalParts(now: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);

  const get = (type: string) =>
    Number(parts.find(p => p.type === type)?.value);

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

function sundayWeekNumber(date: Date) {
  const year = date.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const firstSunday = new Date(
    Date.UTC(year, 0, 1 - jan1.getUTCDay())
  );

  return (
    Math.floor(
      (date.getTime() - firstSunday.getTime()) /
      (7 * 24 * 60 * 60 * 1000)
    ) + 1
  );
}

function monthGrid(
  year: number,
  monthIndex: number,
  today: { year: number; month: number; day: number },
  t: Theme
) {
  const firstDay = new Date(
    Date.UTC(year, monthIndex, 1)
  ).getUTCDay();

  const count = new Date(
    Date.UTC(year, monthIndex + 1, 0)
  ).getUTCDate();

  const cells: Array<number | null> = [];

  for (let i = 0; i < firstDay; i++) {
    cells.push(null);
  }

  for (let d = 1; d <= count; d++) {
    cells.push(d);
  }

  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const rows = [];

  for (let i = 0; i < cells.length; i += 7) {
    const weekStart = new Date(
      Date.UTC(year, monthIndex, 1 - firstDay + i)
    );

    const days = cells.slice(i, i + 7);

    const isCurrentWeek =
      monthIndex + 1 === today.month &&
      days.some(d => d !== null && d === today.day);

    rows.push({
      week: sundayWeekNumber(weekStart),
      days,
      isCurrentWeek,
    });
  }

  return (
    <div style={{
      display: "flex",
      flexDirection: "column",
      width: "100%",
      rowGap: 3,
      alignItems: "center",
    }}>
      {rows.map((row, rowIndex) => (
        <div key={rowIndex} style={{
          display: "flex",
          width: "100%",
          height: 26,
          alignItems: "center",
          justifyContent: "center",
        }}>
          <div style={{
            width: "14%",
            height: 24,
            boxSizing: "border-box",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            color: row.isCurrentWeek
              ? t.curWeekText
              : t.weekChipText,
            background: row.isCurrentWeek
              ? t.curWeekBg
              : t.weekChipBg,
            borderRadius: 6,
            fontSize: 13,
            fontWeight: 600,
          }}>
            {row.week}
          </div>

          {row.days.map((d, i) => {
            const isToday =
              d !== null &&
              year === today.year &&
              monthIndex + 1 === today.month &&
              d === today.day;

            return (
              <div key={i} style={{
                width: "12.2857%",
                height: 25,
                boxSizing: "border-box",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: isToday ? "#FFFFFF" : t.text,
                background: isToday ? RED : "transparent",
                borderRadius: 999,
                fontSize: 13,
                fontWeight: isToday ? 600 : 400,
              }}>
                {d ?? ""}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const rawLat = Number(searchParams.get("lat"));
  const rawLon = Number(searchParams.get("lon"));

  if (
    !Number.isFinite(rawLat) ||
    !Number.isFinite(rawLon) ||
    Math.abs(rawLat) > 90 ||
    Math.abs(rawLon) > 180
  ) {
    return new Response(
      "Missing or invalid coordinates. Add lat and lon query parameters.",
      { status: 400 }
    );
  }

  const lat = Math.round(rawLat * 100) / 100;
  const lon = Math.round(rawLon * 100) / 100;

  let tz = DEFAULT_TZ;

  try {
    tz = tzlookup(lat, lon);
  } catch {
    tz = DEFAULT_TZ;
  }

  const now = new Date();
  const local = getLocalParts(now, tz);

  const today = {
    year: local.year,
    month: local.month,
    day: local.day,
  };

  const solar = SunCalc.getTimes(now, lat, lon);

  const dark =
    now < solar.sunrise ||
    now >= solar.sunset;

  const t: Theme = dark
    ? THEMES.dark
    : THEMES.light;

  const todayWeekday = new Date(
    Date.UTC(today.year, today.month - 1, today.day)
  ).getUTCDay();

  const nowMs = now.getTime();

  const secsToMidnight = Math.max(
    1,
    86400 -
    (local.hour * 3600 + local.minute * 60 + local.second) -
    1
  );

  const secsToSun = [
    solar.sunrise,
    solar.sunset,
  ]
    .map(d => d.getTime())
    .filter(ms => Number.isFinite(ms) && ms > nowMs)
    .map(ms => Math.floor((ms - nowMs) / 1000));

  const cacheSecs = Math.max(
    1,
    Math.min(600, secsToMidnight, ...secsToSun)
  );

  const monthCards = months.map((name, index) => {
    const current = index + 1 === today.month;

    return (
      <div key={name} style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "5px 8px 7px",
        width: "33.3333%",
        height: 250,
        boxSizing: "border-box",
      }}>
        <div style={{
          width: "100%",
          display: "flex",
          justifyContent: "center",
          marginBottom: 8,
        }}>
          <div style={{
            display: "flex",
            color: current
              ? t.currentMonthText
              : t.month,
            background: current
              ? t.currentMonthBg
              : "transparent",
            padding: current ? "0px 16px" : "0px",
            borderRadius: 999,
            fontSize: 19,
            fontWeight: 600,
          }}>
            {name}
          </div>
        </div>

        <div style={{
          display: "flex",
          width: "100%",
          height: 25,
          marginBottom: 5,
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
          fontWeight: 600,
        }}>
          <div style={{
            width: "14%",
            display: "flex",
            justifyContent: "center",
            color: t.wk,
            fontWeight: 600,
          }}>
            Wk
          </div>

          {["S", "M", "T", "W", "T", "F", "S"].map((day, i) => {
            const isTodayWeekday =
              current && i === todayWeekday;

            const isWeekend =
              i === 0 || i === 6;

            return (
              <div key={i} style={{
                width: "12.2857%",
                height: 24,
                boxSizing: "border-box",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: isWeekend
                  ? t.weekend
                  : t.weekday,
                border: isTodayWeekday
                  ? `1px solid ${RED}`
                  : "1px solid transparent",
                borderRadius: 5,
                fontWeight: 600,
              }}>
                {day}
              </div>
            );
          })}
        </div>

        {monthGrid(today.year, index, today, t)}
      </div>
    );
  });

  return new ImageResponse(
    <div style={{
      width: "900px",
      height: "1950px",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      background: t.bg,
      color: t.text,
      padding: "520px 55px 45px",
      fontFamily: FONT,
      boxSizing: "border-box",
    }}>
      <div style={{
        width: "100%",
        display: "flex",
        justifyContent: "center",
        textAlign: "center",
        color: RED,
        fontSize: 37,
        fontWeight: 400,
        marginBottom: 30,
      }}>
        {today.year}
      </div>

      <div style={{
        display: "flex",
        flexWrap: "wrap",
        alignContent: "flex-start",
        justifyContent: "center",
        width: "100%",
      }}>
        {monthCards}
      </div>
    </div>,
    {
      width: 900,
      height: 1950,
      headers: {
        "Cache-Control":
          `public, max-age=0, s-maxage=${cacheSecs}, stale-while-revalidate=0`,
      },
    }
  );
}
