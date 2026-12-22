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

function formatDiplomadoTitle(title: string = ""): string {
  const cleanTitle = (title || "").trim().replace(/\s+/g, " ").toLocaleUpperCase("es-CO")
  if (!cleanTitle) return "DIPLOMADO"
  // Usar el nombre real del diplomado; anteponer "DIPLOMADO EN" solo si el título no lo trae
  return /^DIPLOMADO\b/.test(cleanTitle) ? cleanTitle : `DIPLOMADO EN ${cleanTitle}`
}

// El certificado tiene un tamaño fijo: reducir la letra en títulos largos para que no se monte sobre firmas y QR
function diplomadoTitleSizeClass(formattedTitle: string): string {
  const len = formattedTitle.length
  if (len > 200) return "text-[14px]"
  if (len > 140) return "text-[16px]"
  if (len > 100) return "text-[19px]"
  if (len > 60) return "text-[22px]"
  return "text-[26px]"
}

export default async function CertificatePage(props: { params: Promise<{ id: string }>, searchParams?: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = await props.params
  const searchParams = await props.searchParams
  const studentIdParam = searchParams?.studentId as string | undefined
  const supabaseUser = await createClient()
  const courseId = decodeURIComponent(params.id)

  const session = await getSession()
  if (!session?.userId) {
    redirect(`/diplomados/${courseId}`)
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

  // Use actual course title and duration

  // Si el curso es ETDH, redirigir a la ruta correcta para que apliquen las lógicas de expiración
  if (course.type === 'etdh') {
    redirect(`/formacion-academica/${params.id}/certificado${studentIdParam ? `?studentId=${studentIdParam}` : ''}`)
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
    .select("id, payment_verified")
    .eq("user_id", targetUserId)
    .eq("course_id", course.id)
    .maybeSingle()

  // Removed strict payment_verified redirect. Now it decides UI.
  const hasPaid = enrollment && enrollment.payment_verified

  // Check progress
  const { data: progressCheck } = await supabase
    .from("progress")
    .select("module_id")
    .eq("user_id", targetUserId)
    .eq("course_id", course.id)
    .eq("completed", true)

  // Para obtener el certificado, el usuario debe completar al menos 4 módulos o el 80%
  const completedModules = progressCheck?.length || 0
  const totalModules = course.modules || 1
  const isEligible = completedModules >= 4 || (completedModules / totalModules) >= 0.8

  // Check previous downloads
  const { data: previousDownloads } = await supabase
    .from("study_acts")
    .select("type, created_at")
    .eq("user_id", targetUserId)
    .eq("course_id", course.id)

  const certAct = previousDownloads?.find(d => d.type === "CERTIFICATE")
  const hasDownloadedCert = !!certAct
  const certDate = certAct?.created_at ? new Date(certAct.created_at) : new Date()
  // If the logic should apply to ACTA as well when rendering that button on another page, 
  // we would check it. Here we only render the CERTIFICATE download button directly.
  // Wait, if the admin views it, they can see "Ver Acta Académica". The user downloads the certificate.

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
          <Link href={`/diplomados/${course.id}`} className="inline-flex items-center text-sm font-semibold text-primary bg-primary/10 hover:bg-primary/20 px-3.5 py-1.5 rounded-md mb-6 transition-colors print:hidden">
            <ArrowLeft className="w-4 h-4 mr-2" /> Volver al Diplomado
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
              <Link href={`/diplomados/${course.id}`} className="inline-block bg-primary text-white px-6 py-2 font-medium hover:bg-primary/90">
                Continuar Estudiando
              </Link>
            </div>
          ) : !hasPaid && !isAdmin ? (
            <CoursePayment courseId={course.id} programName={course.title} price={course.price} />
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
                        label={isVisitor ? "Vista Previa (Visitante)" : "Descargar Certificado"}
                        className="bg-secondary text-white px-6 py-2.5 font-bold hover:bg-secondary/90 shadow-lg shadow-secondary/20"
                        hasDownloadedBefore={hasDownloadedCert && !isAdmin}
                        isAdmin={isAdmin}
                    />
                </div>
              </div>

              {/* Certificate UI designed for printing and responsive display */}
              {/* Certificate UI designed for printing and responsive display */}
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
                      border: '3px solid #b58c2a', 
                      boxShadow: 'inset 0 0 0 6px white, inset 0 0 0 12px #b58c2a',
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
                    <div className="absolute top-8 left-0 right-0 text-center flex flex-col items-center px-44 z-10 pointer-events-none">
                      <h1 className="text-[27px] font-bold text-[#006838] uppercase tracking-wide leading-tight mb-1" style={{ fontFamily: 'Times New Roman, serif' }}>
                        ACADEMIA DE FORMACIÓN LÍDERES DEL MÉRITO S.A.S
                      </h1>
                      <div className="flex gap-12 text-[#006838] text-[14px] font-bold justify-center mb-3" style={{ fontFamily: 'Times New Roman, serif' }}>
                        <span>Registro mercantil: 95312</span>
                        <span>NIT: 900361774-5</span>
                      </div>
                      
                      <div className="text-[12px] text-black font-semibold text-center leading-tight max-w-[850px]" style={{ fontFamily: 'Arial, sans-serif' }}>
                        Conforme al artículo 2.6.6.8 del Decreto 1075 de 2015, expedido por el Ministerio de Educación Nacional.
                      </div>
                    </div>

                    {/* Cuerpo Central */}
                    <div className="absolute top-[calc(165px+2mm)] left-0 right-0 text-center flex flex-col items-center px-12 z-10 pointer-events-none space-y-1.5">
                      
                      <h2 className="text-[24px] font-bold text-black uppercase tracking-wide" style={{ fontFamily: 'Times New Roman, serif' }}>
                        HACE CONSTAR QUE
                      </h2>

                      <h3 className="text-[38px] font-bold text-black uppercase tracking-wide my-1" style={{ fontFamily: 'Times New Roman, serif' }}>
                        {String(userProfile.name)}
                      </h3>
                      
                      <p className="text-[17px] text-black mb-1" style={{ fontFamily: 'Times New Roman, serif' }}>
                        Identificado(a) con documento de identidad N° <span className="inline-block border-b border-black px-6 min-w-[200px] text-center pb-0.5">{String(userProfile.document)}</span>
                      </p>
                      
                      <h4 className="text-[22px] font-bold text-black uppercase tracking-wide my-1" style={{ fontFamily: 'Times New Roman, serif' }}>
                        ASISTIÓ AL
                      </h4>
                      
                      <h3 className={`${diplomadoTitleSizeClass(formatDiplomadoTitle(course.title))} font-bold text-black uppercase tracking-wide leading-snug px-16 my-1`} style={{ fontFamily: 'Times New Roman, serif' }}>
                        {formatDiplomadoTitle(course.title)}
                      </h3>
                      
                      <div className="text-[17px] text-black max-w-[900px] leading-relaxed space-y-1.5 pt-1 text-center" style={{ fontFamily: 'Times New Roman, serif' }}>
                        <p>
                          Modalidad virtual asincrónica a los <span className="inline-block border-b border-black px-4 min-w-[30px] text-center pb-0.5">{certDate.getDate()}</span> días del mes de <span className="inline-block border-b border-black px-4 min-w-[100px] text-center pb-0.5">{certDate.toLocaleString('es-CO', { month: 'long' })}</span> del año <span className="inline-block border-b border-black px-4 min-w-[50px] text-center pb-0.5">{certDate.getFullYear()}</span>.
                        </p>
                        <p>
                          Con una intensidad académica de <span className="font-bold">ochenta (80) horas</span>.
                        </p>
                        <p>
                          Registrado en el Libro de Actas N° <span className="inline-block border-b border-black px-6 min-w-[120px] text-center pb-0.5">2026-00001</span>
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
