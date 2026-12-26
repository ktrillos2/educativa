import { getSession } from "@/lib/auth"
import { isVisitorRole } from "@/lib/roles"
import { createAdminClient } from "@/utils/supabase/admin"
import { diplomados } from "@/lib/data"
import { Award, ChevronRight, GraduationCap } from "lucide-react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { confirmOpenpayCharge } from "@/lib/openpay"

export default async function CertificadosPage(
  props: { searchParams?: Promise<{ [key: string]: string | string[] | undefined }> }
) {
  const session = await getSession()
  const supabase = createAdminClient()
  const searchParams = await props.searchParams

  const isVisitor = isVisitorRole(session?.role)

  // Regreso desde Openpay: trae ?id=<id del cargo>. Respaldo por si el webhook tarda o no llega.
  // Solo se marca pagado si Openpay confirma el cargo y la orden es del usuario en sesión.
  // Si el cargo aún no está completado (o Openpay no responde) se conserva el ?id para reintentar al recargar.
  const chargeId = typeof searchParams?.id === "string" ? searchParams.id : undefined
  let paymentPending = false
  if (chargeId && session?.userId && !isVisitor) {
    let retryable = false
    try {
      const result = await confirmOpenpayCharge(supabase, chargeId, session.userId)
      if (!result.ok) {
        console.warn("Regreso de Openpay sin pago confirmado:", chargeId, result.error)
        retryable = !!result.retryable
      }
    } catch (error) {
      console.error("Error confirmando el pago de Openpay al regresar:", error)
      retryable = true
    }
    if (retryable) {
      paymentPending = true
    } else {
      // Confirmado (o rechazado de forma definitiva): limpiar la URL
      redirect("/estudiante/certificados")
    }
  }

  const { data: dbCourses } = await supabase
    .from("courses")
    .select("id, title, type, category, modules")

  // Inscripciones reales del estudiante donde el pago esté verificado (o todos los cursos en modo visitante)
  let enrichedEnrollments: any[] = []
  if (isVisitor) {
    enrichedEnrollments = (dbCourses ?? []).map((c) => ({
      id: `visitor-${c.id}`,
      course_id: c.id,
      courseType: c.type || "diplomado",
      courseTitle: c.title,
    }))
  } else {
    const { data: enrollments } = await supabase
      .from("enrollments")
      .select("*")
      .eq("user_id", session?.userId ?? "")
      .eq("payment_verified", true)

    const validEnrollments = (enrollments ?? []).filter(e => 
      dbCourses?.some((c) => String(c.id) === String(e.course_id)) || 
      diplomados.some((d) => String(d.id) === String(e.course_id))
    )

    enrichedEnrollments = validEnrollments.map((e) => {
      const course = dbCourses?.find((c) => String(c.id) === String(e.course_id)) || diplomados.find((d) => String(d.id) === String(e.course_id))
      const courseTitle = course?.title || e.course_id
      return { ...e, courseType: (course as any)?.type || "diplomado", courseTitle: courseTitle ?? `Diplomado (${e.course_id})` }
    })
  }

  // We should also theoretically check progress, but for this view we can just show the ones with payment_verified
  // or link them to the certificate page where it validates progress.

  return (
    <div className="space-y-8 animate-fade-up">
      <div className="bg-white rounded-xl border border-[oklch(0.88_0.04_145)] shadow-sm p-6 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-[oklch(0.25_0.10_145)] tracking-tight">Mis Certificados</h1>
          <p className="text-[oklch(0.50_0.06_145)] text-sm mt-1">
            Aquí encontrarás los certificados de los diplomados que has completado.
          </p>
        </div>
      </div>

      {paymentPending && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Estamos confirmando tu pago con Openpay. Si ya pagaste, recarga esta página en unos minutos; tu programa se habilitará automáticamente al confirmarse.
        </div>
      )}

      <div className="bg-white rounded-xl border border-[oklch(0.88_0.04_145)] shadow-sm overflow-hidden">
        {enrichedEnrollments.length > 0 ? (
          <div className="divide-y divide-[oklch(0.94_0.01_145)]">
            {enrichedEnrollments.map((e) => (
              <div key={e.id} className="px-5 py-4 flex items-center justify-between hover:bg-[oklch(0.97_0.01_145)] transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[oklch(0.72_0.14_85)]/10 flex items-center justify-center flex-shrink-0">
                    <Award className="w-5 h-5 text-[oklch(0.72_0.14_85)]" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[oklch(0.30_0.10_145)]">{e.courseTitle}</p>
                  </div>
                </div>
                <Link href={`${e.courseType === "etdh" ? "/formacion-academica" : "/diplomados"}/${e.course_id}/certificado`} className="text-[oklch(0.30_0.10_145)] hover:underline flex items-center gap-1 text-sm font-medium">
                  Ver Estado <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-14 text-center px-6">
            <div className="w-16 h-16 rounded-full bg-[oklch(0.72_0.14_85)]/10 flex items-center justify-center mx-auto mb-4">
              <Award className="w-8 h-8 text-[oklch(0.72_0.14_85)]" />
            </div>
            <h3 className="text-base font-semibold text-[oklch(0.25_0.10_145)] mb-1">Aún no tienes certificados</h3>
            <p className="text-[oklch(0.55_0.04_145)] text-sm mb-5">
              Completa los módulos de tus diplomados y realiza el pago para obtenerlos.
            </p>
            <Link
              href="/diplomados"
              className="inline-flex items-center gap-2 bg-[oklch(0.30_0.10_145)] hover:bg-[oklch(0.25_0.10_145)] text-white text-sm font-medium px-6 py-2.5 rounded-lg transition-colors"
            >
              <GraduationCap className="w-4 h-4" />
              Ver Diplomados
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
