import Image from "next/image";

const DAYS: { day: string; note?: string }[] = [
  { day: "Mon", note: "You ask" },
  { day: "Tue", note: "The owner says yes" },
  { day: "Wed" },
  { day: "Thu" },
  { day: "Fri" },
  { day: "Sat", note: "You bring it back" },
  { day: "Sun" },
];

/** A still picture beside the forms: one week, with three days held. */
export function HeldWeek() {
  return (
    <div aria-hidden="true" className="relative grid h-full grid-rows-7">
      {DAYS.map(({ day, note }) => (
        <div
          key={day}
          className="flex gap-6 border-t border-outline px-5 pt-3 text-body-sm text-on-surface-variant first:border-t-0"
        >
          <span className="w-8 shrink-0">{day}</span>
          {note && <span className="text-on-surface">{note}</span>}
        </div>
      ))}
      <div className="absolute top-[calc(100%/7*2+6px)] right-5 left-19 flex h-[calc(100%/7*3-12px)] max-w-md items-center justify-center rounded-[6px] bg-surface-container-low">
        {/* Drawn this large, the full accent would shout over the form. */}
        <span className="hold absolute inset-0 opacity-50" data-state="held" />
        <span className="absolute top-3 left-3 rounded-sm bg-surface px-1.5 py-0.5 text-label-sm text-on-surface">
          Held for you
        </span>
        <Image
          src="/gear/camera.webp"
          alt=""
          width={408}
          height={341}
          priority
          sizes="260px"
          className="relative h-auto max-h-[70%] w-[58%] object-contain"
        />
      </div>
    </div>
  );
}
