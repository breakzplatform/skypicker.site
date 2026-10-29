import { NextResponse, type NextRequest } from "next/server"

import { getOriginFromRequest } from "@/lib/oauth/origin"
import { withRouteLog } from "@/lib/route-log"
import { resolveShortCode } from "@/lib/short-link"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function handleGet(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params
  const origin = getOriginFromRequest(request)
  const path = await resolveShortCode(code, origin)
  if (!path) return new NextResponse("short link not found", { status: 404 })
  return NextResponse.redirect(new URL(path, origin), 302)
}

export const GET = withRouteLog("/s/[code]", handleGet)
