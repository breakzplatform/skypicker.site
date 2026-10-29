import { describe, expect, it } from "vitest"

import { parseLogs, summarizeRoutes } from "@/lib/route-log-summary"

describe("route log summary", () => {
  it("counts records and invocations in plain log lines", () => {
    const text = [
      'Oct 28, 11:00:01 PM: 1a2b INFO   {"event":"route","route":"/api/at/likes","method":"POST","status":200,"ms":120}',
      'Oct 28, 11:00:02 PM: 1a2c INFO   {"event":"route","route":"/api/at/likes","method":"POST","status":429,"ms":80}',
      'Oct 28, 11:00:03 PM: 1a2d INFO   {"event":"route","route":"/[domain]","method":"GET","status":200,"ms":300}',
      'Oct 28, 11:00:04 PM: 1a2e ERROR  {"event":"route","route":"/api/snapshot","method":"POST","status":500,"ms":5,"thrown":true}',
      "Oct 28, 11:00:05 PM: 1a2f INFO   unrelated line",
      '{"event":"other","route":"/x"}',
      "Oct 28, 11:00:06 PM: 1a30 Duration: 120.5 ms Memory Usage: 180 MB",
    ].join("\n")
    const { records, invocations } = parseLogs(text)
    expect(invocations).toBe(1)
    expect(summarizeRoutes(records)).toEqual([
      {
        route: "/api/at/likes",
        count: 2,
        statuses: { 200: 1, 429: 1 },
        thrown: 0,
        p50Ms: 80,
        p95Ms: 120,
      },
      {
        route: "/[domain]",
        count: 1,
        statuses: { 200: 1 },
        thrown: 0,
        p50Ms: 300,
        p95Ms: 300,
      },
      {
        route: "/api/snapshot",
        count: 1,
        statuses: { 500: 1 },
        thrown: 1,
        p50Ms: 5,
        p95Ms: 5,
      },
    ])
  })

  it("reads `netlify logs --json` output", () => {
    const line = (message: string) =>
      JSON.stringify({
        source: "function",
        name: "___netlify-server-handler",
        timestamp: "2026-10-29T01:46:38.895Z",
        level: "info",
        message,
      })
    const text = [
      line("Duration: 362 ms\tMemory Usage: 190 MB"),
      line(
        '{"event":"route","route":"/[domain]","method":"GET","status":200,"ms":17}\n'
      ),
      line("Duration: 14 ms\tMemory Usage: 190 MB"),
      line(""),
    ].join("\n")
    const { records, invocations } = parseLogs(text)
    expect(invocations).toBe(2)
    expect(records).toEqual([
      {
        event: "route",
        route: "/[domain]",
        method: "GET",
        status: 200,
        ms: 17,
      },
    ])
  })
})
