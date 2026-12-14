"use server"

import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { isVisitorExpired, isVisitorRole } from "@/lib/roles"
import { deleteVisitorAccount } from "@/lib/visitor-cleanup"

const registerSchema = z.object({
    name: z.string().min(3, "Name must be at least 3 characters"),
    document: z.string().min(5, "Document must be valid"),
    phone: z.string().min(7, "Phone number must be valid"),
    address: z.string().min(3, "La dirección es requerida"),
    email: z.string().email("Invalid email address"),
    password: z.string().min(6, "Password must be at least 6 characters"),
})

const loginSchema = z.object({
    email: z.string().email("Invalid email"),
    password: z.string().min(1, "Password is required"),
})

export async function registerAction(data: z.infer<typeof registerSchema>, courseId?: string) {
    try {
        const validatedData = registerSchema.parse(data)
        const supabase = await createClient()
        const supabaseAdmin = createAdminClient()

        // 1. Check if user with same document exists in our public.users table
        const { data: existingDoc } = await supabaseAdmin
            .from("users")
            .select("id")
            .eq("document", validatedData.document)
            .maybeSingle()

        if (existingDoc) {
            return { error: "Un usuario con este documento ya existe." }
        }

        // 2. Sign up with Supabase Auth
        const { data: authData, error: authError } = await supabase.auth.signUp({
            email: validatedData.email,
            password: validatedData.password,
        })

        if (authError) {
            return { error: authError.message }
        }

        if (!authData.user) {
            return { error: "No se pudo crear el usuario." }
        }

        const userId = authData.user.id

        // 3. Insert extra data into public.users (using admin client to bypass RLS)
        const { error: profileError } = await supabaseAdmin
            .from("users")
            .insert({
                id: userId,
                name: validatedData.name,
                document: validatedData.document,
                phone: validatedData.phone,
                address: validatedData.address,
                email: validatedData.email,
                role: 'user'
            })

        if (profileError) {
            console.error("Profile creation error:", profileError)
            return { error: "Error al crear el perfil del usuario." }
        }

        // La inscripción se crea ÚNICAMENTE cuando Openpay confirma el pago (webhook).
        // No se pre-crea aquí con payment_verified: false.

        revalidatePath("/")
        return { success: true }
    } catch (error: any) {
        if (error instanceof z.ZodError) {
            return { error: error.errors[0].message }
        }
        return { error: "Failed to register" }
    }
}

// enrollAction eliminado: la inscripción se crea exclusivamente desde el webhook de Openpay
// tras confirmación del pago. Ver: app/api/webhooks/openpay/route.ts


export async function loginAction(data: z.infer<typeof loginSchema>) {
    try {
        const validatedData = loginSchema.parse(data)
        const supabase = await createClient()

        const { data: authData, error } = await supabase.auth.signInWithPassword({
            email: validatedData.email,
            password: validatedData.password,
        })

        if (error) {
            return { error: "Credenciales inválidas" }
        }

        // Fetch the role to allow client-side redirect to the correct dashboard
        const { data: profile } = await supabase
            .from("users")
            .select("role, created_at")
            .eq("id", authData.user.id)
            .single()

        const role = profile?.role ?? "user"

        // Si es visitante temporal y ya venció su mes de permiso, cerrar sesión y eliminar cuenta
        if (isVisitorRole(role)) {
            const appMeta = authData.user.app_metadata as Record<string, unknown> | undefined
            if (isVisitorExpired(appMeta, profile?.created_at ?? authData.user.created_at)) {
                await supabase.auth.signOut().catch(() => {})
                await deleteVisitorAccount(authData.user.id)
                return { error: "Tu acceso temporal de visitante ha expirado y la cuenta fue eliminada." }
            }
        }

        revalidatePath("/")
        return { success: true, role }
    } catch (error: any) {
        return { error: "Failed to login" }
    }
}

export async function logoutAction() {
    const supabase = await createClient()
    await supabase.auth.signOut()
    revalidatePath("/")
    return { success: true }
}
