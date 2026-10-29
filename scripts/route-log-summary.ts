import { readFile } from "node:fs/promises"

import { parseRouteRecords, summarizeRoutes } from "../lib/route-log-summary"

async function readStdin() {
  let text = ""
  for await (const chunk of process.stdin) text += chunk
  return text
}

/** Counts route records in Netlify function logs read from files or stdin. */
async function main() {
  const files = process.argv.slice(2)
  const text = files.length
    ? (await Promise.all(files.map((f) => readFile(f, "utf8")))).join("\n")
    : await readStdin()

  const summary = summarizeRoutes(parseRouteRecords(text))
  const total = summary.reduce((sum, s) => sum + s.count, 0)
  console.log("route\tcount\tstatuses\tthrown\tp50_ms\tp95_ms")
  for (const s of summary) {
    const statuses = Object.entries(s.statuses)
      .map(([status, count]) => `${status}:${count}`)
      .join(",")
    console.log(
      [s.route, s.count, statuses, s.thrown, s.p50Ms, s.p95Ms].join("\t")
    )
  }
  console.log(`total\t${total}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
