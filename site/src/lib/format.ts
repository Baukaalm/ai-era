const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "1843" → "1843", "1950-10" → "October 1950", "1986-10-09" → "9 October 1986". */
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-");
  if (year === undefined) return date;
  if (month === undefined) return year;
  const monthName = MONTHS[Number(month) - 1] ?? month;
  if (day === undefined) return `${monthName} ${year}`;
  return `${String(Number(day))} ${monthName} ${year}`;
}

export function decadeOf(date: string): number {
  return Math.floor(Number(date.slice(0, 4)) / 10) * 10;
}

/** 1843 → "19th century". */
export function centuryLabel(year: number): string {
  const century = Math.floor(year / 100) + 1;
  const tens = century % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][century % 10] ?? "th");
  return `${String(century)}${suffix} century`;
}

/** "https://www.nature.com/articles/x" → "nature.com". */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export interface Grouped<T> {
  century: string;
  decades: { decade: number; items: T[] }[];
}

/** Groups events that are already in date order into centuries and decades. */
export function groupByDecade<T>(items: readonly T[], dateOf: (item: T) => string): Grouped<T>[] {
  const groups: Grouped<T>[] = [];
  for (const item of items) {
    const decade = decadeOf(dateOf(item));
    const century = centuryLabel(decade);
    let group = groups.at(-1);
    if (group?.century !== century) {
      group = { century, decades: [] };
      groups.push(group);
    }
    let bucket = group.decades.at(-1);
    if (bucket?.decade !== decade) {
      bucket = { decade, items: [] };
      group.decades.push(bucket);
    }
    bucket.items.push(item);
  }
  return groups;
}
