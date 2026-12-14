import Link from "next/link"
import { Eye, ShieldCheck, GraduationCap, Clock } from "lucide-react"

interface VisitorBannerProps {
  currentArea: "admin" | "estudiante"
  expiresAt?: string | null
}

export function VisitorBanner({ currentArea, expiresAt }: VisitorBannerProps) {
  const formattedDate = expiresAt
    ? new Date(expiresAt).toLocaleDateString("es-CO", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    : null

  return (
    <div
      role="status"
      className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden"
    >
      <div className="flex items-start sm:items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0">
          <Eye className="w-5 h-5" />
        </div>
        <div>
          <p className="text-sm font-bold text-amber-950">
            Modo Visitante Temporal (Solo Lectura)
          </p>
          <p className="text-xs text-amber-900/80 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>Acceso de revisión para plataforma estudiantil y administrativa sin permisos de edición.</span>
            {formattedDate && (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-950">
                <Clock className="w-3 h-3" />
                Válido hasta el {formattedDate}
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        {currentArea === "estudiante" ? (
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[oklch(0.30_0.10_145)] px-3.5 py-2 text-xs font-bold text-white hover:bg-[oklch(0.25_0.10_145)] transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Ver Panel Admin
          </Link>
        ) : (
          <Link
            href="/estudiante"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[oklch(0.30_0.10_145)] px-3.5 py-2 text-xs font-bold text-white hover:bg-[oklch(0.25_0.10_145)] transition-colors whitespace-nowrap"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            Ver Plataforma Estudiantil
          </Link>
        )}
      </div>
    </div>
  )
}

