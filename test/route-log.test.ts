import { notFound, redirect } from "next/navigation"
import { NextRequest, NextResponse } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { statusFromThrown, withRenderLog, withRouteLog } from "@/lib/route-log"

const agent = vi.hoisted(() => ({
  current: null as null | Record<string, unknown>,
}))
vi.mock("@/lib/atproto", () => ({
  getCurrentAgent: async () => agent.current,
}))

const { POST: likes } = await import("@/app/api/at/likes/route")

const SECRETS = [
  "did:plc:secretuser",
  "secret.bsky.social",
  "oauth-code-123",
  "state-xyz",
  "Bearer tok_abc",
  "session=cookie_abc",
  "upstream exploded for did:plc:secretuser",
]

let lines: string[]
beforeEach(() => {
  lines = []
  vi.spyOn(console, "log").mockImplementation((line: unknown) => {
    lines.push(String(line))
  })
  agent.current = null
})

function records() {
  return lines.map((line) => JSON.parse(line))
}

function secretRequest(method = "POST") {
  return new NextRequest(
    "https://sorteio.blue/api/oauth/callback?code=oauth-code-123&state=state-xyz&handle=secret.bsky.social",
    {
      method,
      headers: {
        authorization: "Bearer tok_abc",
        cookie: "session=cookie_abc",
        "content-type": "application/json",
      },
      ...(method === "POST"
        ? { body: JSON.stringify({ did: "did:plc:secretuser" }) }
        : {}),
    }
  )
}

describe("withRouteLog", () => {
  it("logs route, method, status and duration of a response", async () => {
    const handler = withRouteLog("/api/x", async () =>
      NextResponse.json({ ok: true })
    )
    const res = await handler(secretRequest())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(records()).toEqual([
      {
        event: "route",
        route: "/api/x",
        method: "POST",
        status: 200,
        ms: expect.any(Number),
      },
    ])
  })

  it("logs redirects with their status", async () => {
    const handler = withRouteLog("/s/[code]", async () =>
      NextResponse.redirect("https://sorteio.blue/r/abc", 302)
    )
    const res = await handler(secretRequest("GET"))
    expect(res.status).toBe(302)
    expect(records()[0]).toMatchObject({
      route: "/s/[code]",
      method: "GET",
      status: 302,
    })
  })

  it("logs early errors of a real route", async () => {
    const res = await likes(secretRequest())
    expect(res.status).toBe(401)
    expect(records()).toEqual([
      {
        event: "route",
        route: "/api/at/likes",
        method: "POST",
        status: 401,
        ms: expect.any(Number),
      },
    ])
  })

  it("logs upstream failures mapped by a real route", async () => {
    agent.current = {
      app: {
        bsky: {
          feed: {
            getLikes: async () => {
              throw Object.assign(new Error(SECRETS[6]), { status: 500 })
            },
          },
        },
      },
    }
    const res = await likes(
      new NextRequest("https://sorteio.blue/api/at/likes", {
        method: "POST",
        body: JSON.stringify({
          uri: "at://did:plc:secretuser/app.bsky.feed.post/3kxyz",
        }),
      })
    )
    expect(res.status).toBe(502)
    expect(records()[0]).toMatchObject({ route: "/api/at/likes", status: 502 })
    expect(lines.join("\n")).not.toContain("secretuser")
  })

  it("rethrows the same error and logs a 500", async () => {
    const error = new Error(SECRETS[6])
    const handler = withRouteLog("/api/x", async () => {
      throw error
    })
    await expect(handler(secretRequest())).rejects.toBe(error)
    expect(records()).toEqual([
      {
        event: "route",
        route: "/api/x",
        method: "POST",
        status: 500,
        ms: expect.any(Number),
        thrown: true,
      },
    ])
  })

  it("passes route params through without logging them", async () => {
    const handler = withRouteLog(
      "/s/[code]",
      async (
        _request: Request,
        { params }: { params: Promise<{ code: string }> }
      ) => new Response(await params.then((p) => p.code), { status: 404 })
    )
    const res = await handler(secretRequest("GET"), {
      params: Promise.resolve({ code: "oauth-code-123" }),
    })
    expect(await res.text()).toBe("oauth-code-123")
    expect(lines.join("\n")).not.toContain("oauth-code-123")
  })

  it("never logs URL, query, headers, body, identities or error text", async () => {
    const ok = withRouteLog("/api/oauth/callback", async () =>
      NextResponse.redirect("https://sorteio.blue/?oauth_error=state-xyz")
    )
    const fails = withRouteLog("/api/oauth/callback", async () => {
      throw new Error(SECRETS.join(" "))
    })
    await ok(secretRequest())
    await fails(secretRequest()).catch(() => {})
    const text = lines.join("\n")
    for (const secret of SECRETS) expect(text).not.toContain(secret)
    expect(text).not.toContain("sorteio.blue")
    for (const record of records()) {
      expect(Object.keys(record).sort()).toEqual(
        expect.arrayContaining(["event", "method", "ms", "route", "status"])
      )
      expect(
        Object.keys(record).every((k) =>
          ["event", "method", "ms", "route", "status", "thrown"].includes(k)
        )
      ).toBe(true)
    }
  })
})

describe("withRenderLog", () => {
  it("logs a rendered page as 200", async () => {
    const page = withRenderLog(
      "/[domain]",
      async (props: { n: number }) => props.n
    )
    expect(await page({ n: 7 })).toBe(7)
    expect(records()[0]).toMatchObject({
      route: "/[domain]",
      method: "GET",
      status: 200,
    })
  })

  it("logs notFound() as 404 and rethrows it", async () => {
    const page = withRenderLog("/r/[snapshot]", async () => notFound())
    await expect(page({})).rejects.toThrow()
    expect(records()[0]).toMatchObject({
      route: "/r/[snapshot]",
      status: 404,
      thrown: true,
    })
  })
})

describe("statusFromThrown", () => {
  it("reads Next.js control-flow digests", () => {
    const thrown = (fn: () => void) => {
      try {
        fn()
      } catch (err) {
        return err
      }
    }
    expect(statusFromThrown(thrown(() => notFound()))).toBe(404)
    expect(statusFromThrown(thrown(() => redirect("/x")))).toBe(307)
    expect(statusFromThrown(new Error("x"))).toBe(500)
    expect(statusFromThrown("x")).toBe(500)
  })
})
