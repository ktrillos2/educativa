import { createAdminClient } from "@/utils/supabase/admin"
import { isVisitorExpired, VISITOR_ROLE } from "@/lib/roles"

/**
 * Elimina completamente una cuenta de visitante expirada (public.users + auth.users).
 * Solo se ejecuta en el servidor usando el cliente administrador.
 */
export async function deleteVisitorAccount(userId: string): Promise<boolean> {
  try {
    const admin = createAdminClient()

    // Por seguridad, verificamos que el usuario realmente sea visitante antes de borrar
    const { data: profile } = await admin
      .from("users")
      .select("role")
      .eq("id", userId)
      .maybeSingle()

    if (profile && profile.role !== VISITOR_ROLE && profile.role !== "VISITOR") {
      console.warn("[visitor-cleanup] Intento de eliminar un usuario que no es visitante:", userId)
      return false
    }

    await admin.from("users").delete().eq("id", userId)
    const { error: authErr } = await admin.auth.admin.deleteUser(userId)
    if (authErr) {
      console.error("[visitor-cleanup] Error eliminando de auth.users:", authErr.message)
      return false
    }

    return true
  } catch (err) {
    console.error("[visitor-cleanup] Error inesperado:", err)
    return false
  }
}

/**
 * Busca todos los visitantes expirados en Supabase y los elimina automáticamente.
 * Seguro de ejecutar desde cron diario o en background al cargar el panel admin.
 */
export async function cleanupExpiredVisitors(): Promise<{ checked: number; deleted: number }> {
  try {
    const admin = createAdminClient()
    const { data: visitors, error } = await admin
      .from("users")
      .select("id, created_at")
      .in("role", [VISITOR_ROLE, "VISITOR"])

    if (error || !visitors || visitors.length === 0) {
      return { checked: 0, deleted: 0 }
    }

    let deleted = 0
    for (const v of visitors) {
      const { data: authData } = await admin.auth.admin.getUserById(v.id)
      const appMeta = authData?.user?.app_metadata as Record<string, unknown> | undefined
      if (isVisitorExpired(appMeta, v.created_at)) {
        const ok = await deleteVisitorAccount(v.id)
        if (ok) deleted++
      }
    }

    return { checked: visitors.length, deleted }
  } catch (err) {
    console.error("[visitor-cleanup] Error en limpieza masiva:", err)
    return { checked: 0, deleted: 0 }
  }
}

