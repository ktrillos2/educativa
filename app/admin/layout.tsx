import type React from "react"
import { getSession } from "@/lib/auth"
import { redirect } from "next/navigation"
import { ShieldCheck } from "lucide-react"
import { SidebarNav } from "@/components/sidebar-nav"
import { VisitorBanner } from "@/components/visitor-banner"
import { VisitorReadOnlyGuard } from "@/components/visitor-read-only-guard"
import { canAccessAdminPanel, isAdminRole, isVisitorRole } from "@/lib/roles"
import { cleanupExpiredVisitors } from "@/lib/visitor-cleanup"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession()

  if (!session) redirect("/login")
  if (!canAccessAdminPanel(session.role)) redirect("/estudiante")

  const isVisitor = isVisitorRole(session.role)

  // Limpieza silenciosa en segundo plano de visitantes vencidos cuando ingresa el admin real
  if (isAdminRole(session.role)) {
    void cleanupExpiredVisitors()
  }

  return (
    <div className="min-h-screen bg-[oklch(0.97_0.01_145)] pt-28 md:pt-32 pb-12">
      <div className="container mx-auto px-4 flex flex-col md:flex-row gap-6">

        {/* ── Sidebar ── */}
        <aside className="w-full md:w-64 flex-shrink-0 print:hidden">
          <div className="sticky top-28 md:top-32 rounded-xl overflow-hidden shadow-lg border border-[oklch(0.88_0.04_145)]">

            {/* Sidebar header */}
            <div className="bg-[oklch(0.30_0.10_145)] px-5 py-4 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-white font-bold text-sm leading-tight">
                  {isVisitor ? "Admin (Solo lectura)" : "Administración"}
                </p>
                <p className="text-white/60 text-xs truncate max-w-[140px]">{session.name}</p>
              </div>
            </div>

            {/* Nav items */}
            <SidebarNav variant="admin" isVisitor={isVisitor} />

            {/* Sidebar footer accent */}
            <div className="bg-[oklch(0.30_0.10_145)]/8 px-5 py-3 border-t border-[oklch(0.88_0.04_145)]">
              <p className="text-[oklch(0.40_0.08_145)] text-xs">
                {isVisitor ? "Modo visitante · Solo lectura" : "Panel de control seguro"}
              </p>
            </div>
          </div>
        </aside>

        {/* ── Main content ── */}
        <main className="flex-1 animate-fade-in">
          {isVisitor && <VisitorBanner currentArea="admin" expiresAt={session.visitorExpiresAt} />}
          <VisitorReadOnlyGuard enabled={isVisitor}>{children}</VisitorReadOnlyGuard>
        </main>
      </div>
    </div>
  )
}
