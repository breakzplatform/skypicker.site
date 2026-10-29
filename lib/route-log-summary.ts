import { ROUTE_LOG_EVENT, type RouteLogRecord } from "./route-log"

export type RouteSummary = {
  route: string
  count: number
  statuses: Record<string, number>
  thrown: number
  p50Ms: number
  p95Ms: number
}

/**
 * Finds route records in raw log text. Netlify prefixes each line with a
 * timestamp, request id and level, so the JSON is located by its opening
 * brace instead of parsing the whole line.
 */
export function parseRouteRecords(text: string): RouteLogRecord[] {
  const records: RouteLogRecord[] = []
  for (const line of text.split("\n")) {
    const start = line.indexOf('{"event":')
    if (start < 0) continue
    try {
      const value = JSON.parse(line.slice(start, line.lastIndexOf("}") + 1))
      if (value?.event === ROUTE_LOG_EVENT && typeof value.route === "string") {
        records.push(value)
      }
    } catch {}
  }
  return records
}

function percentile(sorted: number[], p: number) {
  if (sorted.length === 0) return 0
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
}

export function summarizeRoutes(records: RouteLogRecord[]): RouteSummary[] {
  const groups = new Map<string, RouteLogRecord[]>()
  for (const record of records) {
    const group = groups.get(record.route) ?? []
    group.push(record)
    groups.set(record.route, group)
  }
  return [...groups]
    .map(([route, group]) => {
      const durations = group.map((r) => r.ms).sort((a, b) => a - b)
      const statuses: Record<string, number> = {}
      for (const r of group) statuses[r.status] = (statuses[r.status] ?? 0) + 1
      return {
        route,
        count: group.length,
        statuses,
        thrown: group.filter((r) => r.thrown).length,
        p50Ms: percentile(durations, 0.5),
        p95Ms: percentile(durations, 0.95),
      }
    })
    .sort((a, b) => b.count - a.count || a.route.localeCompare(b.route))
}
