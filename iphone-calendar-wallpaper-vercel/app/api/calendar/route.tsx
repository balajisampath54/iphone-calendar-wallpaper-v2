import { ImageResponse } from "@vercel/og";
import SunCalc from "suncalc";
// @ts-ignore
import tzlookup from "tz-lookup";

export const runtime = "edge";
export const dynamic = "force-dynamic";
export const preferredRegion = ["bom1"];

const DEFAULT_TZ = "Asia/Kolkata";
// Used when the request has no lat/lon (Cyber Hub, Gurugram)
const DEFAULT_LAT = 28.49;
const DEFAULT_LON = 77.09;

const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const FONT = '"SF Pro Display", "SF Pro", Arial, sans-serif';
const RED = "#FF454B";

const THEMES = {
  // DAYTIME: forest green
  light: {
    bg: "#2B3E2B",
    text: "#F4F1E8",
    month: "#F4F1E8",
    currentMonthBg: "#FFD479",
    currentMonthText: "#1F2E1F",
    wk: "#F2E3B0",
    weekday: "#9FE0B8",
    weekend: "#FF5A5F",
    weekChipBg: "#456445",
    weekChipText: "#F4F1E8",
    curWeekBg: "#E8C26A",
    curWeekText: "#2B3E2B",
  },
  // NIGHT: original black
  dark: {
    bg: "#08090C",
    text: "#FFFFFF",
    month: "#FFFFFF",
    currentMonthBg: "#FFD479",
    currentMonthText: "#08090C",
    wk: "#F2E3B0",
    weekday: "#B8E6D4",
    weekend: "#FF5A5F",
    weekChipBg: "#31534E",
    weekChipText: "#D7EEE9",
    curWeekBg: "#755B36",
    curWeekText: "#FFF4DC",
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
          height: 28,
          alignItems: "center",
          justifyContent: "center",
        }}>
          <div style={{
            width: "14%",
            height: 26,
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
            fontSize: 15,
            fontWeight: 700,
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
                height: 28,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: t.text,
                fontSize: 16,
                fontWeight: 400,
              }}>
                {isToday ? (
                  <div style={{
                    width: 28,
                    height: 28,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: RED,
                    borderRadius: 999,
                    color: "#FFFFFF",
                    fontWeight: 700,
                  }}>
                    {d}
                  </div>
                ) : (
                  d ?? ""
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// Reads an optional whole-number query parameter.
// Missing or empty -> value null (use the default). Not a whole number -> bad.
function readInt(params: URLSearchParams, name: string) {
  const raw = (params.get(name) ?? "").trim();
  if (raw === "") return { value: null as number | null, bad: false };
  if (!/^-?\d+$/.test(raw)) return { value: null as number | null, bad: true };
  return { value: Number(raw), bad: false };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  // lat/lon are optional: without them (or if either is missing or empty,
  // e.g. "?lat=&lon=" when the phone could not get a location) we use the
  // default location. They only decide the time zone (today's date) and the
  // sun-based fallback.
  const latParam = (searchParams.get("lat") ?? "").trim();
  const lonParam = (searchParams.get("lon") ?? "").trim();
  const hasCoords = latParam !== "" && lonParam !== "";

  const rawLat = hasCoords ? Number(latParam) : DEFAULT_LAT;
  const rawLon = hasCoords ? Number(lonParam) : DEFAULT_LON;

  if (
    !Number.isFinite(rawLat) ||
    !Number.isFinite(rawLon) ||
    Math.abs(rawLat) > 90 ||
    Math.abs(rawLon) > 180
  ) {
    return new Response(
      "Invalid coordinates. lat must be -90..90 and lon -180..180.",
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

  // Optional custom date: ?day=1&month=9&year=2030
  // Any of the three can be left out; a missing one uses today's value.
  // e.g. ?month=9 shows 13 September of the current year (if today is the 13th).
  const qDay = readInt(searchParams, "day");
  const qMonth = readInt(searchParams, "month");
  const qYear = readInt(searchParams, "year");

  if (qDay.bad || qMonth.bad || qYear.bad) {
    return new Response(
      "Invalid date. day, month and year must be whole numbers, e.g. ?day=1&month=9&year=2030",
      { status: 400 }
    );
  }

  const month = qMonth.value ?? local.month;
  const year = qYear.value ?? local.year;

  if (month < 1 || month > 12) {
    return new Response("Invalid month. Use 1 to 12.", { status: 400 });
  }

  if (year < 1900 || year > 2200) {
    return new Response("Invalid year. Use 1900 to 2200.", { status: 400 });
  }

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  let day: number;

  if (qDay.value === null) {
    // No day given: use today's day, but never past the end of the month
    // (e.g. today is the 31st and month=9 -> 30 September).
    day = Math.min(local.day, daysInMonth);
  } else {
    if (qDay.value < 1 || qDay.value > daysInMonth) {
      return new Response(
        `Invalid day. That month has ${daysInMonth} days.`,
        { status: 400 }
      );
    }
    day = qDay.value;
  }

  const today = { year, month, day };

  // Year progress for the selected date:
  // days left = days from the selected date to the end of that year
  // percent   = share of the year completed (rounded down)
  const dayOfYear =
    Math.round(
      (Date.UTC(today.year, today.month - 1, today.day) -
        Date.UTC(today.year, 0, 1)) / 86400000
    ) + 1;
  const daysInYear = Math.round(
    (Date.UTC(today.year + 1, 0, 1) - Date.UTC(today.year, 0, 1)) / 86400000
  );
  const daysLeft = daysInYear - dayOfYear;
  const percentDone = Math.floor((dayOfYear / daysInYear) * 100);

  const solar = SunCalc.getTimes(now, lat, lon);

  // theme=day   -> green (daytime)
  // theme=night -> black (night)
  // anything else / missing -> decide from sunrise and sunset
  const forced = (searchParams.get("theme") || "").toLowerCase();

  const dark =
    forced === "night"
      ? true
      : forced === "day"
        ? false
        : now < solar.sunrise || now >= solar.sunset;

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
        height: 266,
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
            padding: current ? "0px 18px" : "0px",
            borderRadius: 999,
            fontSize: 22,
            fontWeight: 600,
          }}>
            {name}
          </div>
        </div>

        <div style={{
          display: "flex",
          width: "100%",
          height: 28,
          marginBottom: 5,
          alignItems: "center",
          justifyContent: "center",
          fontSize: 14,
          fontWeight: 700,
        }}>
          <div style={{
            width: "14%",
            display: "flex",
            justifyContent: "center",
            color: t.wk,
            fontWeight: 700,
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
                height: 26,
                boxSizing: "border-box",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: isWeekend
                  ? t.weekend
                  : t.weekday,
                borderRadius: 6,
                fontWeight: 700,
                // Only the current weekday gets a border: borders on all cells make rendering ~60x slower
                ...(isTodayWeekday
                  ? { border: `2px solid ${RED}` }
                  : {}),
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

  const image = new ImageResponse(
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
        fontSize: 44,
        fontWeight: 400,
        marginBottom: 26,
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

      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        marginTop: 14,
        fontSize: 26,
        fontWeight: 700,
      }}>
        <div style={{ display: "flex", color: t.currentMonthBg }}>
          {`${daysLeft}d left`}
        </div>
        <div style={{ display: "flex", color: t.wk, margin: "0 14px" }}>
          ·
        </div>
        <div style={{ display: "flex", color: t.weekday }}>
          {`${percentDone}%`}
        </div>
      </div>
    </div>,
    { width: 900, height: 1950 }
  );

  // Send our own headers only (ImageResponse adds a 1-year immutable cache header by default)
  return new Response(image.body, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control":
        `public, max-age=0, s-maxage=${cacheSecs}, stale-while-revalidate=0`,
    },
  });
}