'use client';

import { Timer } from 'lucide-react';
import { useEffect, useState } from 'react';

export type CountdownUnits = { days: string; hours: string; minutes: string; seconds: string };

/** Time left until the real end of the offer, updated every second. Gone once the offer is over. */
export function Countdown({ ends, title, units }: { ends: string; title: string; units: CountdownUnits }) {
  const end = Date.parse(ends);
  // Unknown until the page runs in the browser: the server and the first render show dashes.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  if (now !== null && now >= end) return null;

  const left = now === null ? null : end - now;
  const parts = [
    { label: units.days, value: left === null ? null : Math.floor(left / 86_400_000) },
    { label: units.hours, value: left === null ? null : Math.floor(left / 3_600_000) % 24 },
    { label: units.minutes, value: left === null ? null : Math.floor(left / 60_000) % 60 },
    { label: units.seconds, value: left === null ? null : Math.floor(left / 1000) % 60 },
  ];
  return (
    <div role="timer" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-50 px-4 py-3 ring-1 ring-rose-100">
      <p className="flex items-center gap-2 font-bold text-rose-700">
        <Timer className="size-5 shrink-0" />
        {title}
      </p>
      <div className="flex gap-1.5">
        {parts.map((part) => (
          <span key={part.label} className="flex min-w-13 flex-col items-center rounded-xl bg-white px-1.5 py-1.5 shadow-sm ring-1 ring-rose-100">
            <span className="text-xl leading-none font-bold text-rose-600 tabular-nums">
              {part.value === null ? '--' : String(part.value).padStart(2, '0')}
            </span>
            <span className="mt-1 text-[11px] leading-none text-zinc-500">{part.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
