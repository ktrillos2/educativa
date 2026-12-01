import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { getSession } from "@/lib/auth"
import {
  PROMO_VIDEO_BUCKET,
  PROMO_VIDEO_FOLDER,
  PROMO_VIDEO_MAX_BYTES,
  PROMO_VIDEO_MAX_MB,
  PROMO_VIDEO_ALLOWED_MIME,
  PROMO_VIDEO_ALLOWED_EXTENSIONS,
} from "@/lib/promo-video-config"

const ADMIN_ROLES = ["admin", "ADMIN"]

interface UploadUrlRequest {
  fileName?: string
  fileType?: string
  fileSize?: number
  slot?: number
}

/**
 * POST /api/upload-video
 * Genera una URL firmada para que el navegador suba el video directo a Supabase Storage.
 * El archivo NO pasa por Vercel (límite de 4.5 MB por petición en funciones serverless).
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId || !ADMIN_ROLES.includes(session.role)) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 })
    }

    const { fileName, fileType, fileSize, slot } = (await request.json()) as UploadUrlRequest

    if (!fileName || !fileType || typeof fileSize !== "number") {
      return NextResponse.json({ error: "Datos del archivo incompletos." }, { status: 400 })
    }

    const ext = fileName.split(".").pop()?.toLowerCase() ?? ""
    if (!PROMO_VIDEO_ALLOWED_MIME.includes(fileType) || !PROMO_VIDEO_ALLOWED_EXTENSIONS.includes(ext)) {
      return NextResponse.json({ error: "Formato no permitido. Usa MP4, WebM, OGG o MOV." }, { status: 400 })
    }

    if (fileSize <= 0 || fileSize > PROMO_VIDEO_MAX_BYTES) {
      return NextResponse.json({ error: `El archivo supera el límite de ${PROMO_VIDEO_MAX_MB} MB.` }, { status: 400 })
    }

    const slotIndex = Number.isInteger(slot) ? slot : 0
    const path = `${PROMO_VIDEO_FOLDER}/promo-video-${slotIndex}-${Date.now()}.${ext}`

    const supabase = createAdminClient()
    const { data, error } = await supabase.storage.from(PROMO_VIDEO_BUCKET).createSignedUploadUrl(path)

    if (error || !data?.signedUrl) {
      console.error("[upload-video] Error generando signed URL:", error)
      return NextResponse.json({ error: "No se pudo preparar la subida. Intenta de nuevo." }, { status: 500 })
    }

    const { data: publicData } = supabase.storage.from(PROMO_VIDEO_BUCKET).getPublicUrl(path)

    return NextResponse.json({ signedUrl: data.signedUrl, publicUrl: publicData.publicUrl })
  } catch (err) {
    console.error("[upload-video] Error:", err)
    return NextResponse.json({ error: "Error interno al preparar la subida." }, { status: 500 })
  }
}
