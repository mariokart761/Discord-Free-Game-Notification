export function logInfo(event: string, data: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ event, ...data, timestamp: new Date().toISOString() }));
}

export function logError(event: string, error: unknown, data: Record<string, unknown> = {}): void {
  console.error(
    JSON.stringify({
      event,
      error: error instanceof Error ? error.message : String(error),
      ...data,
      timestamp: new Date().toISOString()
    })
  );
}
