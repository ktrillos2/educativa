/**
 * Utilidades centralizadas de roles y permisos.
 * Roles soportados en public.users.role:
 * - "admin" / "ADMIN": control total (lectura y escritura).
 * - "visitor" / "VISITOR": visitante temporal (30 días), solo lectura en plataforma estudiantil y admin.
 * - "user": estudiante regular.
 */

export const VISITOR_ROLE = "visitor"
export const VISITOR_DURATION_DAYS = 30
export const VISITOR_READ_ONLY_ERROR =
  "Modo visitante (solo lectura): esta cuenta solo tiene permisos de visualización y no puede realizar modificaciones."

export function isAdminRole(role?: string | null): boolean {
  return role === "admin" || role === "ADMIN"
}

export function isVisitorRole(role?: string | null): boolean {
  return role === "visitor" || role === "VISITOR"
}

export function canAccessAdminPanel(role?: string | null): boolean {
  return isAdminRole(role) || isVisitorRole(role)
}

export function isStaffOrVisitor(role?: string | null): boolean {
  return isAdminRole(role) || isVisitorRole(role)
}

/**
 * Calcula la fecha de expiración de un visitante a partir de app_metadata.visitor_expires_at
 * o, como respaldo, created_at + 30 días.
 */
export function getVisitorExpirationDate(
  appMetadata?: Record<string, unknown> | null,
  createdAt?: string | null
): Date | null {
  const raw = appMetadata?.visitor_expires_at
  if (typeof raw === "string") {
    const parsed = new Date(raw)
    if (!Number.isNaN(parsed.getTime())) return parsed
  }

  if (createdAt) {
    const base = new Date(createdAt)
    if (!Number.isNaN(base.getTime())) {
      base.setDate(base.getDate() + VISITOR_DURATION_DAYS)
      return base
    }
  }

  return null
}

export function isVisitorExpired(
  appMetadata?: Record<string, unknown> | null,
  createdAt?: string | null
): boolean {
  const expiresAt = getVisitorExpirationDate(appMetadata, createdAt)
  if (!expiresAt) return false
  return Date.now() > expiresAt.getTime()
}

