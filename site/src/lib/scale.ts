// The scale of the map of technologies. The strip draws 1700 to today as one line, true to time,
// and there the years since 2010, which hold most of the strokes of the map, are a few pixels wide.
// The map breaks the same span into three eras and draws each to its own scale, naming the eras by
// their years, so that the strokes of the last decade stand apart.
import { FIRST_YEAR } from "@ai-era/schema";

import { decimalYear } from "./format.ts";

/** A part of the scale: where it begins and the share of the width it takes. */
export interface Era {
  from: number;
  share: number;
}

/** An era of a finished scale: its years and the room it takes, in percent of the width. */
export interface Span {
  from: number;
  /** The year the next era begins; for the last era, the year after the newest event. */
  to: number;
  left: number;
  width: number;
}

/**
 * The eras of the map: the automatons and the first machines to 1940, the first decades of the
 * field to 2010, and the decade of deep learning and large language models. The shares add up to 1.
 */
export const MAP_ERAS: readonly Era[] = [
  { from: FIRST_YEAR, share: 0.13 },
  { from: 1940, share: 0.34 },
  { from: 2010, share: 0.53 },
];

export interface MapScale {
  /** Where the last era ends: the year after the newest event, as on the strip. */
  to: number;
  eras: Span[];
}

const round = (value: number): number => Math.round(value * 100) / 100;

/** The scale of the map whose last era ends in `to`. */
export function mapScale(to: number): MapScale {
  let left = 0;
  const eras = MAP_ERAS.map((era, index): Span => {
    const last = index === MAP_ERAS.length - 1;
    const width = last ? 100 - left : round(era.share * 100);
    const span = { from: era.from, to: MAP_ERAS[index + 1]?.from ?? to, left, width };
    left = round(left + width);
    return span;
  });
  return { to, eras };
}

/** Where a date falls on the scale, as a percentage with two decimals; beyond either end it stands at it. */
export function positionOnMap(date: string, scale: MapScale): number {
  const year = decimalYear(date);
  const era = scale.eras.find(({ to }) => year < to) ?? scale.eras.at(-1);
  if (era === undefined) return 0;
  const within = Math.min(1, Math.max(0, (year - era.from) / (era.to - era.from)));
  return round(era.left + within * era.width);
}

/** How long an event stays recent on the map: the timeline adds events as they happen, and one of the last two years has had less time to be judged than the rest. */
export const RECENT_YEARS = 2;

/** True for an event of the last `RECENT_YEARS` years; on the map its stroke is dashed. */
export function isRecent(date: string, today = new Date()): boolean {
  return decimalYear(date) > decimalYear(today.toISOString().slice(0, 10)) - RECENT_YEARS;
}
