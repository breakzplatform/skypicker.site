import { readFile } from "node:fs/promises"

import { parseLogs, summarizeRoutes } from "../lib/route-log-summary"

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

  const { records, invocations } = parseLogs(text)
  const summary = summarizeRoutes(records)
  console.log("route\tcount\tstatuses\tthrown\tp50_ms\tp95_ms")
  for (const s of summary) {
    const statuses = Object.entries(s.statuses)
      .map(([status, count]) => `${status}:${count}`)
      .join(",")
    console.log(
      [s.route, s.count, statuses, s.thrown, s.p50Ms, s.p95Ms].join("\t")
    )
  }
  // Requests outside the logged routes (unknown paths, Next.js internals)
  // still invoke the handler, so they only show up in this difference.
  console.log(`\nroute records\t${records.length}`)
  console.log(`invocations (Duration lines)\t${invocations}`)
  console.log(`unattributed\t${invocations - records.length}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
