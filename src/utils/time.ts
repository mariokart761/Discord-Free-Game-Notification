const TAIPEI_FORMATTER = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});

export function toDiscordTimestamp(iso: string, style: "F" | "R" = "F"): string {
  const seconds = Math.floor(new Date(iso).getTime() / 1000);
  return `<t:${seconds}:${style}>`;
}

export function formatTaipeiTime(iso: string): string {
  return `${TAIPEI_FORMATTER.format(new Date(iso)).replace(/\//g, "-")} 台灣時間`;
}

export function isOlderThanDays(iso: string | undefined, days: number, now: Date): boolean {
  if (!iso) return false;
  const ageMs = now.getTime() - new Date(iso).getTime();
  return ageMs > days * 24 * 60 * 60 * 1000;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
