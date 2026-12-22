import { ImageResponse } from "next/og";

export const alt = "UniShare. Rent campus gear by the day in Addis Ababa.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY = 1056 / DAYS.length;

export default async function Image() {
  return new ImageResponse(
    <div
      style={{
        background: "#fafaf9",
        color: "#141413",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        fontFamily: "Inter, sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", fontSize: 40, fontWeight: 600 }}>
        <svg width="60" height="60" viewBox="0 0 256 256" style={{ marginRight: 18 }}>
          <rect width="256" height="256" rx="56" fill="#ff7300" />
          <path d="M73 58h32v82a23 23 0 0 0 46 0V58h32v84a55 55 0 0 1-110 0z" fill="#fff" />
          <circle cx="128" cy="144" r="17" fill="#1f1f1f" />
        </svg>
        UniShare
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          fontSize: 84,
          fontWeight: 700,
          letterSpacing: "-0.04em",
          lineHeight: 1.05,
        }}
      >
        <span>Need it for three days?</span>
        <span>Rent it for three days.</span>
      </div>
      <div style={{ display: "flex", position: "relative", height: 150 }}>
        {DAYS.map((day) => (
          <div
            key={day}
            style={{
              display: "flex",
              width: DAY,
              borderLeft: "2px solid #dcdcd7",
              paddingLeft: 14,
              fontSize: 24,
              color: "#55554f",
            }}
          >
            {day}
          </div>
        ))}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            position: "absolute",
            left: DAY * 2 + 6,
            top: 52,
            width: DAY * 3 - 12,
            height: 84,
            paddingLeft: 26,
            borderRadius: 12,
            background: "#ff7a00",
            fontSize: 28,
          }}
        >
          Campus gear in Addis Ababa
        </div>
      </div>
    </div>,
    { ...size },
  );
}
