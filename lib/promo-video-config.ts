/** Configuración compartida (cliente y servidor) para los videos promocionales. */
export const PROMO_VIDEO_BUCKET = "videos"
export const PROMO_VIDEO_FOLDER = "promo"
// Debe coincidir con el fileSizeLimit del bucket "videos" en Supabase Storage.
export const PROMO_VIDEO_MAX_MB = 50
export const PROMO_VIDEO_MAX_BYTES = PROMO_VIDEO_MAX_MB * 1024 * 1024
export const PROMO_VIDEO_ALLOWED_MIME = ["video/mp4", "video/webm", "video/ogg", "video/quicktime"]
export const PROMO_VIDEO_ALLOWED_EXTENSIONS = ["mp4", "webm", "ogg", "mov"]

