"use client";

type CountdownRingProps = {
  remaining: number;
  duration: number;
  label: string;
  compact?: boolean;
};

const RADIUS = 27;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function CountdownRing({ remaining, duration, label, compact = false }: CountdownRingProps) {
  const safeDuration = Math.max(1, duration);
  const progress = Math.max(0, Math.min(1, remaining / safeDuration));
  const offset = CIRCUMFERENCE * (1 - progress);
  const actionClass = label.toLowerCase().startsWith("ban") ? "ban" : "pick";
  const displayRemaining = Math.max(0, Math.ceil(remaining));

  return <div className={`countdown-ring ${actionClass}${compact ? " compact" : ""}${remaining <= 0 ? " expired" : ""}`} role="timer" aria-label={`${label} timer: ${displayRemaining} seconds remaining`}>
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle className="countdown-ring-track" cx="32" cy="32" r={RADIUS} />
      <circle className="countdown-ring-progress" cx="32" cy="32" r={RADIUS} strokeDasharray={CIRCUMFERENCE} strokeDashoffset={offset} />
    </svg>
    <strong>{displayRemaining}</strong>
    {!compact && <small>{remaining <= 0 ? "TIME" : label}</small>}
  </div>;
}
