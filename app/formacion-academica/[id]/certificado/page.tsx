import { notFound, redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { isStaffOrVisitor, isVisitorRole } from "@/lib/roles"
import { createClient } from "@/utils/supabase/server"
import { createAdminClient } from "@/utils/supabase/admin"
import { Award, Download, ArrowLeft, FileSpreadsheet } from "@/components/ui/icons"
import Link from "next/link"
import { CoursePayment } from "@/components/course-payment"
import { DownloadCertificateButton } from "@/components/download-certificate-button"
import { UploadDocumentForm } from "@/components/upload-document-form"
import { headers } from "next/headers"

export const dynamic = "force-dynamic";

function formatEtdhTitle(title: string = ""): string {
  let cleanTitle = title.trim().toUpperCase()
  cleanTitle = cleanTitle.replace(/^PROGRAMA\s+ACADÉMICO\s+/i, '')
  cleanTitle = cleanTitle.replace(/^CERTIFICADO\s+DE\s+CONOCIMIENTOS\s+ACADÉMICOS\s+EN\s+/i, '')
  return cleanTitle
}

function formatDateDDMMYYYY(dateInput?: string | Date | null) {
  if (!dateInput) return <span className="inline-block border-b border-black px-3 text-center min-w-[90px] pb-0.5">___/___/___</span>
  const d = new Date(dateInput)
  if (isNaN(d.getTime())) return <span className="inline-block border-b border-black px-3 text-center min-w-[90px] pb-0.5">___/___/___</span>
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  return <span className="inline-block border-b border-black px-3 font-bold text-center pb-0.5">{`${day}/${month}/${year}`}</span>
}

export default async function CertificatePage(props: { params: Promise<{ id: string }>, searchParams?: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = await props.params
  const searchParams = await props.searchParams
  const studentIdParam = searchParams?.studentId as string | undefined
  const supabaseUser = await createClient()
  const courseId = decodeURIComponent(params.id)

  const session = await getSession()
  if (!session?.userId) {
    redirect(`/formacion-academica/${courseId}`)
  }

  const isAdmin = isStaffOrVisitor(session.role)
  const isVisitor = isVisitorRole(session.role)
  const supabase = isAdmin ? createAdminClient() : supabaseUser

  // Obtener diplomado desde Supabase
  const { data: course } = await supabase
    .from("courses")
    .select("*")
    .eq("id", courseId)
    .maybeSingle()

  if (!course) {
    notFound()
  }

  // Permitir al admin ver el certificado de un estudiante específico
  let targetUserId = session.userId
  if (studentIdParam && isAdmin) {
    targetUserId = studentIdParam
  }

  // Get User details
  const { data: userProfile } = await supabase
    .from("users")
    .select("name, document, id_document_url")
    .eq("id", targetUserId)
    .maybeSingle()
  
  if (!userProfile) {
    redirect(`/diplomados/${params.id}`)
  }

  // Check enrollment and payment
  const { data: enrollment } = await supabase
    .from("enrollments")
    .select("id, payment_verified, created_at, course_groups(registration_start, registration_end, first_certificate_download_at, whatsapp_link)")
    .eq("user_id", targetUserId)
    .eq("course_id", course.id)
    .maybeSingle()

  // Removed strict payment_verified redirect. Now it decides UI.
  const hasPaid = enrollment && enrollment.payment_verified

  // Extraer datos del grupo si existe
  const groupData = enrollment?.course_groups 
    ? (Array.isArray(enrollment.course_groups) ? enrollment.course_groups[0] : enrollment.course_groups as any) 
    : null

  // Evaluar expiración del certificado de 5 días (solo si no es admin)
  let certificateExpired = false
  let whatsappLink = "https://wa.me/573115232106?text=Hola,%20tengo%20problemas%20con%20mi%20certificado"
  if (groupData && !isAdmin) {
    if (groupData?.whatsapp_link) whatsappLink = groupData.whatsapp_link
    
    if (groupData?.first_certificate_download_at) {
        const firstDownloadDate = new Date(groupData.first_certificate_download_at)
        const fiveDaysMs = 5 * 24 * 60 * 60 * 1000
        if (Date.now() - firstDownloadDate.getTime() > fiveDaysMs) {
            certificateExpired = true
        }
    }
  }

  // Check progress
  const { data: progressCheck } = await supabase
    .from("progress")
    .select("module_id")
    .eq("user_id", targetUserId)
    .eq("course_id", course.id)
    .eq("completed", true)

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

  // Para obtener el certificado, el usuario debe completar al menos 4 módulos o el 80%
  const completedModules = progressCheck?.length || 0
  const totalModules = course.modules || 1
  const isEligible = completedModules >= 4 || (completedModules / totalModules) >= 0.8

  // Check auto-evaluation completion
  let hasCompletedAutoEval = false
  try {
    const adminSupabase = createAdminClient()
    const { data: autoEval } = await adminSupabase
      .from("auto_evaluation_responses")
      .select("id")
      .eq("user_id", targetUserId)
      .eq("program_id", course.id)
      .maybeSingle()
    if (autoEval) hasCompletedAutoEval = true
  } catch (e) {
    console.warn("auto_evaluation_responses check:", e)
  }


  // Check previous downloads
  const { data: previousDownloads } = await supabase
    .from("study_acts")
    .select("type")
    .eq("user_id", targetUserId)
    .eq("course_id", course.id)

  const hasDownloadedCert = previousDownloads?.some(d => d.type === "CERTIFICATE") || false;

  // Base URL for QR dynamically generated from request headers or environment
  const headersList = await headers()
  const host = headersList.get("x-forwarded-host") || headersList.get("host")
  const proto = headersList.get("x-forwarded-proto") || (host?.includes("localhost") || host?.includes("127.0.0.1") || host?.startsWith("192.168.") ? "http" : "https")
  const baseUrl = host ? `${proto}://${host}` : (process.env.NEXT_PUBLIC_APP_URL || 'https://educativa.vercel.app')
  const verificationUrl = enrollment ? `${baseUrl}/verify/${enrollment.id}` : baseUrl;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(verificationUrl)}&format=svg`;

  return (
    <main className="flex-grow bg-muted/20 print:bg-white">
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          @page { size: A4 landscape; margin: 0; }
          body { margin: 0; padding: 0; background: white; -webkit-print-color-adjust: exact; print-color-adjust: exact; overflow: hidden; }
        }
      `}} />
      <section className="pt-28 md:pt-32 pb-12 print:p-0 print:m-0">
        <div className="container mx-auto px-4 max-w-4xl print:max-w-none print:w-[100vw] print:h-[100vh] print:p-0 print:m-0">
          <Link href={`/formacion-academica/${course.id}`} className="inline-flex items-center text-sm font-semibold text-primary bg-primary/10 hover:bg-primary/20 px-3.5 py-1.5 rounded-md mb-6 transition-colors print:hidden">
            <ArrowLeft className="w-4 h-4 mr-2" /> Volver al Programa
          </Link>

          {!isEligible && !isAdmin ? (
            <div className="bg-white shadow-sm border p-8 text-center">
              <div className="w-16 h-16 bg-red-100 text-red-500 flex items-center justify-center mx-auto mb-4">
                <Award className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold mb-4">Aún no cumples los requisitos</h2>
              <p className="text-muted-foreground mb-6">
                Has completado {completedModules} unidades.
                Para obtener el certificado oficial necesitas completar al menos el 80% del programa.
                Asegúrate de aprobar las evaluaciones requeridas.
              </p>
              <Link href={`/formacion-academica/${course.id}`} className="inline-block bg-primary text-white px-6 py-2 font-medium hover:bg-primary/90">
                Continuar Estudiando
              </Link>
            </div>
          ) : !hasPaid && !isAdmin ? (
            <CoursePayment courseId={course.id} programName={course.title} price={course.price} />
          ) : !hasCompletedAutoEval && !isAdmin ? (
            <div className="bg-white shadow-md border border-amber-200 p-8 text-center max-w-xl mx-auto rounded-xl">
              <div className="w-16 h-16 bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-4 rounded-full">
                <Award className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold mb-3 text-gray-900">Autoevaluación Requerida</h2>
              <p className="text-muted-foreground mb-6 text-sm leading-relaxed">
                Has completado y aprobado satisfactoriamente los módulos de formación. Antes de expedir y descargar tu certificado oficial, debes completar la autoevaluación de percepción del programa.
              </p>
              <Link 
                href={`/formacion-academica/${course.id}/auto-evaluacion`} 
                className="inline-flex items-center justify-center gap-2 bg-[#006838] hover:bg-[#00522c] text-white px-7 py-3.5 font-bold rounded-lg shadow-md transition-all hover:shadow-lg"
              >
                Diligenciar Autoevaluación Ahora
              </Link>
            </div>
          ) : certificateExpired ? (
            <div className="bg-red-50 shadow-sm border border-red-200 p-8 text-center">
              <div className="w-16 h-16 bg-red-100 text-red-500 flex items-center justify-center mx-auto mb-4">
                <Award className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold mb-4 text-red-700">Tiempo de descarga expirado</h2>
              <p className="text-red-800 mb-6 max-w-xl mx-auto">
                El plazo de 5 días para descargar gratuitamente este certificado ha finalizado. 
                Si necesitas una copia, por favor comunícate con el administrador o el profesor encargado.
              </p>
              <a href={whatsappLink} target="_blank" rel="noreferrer" className="inline-block bg-green-500 text-white px-6 py-3 font-bold hover:bg-green-600 rounded-lg">
                Contactar por WhatsApp
              </a>
            </div>
          ) : !userProfile.id_document_url && !isAdmin ? (
            <div className="py-4">
              <UploadDocumentForm existingDocumentUrl={userProfile.id_document_url}>
                <div />
              </UploadDocumentForm>
            </div>
          ) : (
            <div className="space-y-4">
              {!isAdmin && userProfile.id_document_url && (
                <div className="print:hidden">
                  <UploadDocumentForm existingDocumentUrl={userProfile.id_document_url}>
                    <div />
                  </UploadDocumentForm>
                </div>
              )}
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 print:hidden">
                <div>
                    <h1 className="text-3xl font-bold text-primary">Certificación Académica</h1>
                    <p className="text-muted-foreground">Has completado exitosamente todos los requisitos del programa.</p>
                </div>
                <div className="flex flex-wrap gap-3">
                    <DownloadCertificateButton 
                        courseId={course.id} 
                        type="CERTIFICATE" 
                        label="Descargar Certificado"
                        className="bg-secondary text-white px-6 py-2.5 font-bold hover:bg-secondary/90 shadow-lg shadow-secondary/20"
                        hasDownloadedBefore={hasDownloadedCert && !isAdmin}
                        isAdmin={isAdmin}
                    />
                </div>
              </div>

              {/* Certificate UI designed for printing and responsive display */}
              <div className="w-full flex justify-center pb-4 pt-2 print:p-0">
                {/* Wrapper that scales down on smaller screens without clipping */}
                <div 
                  className="mx-auto origin-top"
                  style={{ 
                    transform: 'scale(min(1, calc((100vw - 32px) / 1050)))',
                    marginBottom: 'calc(742.5px * (min(1, calc((100vw - 32px) / 1050)) - 1))'
                  }}
                >
                  <div 
                    id="certificate" 
                    className="bg-white text-black relative shadow-xl mx-auto overflow-hidden print:shadow-none print:w-[297mm] print:h-[210mm] print:mx-0" 
                    style={{ 
                      width: '1050px',
                      height: '742.5px',
                      border: '4px solid #b58c2a', 
                      boxSizing: 'border-box' 
                    }}
                  >
                    
                    {/* Escudo/Mención (Izquierda) */}
                    <div className="absolute top-8 left-6 pointer-events-none z-20">
                      <div className="w-[160px] h-[160px] flex items-center justify-center">
                        <img 
                          src="/certificado-diplomado/liston-verde.svg" 
                          alt="Mención" 
                          className="w-full h-full object-contain mix-blend-multiply" 
                        />
                      </div>
                    </div>
                    
                    {/* Logo Academia (Derecha) */}
                    <div className="absolute top-8 right-6 pointer-events-none z-20">
                      <div className="w-[160px] h-[160px] flex items-center justify-center">
                        <img 
                          src="/certificado-diplomado/logo-diploma.svg" 
                          alt="Logo Academia" 
                          className="w-full h-full object-contain mix-blend-multiply" 
                        />
                      </div>
                    </div>

                    {/* Texto Central Header */}
                    <div className="absolute top-8 left-0 right-0 text-center flex flex-col items-center px-48 z-10 pointer-events-none">
                      <h1 className="text-[27px] font-bold text-[#006838] uppercase tracking-wide leading-tight mb-1" style={{ fontFamily: 'Times New Roman, serif' }}>
                        ACADEMIA DE FORMACIÓN LÍDERES DEL MÉRITO S.A.S
                      </h1>
                      <div className="flex gap-12 text-[#006838] text-[14px] font-bold justify-center mb-4" style={{ fontFamily: 'Times New Roman, serif' }}>
                        <span>Registro mercantil: 95312</span>
                        <span>NIT: 900361774-5</span>
                      </div>
                      
                      <div className="text-[11px] text-black italic text-justify leading-tight" style={{ fontFamily: 'Arial, sans-serif' }}>
                        En cumplimiento de la Ley 115 de 1994, la Ley 1064 de 2006 y el artículo 2.6.4.3 del Decreto 1075 de 2015, en concordancia con las disposiciones que regulan la Educación para el Trabajo y el Desarrollo Humano. Resolución N° ___ de ___ expedida por la Secretaría de Educación de ____ Código SIET del programa: ____
                      </div>
                    </div>

                    {/* Cuerpo Central */}
                    <div className="absolute top-[calc(180px+2mm)] left-0 right-0 text-center flex flex-col items-center px-12 z-10 pointer-events-none">
                      
                      <h2 className="text-[44px] font-bold text-black uppercase tracking-wide mb-1" style={{ fontFamily: 'Times New Roman, serif' }}>
                        {String(userProfile.name)}
                      </h2>
                      
                      <p className="text-[18px] text-black" style={{ fontFamily: 'Times New Roman, serif' }}>
                        Identificado(a) con documento de identidad N° <span className="inline-block border-b border-black px-6 min-w-[200px] text-center pb-0.5">{String(userProfile.document)}</span>
                      </p>
                      
                      <div className="mt-3 mb-4 text-[19px] italic text-black leading-snug" style={{ fontFamily: 'Arial, sans-serif' }}>
                        <p>Cursó y aprobó el Programa de Formación Académica</p>
                        <p>Y cumplió con las condiciones requeridas por la entidad. Le confiere el</p>
                      </div>
                      
                      <h3 className="text-[26px] font-bold text-black uppercase tracking-wide leading-snug px-16 mb-2" style={{ fontFamily: 'Times New Roman, serif' }}>
                        CERTIFICADO DE CONOCIMIENTOS ACADÉMICOS EN {formatEtdhTitle(course.title)}
                      </h3>
                      
                      <div className="text-[15px] text-black max-w-[900px] leading-relaxed space-y-1.5" style={{ fontFamily: 'Times New Roman, serif' }}>
                        <p>
                          Metodología: a distancia con estrategia de educación virtual realizado entre el {formatDateDDMMYYYY(groupData?.registration_start || enrollment?.created_at)} y el {formatDateDDMMYYYY(groupData?.registration_end || groupData?.first_certificate_download_at || new Date())} .
                        </p>
                        <p>
                          Con una intensidad académica de ciento sesenta (160) horas. Se expide a los {formatDateDDMMYYYY(groupData?.first_certificate_download_at || new Date())}
                        </p>
                        <p>
                          Registrado en el Libro de Actas N° {certYear}<span className="inline-block border-b border-black px-3 min-w-[60px] text-center pb-0.5 font-bold">{actaString}</span> Folio N° <span className="inline-block border-b border-black px-3 min-w-[50px] text-center pb-0.5 font-bold">{folioString}</span>
                        </p>
                      </div>
                    </div>

                    {/* Pie / Footer */}
                    <div className="absolute bottom-[20px] left-12 right-12 flex justify-between items-end z-10">
                      {/* QR */}
                      <div className="text-center flex flex-col items-center w-40" style={{ transform: 'translateY(-2mm)' }}>
                        <p className="text-[14px] font-bold text-black mb-1 whitespace-nowrap" style={{ fontFamily: 'Times New Roman, serif' }}>QR DE VERIFICACIÓN</p>
                        <div className="w-[100px] h-[100px] flex items-center justify-center relative group bg-white border border-transparent">
                          <img src={qrImageUrl} alt="QR Code" className="w-full h-full object-contain mix-blend-multiply" />
                          <a 
                            href={verificationUrl} 
                            target="_blank" 
                            rel="noreferrer"
                            className="absolute inset-0 bg-black/80 text-white text-xs flex items-center justify-center text-center p-1 opacity-0 group-hover:opacity-100 transition-opacity print:hidden pointer-events-auto"
                          >
                            Ir al <br/> Enlace
                          </a>
                        </div>
                      </div>
                      
                      {/* Signature */}
                      <div className="text-center flex flex-col items-center w-[400px] pb-4">
                        <div className="flex justify-center relative pointer-events-none z-10" style={{ width: '305px', height: '182px', marginBottom: '-50px', marginLeft: '-20px', transform: 'translateY(14px) scale(0.55)' }}>
                          <div className="w-full h-full relative overflow-hidden">
                            <img 
                              src="/certificado-diplomado/firma-auden-viloria.svg" 
                              alt="Firma Director" 
                              className="absolute mix-blend-multiply max-w-none"
                              style={{ width: '1400px', height: '1050px', left: '-47px', top: '-47px' }}
                            />
                          </div>
                        </div>
                        <div className="border-t border-black w-full pt-2 relative z-20">
                          <p className="font-bold text-[18px] text-black uppercase" style={{ fontFamily: 'Times New Roman, serif' }}>AUDEN VILORIA TORRES</p>
                          <p className="text-[16px] text-black" style={{ fontFamily: 'Times New Roman, serif' }}>Director Académico</p>
                          <p className="text-[12px] text-black italic mt-1" style={{ fontFamily: 'Times New Roman, serif' }}>La autenticidad de este diploma puede verificarse escaneando el código QR</p>
                        </div>
                      </div>
                      
                      {/* Unique Code */}
                      <div className="text-center flex flex-col items-center w-40 pb-7" style={{ transform: 'translateY(-5mm)' }}>
                        <p className="text-[14px] text-black mb-1.5 whitespace-nowrap" style={{ fontFamily: 'Times New Roman, serif' }}>Código único:</p>
                        <p className="text-[16px] text-black font-bold whitespace-nowrap" style={{ fontFamily: 'Times New Roman, serif' }}>AFLM-2026-00001</p>
                      </div>
                    </div>
                    
                    {/* Additional Footer Texts (URL removed as requested) */}
                    
                    {/* Authenticity text removed as requested */}

                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
