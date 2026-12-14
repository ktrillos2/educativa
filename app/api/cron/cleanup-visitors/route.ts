import { NextRequest, NextResponse } from "next/server"
import { cleanupExpiredVisitors } from "@/lib/visitor-cleanup"

export const dynamic = "force-dynamic"

/**
 * GET /api/cron/cleanup-visitors
 * Ejecutado diariamente por Vercel Cron (vercel.json) para eliminar
 * automáticamente las cuentas de visitantes temporales cuyo plazo de 30 días venció.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret) {
    const authHeader = request.headers.get("authorization")
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
  }

  const result = await cleanupExpiredVisitors()
  return NextResponse.json({ success: true, ...result })
}

