import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { getVisitorExpirationDate, isVisitorExpired, isVisitorRole } from "@/lib/roles"
import { deleteVisitorAccount } from "@/lib/visitor-cleanup"

export async function getSession() {
    const supabase = await createClient()
    const { data: { user }, error } = await supabase.auth.getUser()

    if (error || !user) {
        return null
    }

    // Buscar el rol y otros datos extra del usuario usando cliente admin para evitar cualquier bloqueo RLS
    const adminSupabase = createAdminClient()
    const { data: profile } = await adminSupabase
        .from("users")
        .select("role, name, created_at")
        .eq("id", user.id)
        .maybeSingle()

    const appMeta = user.app_metadata as Record<string, unknown> | undefined
    const role = profile?.role || (typeof appMeta?.role === "string" ? appMeta.role : "user")

    // Si es visitante temporal y ya venció su plazo de 30 días, cerrar sesión y eliminar cuenta
    if (isVisitorRole(role)) {
        if (isVisitorExpired(appMeta, profile?.created_at ?? user.created_at)) {
            await supabase.auth.signOut().catch(() => { })
            await deleteVisitorAccount(user.id)
            return null
        }

        const expiresAt = getVisitorExpirationDate(appMeta, profile?.created_at ?? user.created_at)
        return {
            userId: user.id,
            role,
            name: profile?.name || user.email,
            visitorExpiresAt: expiresAt ? expiresAt.toISOString() : null,
        }
    }

    return {
        userId: user.id,
        role,
        name: profile?.name || user.email,
        visitorExpiresAt: null as string | null,
    }
}

