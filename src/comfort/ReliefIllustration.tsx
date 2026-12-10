import type { ReactNode } from "react";
import type { ReliefIllustrationId } from "../content/comfort.ts";
import { PLACEHOLDERS_ALLOWED } from "../content/signOff.ts";

// Small drawn illustrations for the pain-relief cards (#27), replacing the
// emoji stand-ins. Vector-only and inline, so they ship inside the precached
// app bundle (a few hundred bytes each) and work offline on low-end phones.
// Deliberately ordinary subjects — a hot water bottle, resting, breath,
// walking, a bowl of soup — so nothing on screen hints at periods.
//
// Decorative only: the card title carries the meaning, so every illustration
// is aria-hidden. The artwork goes to the clinician with the card wording for
// review (ADR-0002); until then the cards stay placeholders, so the artwork
// below sits behind the same build-time guard as the wording (signOff.ts)
// and production builds drop it entirely, not just hide it.

const ROSE_TINT = "#f9e3ec";
const AMBER = "#d97706";

// Stroke/fill defaults live on the <g> in ReliefIllustration; the berry
// comes from the theme via text-berry-700 + currentColor below.
const artwork: Partial<Record<ReliefIllustrationId, ReactNode>> = PLACEHOLDERS_ALLOWED
  ? {
  // A hot water bottle with warmth rising from it.
  heat: (
    <>
      <path d="M22 15c-3-4 3-6 0-10M42 15c-3-4 3-6 0-10" stroke={AMBER} strokeWidth="3.5" />
      <rect x="26" y="17" width="12" height="7" rx="2" fill="currentColor" />
      <rect x="17" y="24" width="30" height="33" rx="11" fill={ROSE_TINT} strokeWidth="3" />
      <path d="M24 38q8 4 16 0M24 48q8 4 16 0" strokeWidth="2.5" />
    </>
  ),
  // Resting in bed: head on a pillow, tucked under a blanket.
  positions: (
    <>
      <path d="M10 16v36h48" strokeWidth="3.5" />
      <rect x="13" y="40" width="17" height="10" rx="5" fill={ROSE_TINT} strokeWidth="3" />
      <circle cx="22" cy="34" r="6.5" fill="currentColor" />
      <path d="M30 50C38 38 50 36 58 42v8Z" fill="currentColor" />
    </>
  ),
  // Slow breath: gentle waves of air.
  breathing: (
    <>
      <path d="M6 18q9-7 18 0t18 0" strokeWidth="3.5" />
      <path d="M12 32q9-7 18 0t18 0" strokeWidth="3.5" />
      <path d="M6 46q9-7 18 0t14 0" strokeWidth="3.5" />
    </>
  ),
  // A gentle walk, arms swinging softly.
  movement: (
    <>
      <circle cx="37" cy="11" r="5.5" fill="currentColor" />
      <path d="M35 18 30 32M33 21l9 8M33 21l-7 10M30 32l9 9-3 12M30 32l-9 8-5 11" strokeWidth="4.5" />
      <path d="M10 57h8M26 57h8M42 57h8" stroke={AMBER} strokeWidth="3" />
    </>
  ),
  // A bowl of warm soup, steam rising.
  food: (
    <>
      <path d="M24 21c-4-5 4-7 0-12M40 21c-4-5 4-7 0-12" stroke={AMBER} strokeWidth="3" />
      <path d="M44 30 55 15" strokeWidth="4" />
      <path d="M11 29h42c0 12-9 21-21 21S11 41 11 29Z" fill={ROSE_TINT} strokeWidth="3" />
      <path d="M21 37q11 5 22 0" strokeWidth="2.5" />
      <path d="M21 56h22" strokeWidth="3" />
    </>
  ),
    }
  : {};

/** The drawn illustration for a relief technique. Decorative; see file note. */
export function ReliefIllustration(props: { id: ReliefIllustrationId }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 64 64" className="size-11 shrink-0 text-berry-700">
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        {artwork[props.id]}
      </g>
    </svg>
  );
}
