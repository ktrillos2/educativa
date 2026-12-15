import { notFound, redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { canAccessAdminPanel, isVisitorRole } from "@/lib/roles"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { FileSpreadsheet, Download, ArrowLeft, CheckCircle } from "@/components/ui/icons"
import Link from "next/link"
import { DownloadCertificateButton } from "@/components/download-certificate-button"
import { getQualitativeEquivalence } from "@/lib/utils"

export default async function ActaPage(props: { params: Promise<{ id: string }>, searchParams?: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = await props.params
  const searchParams = await props.searchParams
  const studentIdParam = searchParams?.studentId as string | undefined
  const autoDownload = searchParams?.download === "true"
  const supabaseUser = await createClient()
  const courseId = decodeURIComponent(params.id)

  const session = await getSession()
  if (!session?.userId) {
    redirect(`/formacion-academica/${courseId}`)
  }

  const isAdmin = canAccessAdminPanel(session.role)
  const isVisitor = isVisitorRole(session.role)
  if (!isAdmin) {
    redirect(`/formacion-academica/${courseId}/certificado`)
  }

  const supabase = createAdminClient()

  // Obtener diplomado desde Supabase
  const { data: course } = await supabase
    .from("courses")
    .select("*")
    .eq("id", courseId)
    .maybeSingle()

  if (!course) {
    notFound()
  }

  // Permitir al admin ver el acta de un estudiante específico
  let targetUserId = session.userId
  if (studentIdParam && isAdmin) {
    targetUserId = studentIdParam
  }

  // Get User details
  const { data: userProfile } = await supabase
    .from("users")
    .select("name, document")
    .eq("id", targetUserId)
    .maybeSingle()
  
  if (!userProfile) {
    redirect(`/diplomados/${params.id}`)
  }

  // Check enrollment and payment
  const { data: enrollment } = await supabase
    .from("enrollments")
    .select("payment_verified, course_groups(first_certificate_download_at)")
    .eq("user_id", targetUserId)
    .eq("course_id", course.id)
    .maybeSingle()

  const groupData = enrollment?.course_groups ? (Array.isArray(enrollment.course_groups) ? enrollment.course_groups[0] : enrollment.course_groups as any) : null;

  if (!isVisitor && (!enrollment || !enrollment.payment_verified)) {
    redirect(`/diplomados/${course.id}/certificado`)
  }

  // Check previous downloads for ACTA
  const { data: previousDownloads } = await supabase
    .from("study_acts")
    .select("type")
    .eq("user_id", targetUserId)
    .eq("course_id", course.id)

  const hasDownloadedActa = previousDownloads?.some(d => d.type === "ACTA") || false;

  // Get all module progress
  const { data: progressResult } = await supabase
    .from("progress")
    .select("module_id, score, completed")
    .eq("user_id", targetUserId)
    .eq("course_id", course.id)

  const progressMap = new Map(
    (progressResult || []).map(row => [row.module_id, { score: Number(row.score), completed: Boolean(row.completed) }])
  )

  const modulesData = Array.from({ length: course.modules || 1 }).map((_, i) => {
    const modKey1 = `mod-${i + 1}`
    const modKey2 = `modulo-${i + 1}`
    const modKey3 = `${i + 1}`
    const progress = progressMap.get(modKey1) || progressMap.get(modKey2) || progressMap.get(modKey3) || Array.from(progressMap.values())[i]
    return {
      id: `mod-${i + 1}`,
      title: `Módulo ${i + 1}: Desarrollo de Competencias Unidad ${i + 1}`,
      score: progress?.score !== undefined ? Number(progress.score) : 0,
      completed: progress?.completed || false
    }
  })

  const averageScore = modulesData.reduce((acc, mod) => acc + mod.score, 0) / modulesData.length

  // 1. Obtener número de Folio cronológico por cohorte en programas ETDH
  const { data: etdhCourses } = await supabase.from("courses").select("id").eq("type", "etdh")
  const etdhCourseIds = (etdhCourses || []).map(c => c.id)

  const { data: etdhGroups } = await supabase
    .from("course_groups")
    .select("id, course_id, registration_start, created_at")
    .in("course_id", etdhCourseIds.length > 0 ? etdhCourseIds : [course.id])
    .order("registration_start", { ascending: true })

  let groupIndex = -1
  if (groupData?.id) {
    groupIndex = (etdhGroups || []).findIndex(g => g.id === groupData.id)
  }
  if (groupIndex === -1) {
    groupIndex = (etdhGroups || []).findIndex(g => g.course_id === course.id)
  }
  const folioNum = groupIndex >= 0 ? groupIndex + 1 : 1
  const folioString = String(folioNum).padStart(2, "0")

  // 2. Obtener consecutivo del número de Acta (00001, 00002...)
  const { data: courseEnrollments } = await supabase
    .from("enrollments")
    .select("user_id, created_at")
    .eq("course_id", course.id)
    .order("created_at", { ascending: true })

  const userIndex = (courseEnrollments || []).findIndex(e => e.user_id === targetUserId)
  const seqActa = userIndex >= 0 ? userIndex + 1 : 1
  const actaString = String(seqActa).padStart(5, "0")
  const certYear = groupData?.first_certificate_download_at 
    ? new Date(groupData.first_certificate_download_at).getFullYear() 
    : new Date().getFullYear()

  return (
    <main className="flex-grow bg-muted/20 pb-20">
      <section className="pt-8 pb-12">
        <div className="container mx-auto px-4 max-w-4xl">
          <div className="flex justify-between items-center mb-8 print:hidden">
            <Link href={`/diplomados/${course.id}/certificado`} className="inline-flex items-center text-sm text-muted-foreground hover:text-primary transition-colors">
              <ArrowLeft className="w-4 h-4 mr-2" /> Volver al Certificado
            </Link>
            <DownloadCertificateButton 
              courseId={course.id} 
              type="ACTA" 
              label="Descargar Acta"
              className="bg-primary text-white px-4 py-2 font-medium hover:bg-primary/90 flex items-center gap-2 print:hidden shadow-lg shadow-primary/20"
              iconClassName="w-4 h-4"
              autoDownload={autoDownload}
              hasDownloadedBefore={hasDownloadedActa && !isAdmin}
              isAdmin={isAdmin}
            />
          </div>

          <div id="academic-record" className="bg-white border shadow-2xl p-12 md:p-16 print:shadow-none print:border-none relative overflow-hidden">
            {/* Watermark/Pattern */}
            <div className="absolute top-0 right-0 w-64 h-64 opacity-[0.03] pointer-events-none -mr-20 -mt-20">
                <FileSpreadsheet className="w-full h-full" />
            </div>

            <div className="text-center mb-12 print:mb-6 border-b-2 border-primary/10 pb-8 print:pb-4">
              <h1 className="text-3xl font-serif font-bold text-primary uppercase tracking-widest mb-2 print:text-2xl">Acta de Finalización Académica</h1>
              <p className="text-muted-foreground font-semibold uppercase tracking-wider text-sm">REGISTRO NO. {certYear}-{actaString} &nbsp;&nbsp;|&nbsp;&nbsp; FOLIO NO. {folioString}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-8 mb-12 print:gap-4 print:mb-6">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Estudiante</p>
                  <p className="text-xl font-bold">{String(userProfile.name)}</p>
                  <p className="text-sm text-muted-foreground">ID: {String(userProfile.document)}</p>
                </div>
                <div>
                  <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Programa</p>
                  <p className="text-lg font-semibold">{course.title}</p>
                  <p className="text-sm text-muted-foreground">Intensidad: 160 horas</p>
                </div>
              </div>
              <div className="flex flex-col items-start md:items-end justify-center text-left md:text-right">
                <div className="bg-primary/5 p-4 border border-primary/10">
                    <p className="text-xs font-bold text-primary uppercase tracking-wider mb-1">Promedio General</p>
                    <p className="text-4xl font-black text-primary">{getQualitativeEquivalence(averageScore).grade.toFixed(1)}</p>
                    <p className={`text-xs font-bold mt-1 flex items-center justify-end gap-1 ${getQualitativeEquivalence(averageScore).grade >= 3.0 ? 'text-green-600' : 'text-red-600'}`}>
                        {getQualitativeEquivalence(averageScore).grade >= 3.0 && <CheckCircle className="w-3 h-3" />} {getQualitativeEquivalence(averageScore).label.toUpperCase()}
                    </p>
                </div>
              </div>
            </div>

            <div className="mb-12 print:mb-6">
              <h2 className="text-lg font-bold mb-6 print:mb-4 flex items-center gap-2">
                  <div className="w-2 h-6 bg-secondary"></div>
                  Calificaciones Detalladas
              </h2>
              <div className="overflow-hidden print:overflow-visible border border-border/60">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-muted/50 text-xs font-bold uppercase tracking-wider border-b">
                      <th className="px-6 py-4">Módulo</th>
                      <th className="px-6 py-4">Descripción del Contenido</th>
                      <th className="px-6 py-4 text-center">Calificación</th>
                      <th className="px-6 py-4 text-right">Resultado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {modulesData.map((mod) => {
                      const equivalence = getQualitativeEquivalence(mod.score);
                      return (
                        <tr key={mod.id} className="hover:bg-muted/20 transition-colors break-inside-avoid">
                          <td className="px-6 py-4 font-bold text-sm whitespace-nowrap">{mod.id.replace('mod-', 'Módulo ')}</td>
                          <td className="px-6 py-4 text-sm text-muted-foreground">{mod.title}</td>
                          <td className="px-6 py-4 text-center font-mono font-bold">{equivalence.grade.toFixed(1)}</td>
                          <td className="px-6 py-4 text-right">
                            <span className={`text-[10px] font-black uppercase px-2 py-1 ${equivalence.grade >= 3.0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                              {equivalence.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-16 print:mt-8 grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-12 print:gap-6 break-inside-avoid">
                <div className="text-center pt-8 border-t border-black/20">
                    <p className="font-bold text-sm uppercase">Firma del Director</p>
                    <p className="text-xs text-muted-foreground">Academia de Formación Líderes del Mérito S.A.S.</p>
                </div>
                <div className="text-center pt-8 border-t border-black/20">
                    <p className="font-bold text-sm uppercase">Sello de Registro</p>
                    <p className="text-xs text-muted-foreground">Emitido el {groupData?.first_certificate_download_at ? new Date(groupData.first_certificate_download_at).toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' }) : new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                </div>
            </div>

            <div className="mt-16 print:mt-8 pt-8 print:pt-4 border-t border-dashed text-[10px] text-muted-foreground text-center break-inside-avoid">
                Este documento es una representación digital del acta académica original. 
                Su validez puede ser verificada en nuestro portal estudiantil mediante el No. de Registro.
            </div>
          </div>
        </div>
      </section>

      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          body { background: white !important; }
          main { padding: 0 !important; }
          .container { max-width: 100% !important; width: 100% !important; padding: 0 !important; margin: 0 !important; }
          #academic-record { border: none !important; box-shadow: none !important; margin: 0 !important; padding: 0 !important; width: 100% !important; }
          .print\\:hidden { display: none !important; }
        }
      `}} />
    </main>
  )
}
