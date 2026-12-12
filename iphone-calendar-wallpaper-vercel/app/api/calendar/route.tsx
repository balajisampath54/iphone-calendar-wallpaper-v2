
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

const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const TAMIL_MONTHS = [
  "சித்திரை",
  "வைகாசி",
  "ஆனி",
  "ஆடி",
  "ஆவணி",
  "புரட்டாசி",
  "ஐப்பசி",
  "கார்த்திகை",
  "மார்கழி",
  "தை",
  "மாசி",
  "பங்குனி",
];

const FONT = '"SF Pro Display", "SF Pro", Arial, sans-serif';
const RED = "#FF454B";

const THEMES = {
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

// Convert a local date/time into a UTC Date.
function localDateToUTC(
  year: number,
  month: number,
  day: number,
  hour: number,
  tz: string
): Date {
  const target = Date.UTC(year, month - 1, day, hour);
  let result = target;

  for (let i = 0; i < 3; i++) {
    const parts = getLocalParts(new Date(result), tz);

    const represented = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second
    );

    const desired = Date.UTC(year, month - 1, day, hour);

    result += desired - represented;
  }

  return new Date(result);
}

function getDateKey(date: Date, tz: string): string {
  const p = getLocalParts(date, tz);

  return [
    p.year,
    String(p.month).padStart(2, "0"),
    String(p.day).padStart(2, "0"),
  ].join("-");
}

function addLocalDays(
  dateKey: string,
  amount: number
): string {
  const [y, m, d] = dateKey.split("-").map(Number);

  const date = new Date(
    Date.UTC(y, m - 1, d + amount)
  );

  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

// Sun's apparent tropical longitude.
function getTropicalSunLongitude(date: Date): number {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525;

  const L0 =
    280.46646 +
    T * (36000.76983 + T * 0.0003032);

  const M =
    357.52911 +
    T * (35999.05029 - 0.0001537 * T);

  const rad = Math.PI / 180;

  const C =
    Math.sin(M * rad) *
      (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * M * rad) *
      (0.019993 - 0.000101 * T) +
    Math.sin(3 * M * rad) * 0.000289;

  const omega = 125.04 - 1934.136 * T;

  let longitude =
    L0 + C - 0.00569 -
    0.00478 * Math.sin(omega * rad);

  longitude = ((longitude % 360) + 360) % 360;

  return longitude;
}

// Approximate Lahiri ayanamsa.
function getLahiriAyanamsa(date: Date): number {
  const year =
    date.getUTCFullYear() +
    date.getUTCMonth() / 12;

  return 23.85675 + (year - 2000) * 0.013968;
}

// Sidereal longitude of the Sun.
function getSiderealSunLongitude(date: Date): number {
  const tropical = getTropicalSunLongitude(date);
  const ayanamsa = getLahiriAyanamsa(date);

  return (
    (tropical - ayanamsa + 360) % 360
  );
}

// Sun's sidereal zodiac sign: 0 = Mesha, 1 = Rishabha, etc.
function getSunSign(date: Date): number {
  return Math.floor(
    getSiderealSunLongitude(date) / 30
  );
}

// Find the exact approximate moment the Sun enters
// its current sidereal zodiac sign.
function findPreviousSankranti(
  target: Date,
  currentSign: number
): Date {
  const SIX_HOURS = 6 * 60 * 60 * 1000;

  let high = target.getTime();
  let low = high - SIX_HOURS;

  // Search backwards until we find the previous sign.
  let found = false;

  for (let i = 0; i < 200; i++) {
    if (getSunSign(new Date(low)) !== currentSign) {
      found = true;
      break;
    }

    high = low;
    low -= SIX_HOURS;
  }

  if (!found) {
    throw new Error("Unable to find previous Sankranti");
  }

  // Binary search for the ingress time.
  for (let i = 0; i < 45; i++) {
    const mid = (low + high) / 2;

    if (getSunSign(new Date(mid)) === currentSign) {
      high = mid;
    } else {
      low = mid;
    }
  }

  return new Date(high);
}

// Calculate the Tamil solar date for a selected Gregorian date.
function getTamilDate(
  selected: { year: number; month: number; day: number },
  lat: number,
  lon: number,
  tz: string
) {
  // Use local noon to identify the solar sign of the selected day.
  const target = localDateToUTC(
    selected.year,
    selected.month,
    selected.day,
    12,
    tz
  );

  const sign = getSunSign(target);

  // Find the latest solar ingress.
  const sankranti = findPreviousSankranti(
    target,
    sign
  );

  // Find the local calendar date of the ingress.
  const ingressDateKey = getDateKey(
    sankranti,
    tz
  );

  const ingressParts = getLocalParts(
    sankranti,
    tz
  );

  // Get sunset for the ingress's local calendar date.
  const localNoon = localDateToUTC(
    ingressParts.year,
    ingressParts.month,
    ingressParts.day,
    12,
    tz
  );

  const solarTimes = SunCalc.getTimes(
    localNoon,
    lat,
    lon
  );

  // Traditional Tamil rule:
  // Ingress before sunset -> same day.
  // Ingress after sunset -> following day.
  const monthStartKey =
    sankranti.getTime() < solarTimes.sunset.getTime()
      ? ingressDateKey
      : addLocalDays(ingressDateKey, 1);

  const selectedKey = [
    selected.year,
    String(selected.month).padStart(2, "0"),
    String(selected.day).padStart(2, "0"),
  ].join("-");

  const [startYear, startMonth, startDay] =
    monthStartKey.split("-").map(Number);

  const [endYear, endMonth, endDay] =
    selectedKey.split("-").map(Number);

  const startUTC = Date.UTC(
    startYear,
    startMonth - 1,
    startDay
  );

  const endUTC = Date.UTC(
    endYear,
    endMonth - 1,
    endDay
  );

  const dayNumber =
    Math.round((endUTC - startUTC) / 86400000) + 1;

  return {
    day: dayNumber,
    month: TAMIL_MONTHS[sign],
  };
}

function sundayWeekNumber(date: Date) {
  const year = date.getUTCFullYear();

  const jan1 = new Date(
    Date.UTC(year, 0, 1)
  );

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

// Read optional whole-number query parameters.
function readInt(params: URLSearchParams, name: string) {
  const raw = (params.get(name) ?? "").trim();

  if (raw === "") {
    return {
      value: null as number | null,
      bad: false,
    };
  }

  if (!/^-?\d+$/.test(raw)) {
    return {
      value: null as number | null,
      bad: true,
    };
  }

  return {
    value: Number(raw),
    bad: false,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  // Location
  const latParam = (searchParams.get("lat") ?? "").trim();
  const lonParam = (searchParams.get("lon") ?? "").trim();

  const hasCoords =
    latParam !== "" && lonParam !== "";

  const rawLat = hasCoords
    ? Number(latParam)
    : DEFAULT_LAT;

  const rawLon = hasCoords
    ? Number(lonParam)
    : DEFAULT_LON;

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

  // Custom date parameters.
  const qDay = readInt(searchParams, "day");
  const qMonth = readInt(searchParams, "month");
  const qYear = readInt(searchParams, "year");

  if (qDay.bad || qMonth.bad || qYear.bad) {
    return new Response(
      "Invalid date. day, month and year must be whole numbers.",
      { status: 400 }
    );
  }

  const month = qMonth.value ?? local.month;
  const year = qYear.value ?? local.year;

  if (month < 1 || month > 12) {
    return new Response(
      "Invalid month. Use 1 to 12.",
      { status: 400 }
    );
  }

  if (year < 1900 || year > 2200) {
    return new Response(
      "Invalid year. Use 1900 to 2200.",
      { status: 400 }
    );
  }

  const daysInMonth = new Date(
    Date.UTC(year, month, 0)
  ).getUTCDate();

  let day: number;

  if (qDay.value === null) {
    day = Math.min(local.day, daysInMonth);
  } else {
    if (
      qDay.value < 1 ||
      qDay.value > daysInMonth
    ) {
      return new Response(
        `Invalid day. That month has ${daysInMonth} days.`,
        { status: 400 }
      );
    }

    day = qDay.value;
  }

  const today = {
    year,
    month,
    day,
  };

  // Tamil date for the selected calendar date.
  const tamilDate = getTamilDate(
    today,
    lat,
    lon,
    tz
  );

  // Year progress.
  const dayOfYear =
    Math.round(
      (
        Date.UTC(today.year, today.month - 1, today.day) -
        Date.UTC(today.year, 0, 1)
      ) / 86400000
    ) + 1;

  const daysInYear = Math.round(
    (
      Date.UTC(today.year + 1, 0, 1) -
      Date.UTC(today.year, 0, 1)
    ) / 86400000
  );

  const daysLeft = daysInYear - dayOfYear;

  const percentDone = Math.floor(
    (dayOfYear / daysInYear) * 100
  );

  // Sunrise and sunset.
  const solar = SunCalc.getTimes(
    now,
    lat,
    lon
  );

  const forced = (
    searchParams.get("theme") || ""
  ).toLowerCase();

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
    (
      local.hour * 3600 +
      local.minute * 60 +
      local.second
    ) - 1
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

  // Calendar months.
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
            padding: current
              ? "0px 18px"
              : "0px",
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

          {["S", "M", "T", "W", "T", "F", "S"].map((dayName, i) => {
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
                ...(isTodayWeekday
                  ? { border: `2px solid ${RED}` }
                  : {}),
              }}>
                {dayName}
              </div>
            );
          })}
        </div>

        {monthGrid(today.year, index, today, t)}
      </div>
    );
  });

  // Image generation.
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

      {/* FOOTER */}
      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        marginTop: 14,
        fontSize: 26,
        fontWeight: 700,
      }}>
        {/* Days remaining */}
        <div style={{
          display: "flex",
          color: t.currentMonthBg,
        }}>
          {`${daysLeft}d left`}
        </div>

        {/* Separator */}
        <div style={{
          display: "flex",
          color: t.wk,
          margin: "0 14px",
        }}>
          ·
        </div>

        {/* Year progress */}
        <div style={{
          display: "flex",
          color: t.weekday,
        }}>
          {`${percentDone}%`}
        </div>

        {/* Separator */}
        <div style={{
          display: "flex",
          color: t.wk,
          margin: "0 14px",
        }}>
          ·
        </div>

        {/* Tamil date */}
        <div style={{
          display: "flex",
          color: t.text,
          fontSize: 23,
          fontWeight: 700,
        }}>
          {`${tamilDate.day}-${tamilDate.month}`}
        </div>
      </div>
    </div>,
    {
      width: 900,
      height: 1950,
    }
  );

  // Cache headers.
  return new Response(image.body, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control":
        `public, max-age=0, s-maxage=${cacheSecs}, stale-while-revalidate=0`,
    },
  });
}
