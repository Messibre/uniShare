import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "UniShare. Rent campus gear by the day in Addis Ababa.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY = 1056 / DAYS.length;

// Read synchronously: waiting for a file would make Next draw the image on
// every request instead of once, at build.
const file = (path: string) => readFileSync(join(process.cwd(), path));

export default function Image() {
  const regular = file("assets/fonts/inter-latin-400-normal.woff");
  const semibold = file("assets/fonts/inter-latin-600-normal.woff");
  const logo = file("public/logo.png");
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
        fontFamily: "Inter",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", fontSize: 40, fontWeight: 600 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`data:image/png;base64,${logo.toString("base64")}`}
          alt=""
          width={68}
          height={68}
          style={{ marginRight: 16 }}
        />
        UniShare
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          fontSize: 84,
          fontWeight: 600,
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
    {
      ...size,
      fonts: [
        { name: "Inter", data: regular, weight: 400 },
        { name: "Inter", data: semibold, weight: 600 },
      ],
    },
  );
}
