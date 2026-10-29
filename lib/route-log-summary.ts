import { ROUTE_LOG_EVENT, type RouteLogRecord } from "./route-log"

export type RouteSummary = {
  route: string
  count: number
  statuses: Record<string, number>
  thrown: number
  p50Ms: number
  p95Ms: number
}

export type ParsedLogs = {
  records: RouteLogRecord[]
  /** Netlify's "Duration: … Memory Usage: …" lines, one per invocation. */
  invocations: number
}

/** Unwraps `netlify logs --json` lines; plain text lines pass through. */
function logMessages(line: string): string[] {
  if (!line.startsWith('{"source":')) return [line]
  try {
    const message = JSON.parse(line).message
    return typeof message === "string" ? message.split("\n") : []
  } catch {
    return []
  }
}

/**
 * Finds route records and invocation reports in Netlify function logs, as
 * plain text or `netlify logs --json`. Plain lines carry a timestamp, request
 * id and level prefix, so the JSON is located by its opening brace.
 */
export function parseLogs(text: string): ParsedLogs {
  const records: RouteLogRecord[] = []
  let invocations = 0
  for (const message of text.split("\n").flatMap(logMessages)) {
    if (/(^|\s)Duration: [\d.]+ ms/.test(message)) invocations++
    const start = message.indexOf('{"event":')
    if (start < 0) continue
    try {
      const value = JSON.parse(
        message.slice(start, message.lastIndexOf("}") + 1)
      )
      if (value?.event === ROUTE_LOG_EVENT && typeof value.route === "string") {
        records.push(value)
      }
    } catch {}
  }
  return { records, invocations }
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
