/**
 * One structured log line per handled request, so Netlify function logs can
 * be counted by route. Netlify runs every route on a single server handler,
 * and its usage API only reports the total.
 *
 * A record holds only the fixed route template, method, status and duration.
 * Never add the URL, query, path params, body, headers, identities or error
 * messages: those carry handles, DIDs, OAuth codes and tokens.
 */

export const ROUTE_LOG_EVENT = "route"

export type RouteLogRecord = {
  event: typeof ROUTE_LOG_EVENT
  route: string
  method: string
  status: number
  ms: number
  thrown?: true
}

function emit(record: RouteLogRecord) {
  console.log(JSON.stringify(record))
}

function elapsed(start: number) {
  return Math.round(performance.now() - start)
}

/**
 * Status Next.js answers with when a render throws: notFound() and
 * redirect() are control-flow errors tagged by their digest. Anything else
 * becomes a 500.
 */
export function statusFromThrown(err: unknown): number {
  const digest =
    err && typeof err === "object" && "digest" in err
      ? String((err as { digest: unknown }).digest)
      : ""
  const parts = digest.split(";")
  const status =
    parts[0] === "NEXT_HTTP_ERROR_FALLBACK"
      ? Number(parts[1])
      : parts[0] === "NEXT_REDIRECT"
        ? Number(parts[3])
        : NaN
  return Number.isInteger(status) ? status : 500
}

async function logged<R>(
  route: string,
  method: string,
  run: () => Promise<R>,
  statusOf: (result: R) => number
): Promise<R> {
  const start = performance.now()
  try {
    const result = await run()
    emit({
      event: ROUTE_LOG_EVENT,
      route,
      method,
      status: statusOf(result),
      ms: elapsed(start),
    })
    return result
  } catch (err) {
    emit({
      event: ROUTE_LOG_EVENT,
      route,
      method,
      status: statusFromThrown(err),
      ms: elapsed(start),
      thrown: true,
    })
    throw err
  }
}

/** Wraps a route handler; the response and any thrown error pass through. */
export function withRouteLog<
  Args extends [Request, ...unknown[]],
  R extends Response,
>(
  route: string,
  handler: (...args: Args) => R | Promise<R>
): (...args: Args) => Promise<R> {
  return (...args) =>
    logged(
      route,
      args[0].method,
      async () => handler(...args),
      (r) => r.status
    )
}

/**
 * Wraps a page or metadata-image component. The duration covers the
 * component itself, not the streamed children, and the status is the one the
 * render implies: 200 unless notFound, redirect or an error was thrown.
 */
export function withRenderLog<Props, R>(
  route: string,
  component: (props: Props) => Promise<R>
): (props: Props) => Promise<R> {
  return (props) =>
    logged(
      route,
      "GET",
      () => component(props),
      () => 200
    )
}
