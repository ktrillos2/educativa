import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Breadcrumb } from "@/components/breadcrumb"
import { EnrollmentDialog } from "@/components/enrollment-dialog"
import { EnrollButton } from "@/components/enroll-button"
import { CoursePdfButton } from "@/components/course-pdf-button"
import { CoursePayment } from "@/components/course-payment"
import { getSession } from "@/lib/auth"
import { isStaffOrVisitor } from "@/lib/roles"
import { createClient } from "@/utils/supabase/server"
import { formatPrice, toTitleCase } from "@/lib/format"
import {
    Clock,
    Users,
    Banknote,
    BookOpen,
    CheckCircle,
    ChevronRight,
    AlertCircle,
    Award
} from "@/components/ui/icons"
import Link from "next/link"
import * as motion from "framer-motion/client"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"

export const dynamic = "force-dynamic"
export const revalidate = 0

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://www.lideresdelmerito.com"

// ─── SEO Dinámico por Diplomado ──────────────────────────────────────────────
export async function generateMetadata(
  props: { params: Promise<{ id: string }> }
): Promise<Metadata> {
  const { id } = await props.params
  const courseId = decodeURIComponent(id)

  const { createClient } = await import("@/utils/supabase/server")
  const supabase = await createClient()

  const { data: course } = await supabase
    .from("courses")
    .select("title, description, category, image, price, duration, modules")
    .eq("id", courseId)
    .maybeSingle()

  if (!course) {
    return {
      title: "Diplomado no encontrado",
      description: "El diplomado que buscas no existe o ya no está disponible.",
    }
  }

  const title = `${course.title} | Diplomado Certificado`
  const description =
    course.description ||
    `Inscríbete en el diplomado "${course.title}". Formación a tu propio ritmo con certificado oficial. Duración: ${course.duration}. ${course.modules} módulos.`

  const ogImage = course.image && course.image.startsWith("/")
    ? `${BASE_URL}${course.image}`
    : course.image || `${BASE_URL}/images/og-default.png`

  return {
    title,
    description,
    keywords: [
      course.title,
      "diplomado certificado",
      course.category,
      "formación profesional",
      "Líderes del Mérito",
      "Colombia",
    ].filter(Boolean) as string[],
    alternates: {
      canonical: `${BASE_URL}/diplomados/${courseId}`,
    },
    openGraph: {
      type: "website",
      locale: "es_CO",
      url: `${BASE_URL}/diplomados/${courseId}`,
      title,
      description,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `Diplomado: ${course.title} – Líderes del Mérito`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  }
}
// ─────────────────────────────────────────────────────────────────────────────

export default async function DiplomadoDetailPage(props: { params: Promise<{ id: string }> }) {
    const params = await props.params
    const supabase = await createClient()
    const courseId = decodeURIComponent(params.id)

    // Buscar curso en Supabase
    const { data: course } = await supabase
        .from("courses")
        .select("*")
        .eq("id", courseId)
        .maybeSingle()

    if (!course) {
        notFound()
    }

    const session = await getSession()
    let isEnrolled = false
    let paymentVerified = false
    let isExpired = false
    let enrollmentDate: Date | null = null

    const { cookies } = await import("next/headers")
    const cookieStore = await cookies()
    const isMockPaid = cookieStore.get("mock_paid")?.value === "true"

    if (isMockPaid || isStaffOrVisitor(session?.role)) {
        isEnrolled = true
        paymentVerified = true
        enrollmentDate = new Date()
    } else if (session?.userId) {
        // Consultar inscripción en Supabase
        const { data: enrollment } = await supabase
            .from("enrollments")
            .select("payment_verified, created_at")
            .eq("user_id", session.userId)
            .eq("course_id", course.id)
            .limit(1)
            .maybeSingle()

        if (enrollment) {
            isEnrolled = true
            paymentVerified = Boolean(enrollment.payment_verified)
            if (enrollment.created_at) {
                enrollmentDate = new Date(enrollment.created_at)
                const oneMonthLater = new Date(enrollmentDate)
                oneMonthLater.setDate(oneMonthLater.getDate() + 30) // 1 mes (30 días) de límite
                if (new Date() > oneMonthLater) {
                    isExpired = true
                }
            }
        }
    }

    let completedModules = 0;
    if (session?.userId && isEnrolled) {
        // Consultar progreso en Supabase
        const { data: progressCheck } = await supabase
            .from("progress")
            .select("module_id")
            .eq("user_id", session.userId)
            .eq("course_id", course.id)
            .eq("completed", true)

        completedModules = progressCheck?.length || 0;
    }

    const isStaffView = isStaffOrVisitor(session?.role)
    const totalModules = course.modules || 1;
    const isEligibleForCert = totalModules > 0 && (completedModules / totalModules) >= 0.8;

    // Si ya completó los requisitos, no se le bloquea el acceso
    if (isEligibleForCert) {
        isExpired = false;
    }

    const modulePdfs: Record<string, boolean> = (course as any).module_pdfs || {}

    // Generate an array of modules based on course.modules length for visualization
    const courseModules = Array.from({ length: totalModules }).map((_, i) => {
        const ts = modulePdfs[`mod-${i + 1}`]
        const docName = ts && ts !== true ? `Modulo ${i + 1} - ${course.id} - ${ts}.pdf` : `Modulo ${i + 1} - ${course.id}.pdf`
        const examName = `Cuestionario Modulo ${i + 1} - ${course.id}.docx`
        const fileExists = Boolean(modulePdfs[`mod-${i + 1}`])

        return {
            id: `mod-${i + 1}`,
            title: `Módulo ${i + 1}`,
            docName,
            examName,
            fileExists
        }
    })

    return (
        <main className="flex-grow bg-muted/30 pt-24">
            {/* Premium Hero Banner */}
            <section className="relative overflow-hidden bg-primary pt-12 pb-20 text-white">
                <div className="absolute inset-0 z-0">
                    <div className="absolute inset-0 bg-[url('/images/pattern-light.svg')] opacity-10 mix-blend-overlay"></div>
                    <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/50 to-transparent"></div>
                </div>

                <div className="container relative z-10 mx-auto px-4">
                    <motion.div
                        initial={{ opacity: 0, y: -20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5 }}
                        className="mb-8"
                    >
                        <Breadcrumb items={[{ label: "Inicio", href: "/" }, { label: "Diplomados", href: "/diplomados" }, { label: course.title }]} />
                    </motion.div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 items-start mt-8">
                        <motion.div
                            initial={{ opacity: 0, x: -30 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.7, delay: 0.2 }}
                            className="lg:col-span-2 space-y-6"
                        >
                            <div className="inline-flex px-4 py-1.5 bg-secondary/20 border border-secondary/30 backdrop-blur-sm text-sm font-bold text-secondary tracking-wide uppercase">
                                {course.category}
                            </div>

                            <h1 className="text-4xl md:text-5xl lg:text-6xl font-extrabold leading-tight tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white to-white/70">
                                {toTitleCase(course.title)}
                            </h1>

                            <p className="text-lg md:text-xl text-white/80 max-w-2xl font-light leading-relaxed">
                                {course.description}
                            </p>

                            <div className="flex flex-wrap gap-4 pt-6">
                                {[
                                    { icon: Clock, text: course.duration, label: "Duración" },
                                    { icon: Users, text: (course.students && course.students !== "Autoestudio") ? course.students.replace("40 cupos", "50 cupos") : "50 cupos", label: "Modalidad" },
                                    { icon: BookOpen, text: `${course.modules} Módulos`, label: "Contenido" }
                                ].map((stat, i) => (
                                    <div key={i} className="flex items-center gap-3 bg-white/10 backdrop-blur-md px-5 py-3 border border-white/10">
                                        <div className="p-2 bg-secondary/20">
                                            <stat.icon className="w-5 h-5 text-secondary" />
                                        </div>
                                        <div>
                                            <p className="text-xs text-secondary font-semibold uppercase">{stat.label}</p>
                                            <p className="font-bold text-white leading-tight">{stat.text}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </motion.div>

                        {/* Floating Action Card */}
                        <motion.div
                            initial={{ opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.7, delay: 0.4 }}
                        >
                            <div className="bg-white/95 backdrop-blur-xl text-foreground p-8 shadow-2xl border border-white/20 sticky top-32">
                                {isEnrolled && paymentVerified ? (
                                    <div className="text-center space-y-6">
                                        <div className="w-20 h-20 bg-green-100 text-green-600 flex items-center justify-center mx-auto shadow-inner">
                                            <CheckCircle className="w-10 h-10" />
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-2xl mb-2 text-primary">¡Ya estás inscrito!</h3>
                                            <p className="text-muted-foreground text-sm">El acceso a este diplomado está activo en tu cuenta.</p>
                                        </div>
                                        <div className="flex items-start gap-3 p-4 bg-green-50 border border-green-200 text-green-800 text-left shadow-sm">
                                            <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                                            <span className="text-sm">Matrícula verificada. <strong>Tienes acceso total</strong> a la plataforma de estudios.</span>
                                        </div>

                                        <div className="space-y-3">
                                            {isExpired ? (
                                                <div className="p-4 bg-red-50 border border-red-200 text-red-800 text-left shadow-sm">
                                                    <p className="text-sm font-bold mb-2 text-red-600">Tiempo límite expirado (30 días)</p>
                                                    <p className="text-xs mb-4">No completaste el diplomado en el mes estipulado. Contáctate con el profesor para revisar tu caso.</p>
                                                    <a href="https://wa.me/573115232106?text=Hola,%20mi%20tiempo%20para%20terminar%20el%20diplomado%20expiró" target="_blank" rel="noreferrer" className="w-full inline-flex items-center justify-center gap-2 bg-green-500 text-white py-2 px-4 font-bold hover:bg-green-600 transition-colors shadow-sm rounded-none">
                                                        Contactar por WhatsApp
                                                    </a>
                                                </div>
                                            ) : (
                                                <a href="#programa" className="w-full inline-flex items-center justify-center gap-2 bg-primary/10 text-primary py-3 font-bold hover:bg-primary/20 transition-colors">
                                                    Ir al Programa <ChevronRight className="w-4 h-4" />
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex items-center justify-between mb-8 pb-6 border-b border-border/60">
                                            <div>
                                                <p className="text-sm font-bold text-muted-foreground uppercase tracking-wider mb-1">Valor del Programa</p>
                                                <span className="text-4xl font-extrabold text-primary">{formatPrice(course.price)}</span>
                                            </div>
                                        </div>

                                        <div className="space-y-4 mb-8">
                                            <div className="flex items-center justify-between bg-muted/50 p-4">
                                                <div className="flex items-center gap-3">
                                                    <div className="p-2 bg-primary/10"><Banknote className="w-4 h-4 text-primary" /></div>
                                                    <span className="text-sm font-medium">Modalidad</span>
                                                </div>
                                                <span className="font-bold">Autoestudio (30 días)</span>
                                            </div>
                                        </div>

                                        {session?.userId ? (
                                            <EnrollButton courseId={course.id} programName={course.title} price={course.price} />
                                        ) : (
                                            <EnrollmentDialog courseId={course.id} courseName={course.title} price={course.price} />
                                        )}

                                        <p className="text-xs text-center text-muted-foreground mt-4 flex items-center justify-center gap-1.5">
                                            <CheckCircle className="w-3.5 h-3.5 opacity-70" /> Proceso de matrícula seguro y en línea
                                        </p>
                                    </>
                                )}
                            </div>
                        </motion.div>
                    </div>
                </div>
            </section>

            {/* Programa Académico Section */}
            <section id="programa" className="py-[1cm] bg-white">
                <div className="container mx-auto px-4 max-w-7xl">
                    {(!isEnrolled || paymentVerified) && (
                        <>
                            <motion.div
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                className="mb-[1cm] text-center"
                            >
                                <h2 className="text-4xl font-extrabold text-primary mb-4">Formación Continua y Actualización Integral</h2>
                                <div className="h-1.5 w-20 bg-secondary mx-auto mb-4"></div>
                                <p className="text-muted-foreground text-lg mb-[1cm]">Estudia a tu propio ritmo. Tienes 30 días para completar el programa una vez te inscribas.</p>
                                
                                <CoursePdfButton type="diplomados" courseId={course.id} courseName={course.title} />
                            </motion.div>

                            <Accordion type="multiple" className="w-full space-y-[1cm]">
                                {/* Accordion Item: Módulos de Estudio */}
                                <AccordionItem value="modulos" className="border border-border/50 bg-white">
                                    <AccordionTrigger className="hover:no-underline py-4 px-6 bg-primary/5">
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-primary text-white shadow-lg shadow-primary/20">
                                                <BookOpen className="w-5 h-5" />
                                            </div>
                                            <h3 className="text-xl font-bold">Módulos de Estudio</h3>
                                        </div>
                                    </AccordionTrigger>
                                    <AccordionContent>
                                        <div className="space-y-4 pt-6 pb-2 px-6">
                                        {courseModules.map((mod, index) => (
                                            <div
                                                key={`mod-${mod.id}`}
                                                className="p-5 bg-muted/20 border border-border/50 hover:border-primary/30 transition-all group animate-fade-up"
                                                style={{ animationDelay: `${index * 50}ms` }}
                                            >
                                                <div className="flex justify-between items-start mb-2">
                                                    <span className="text-[10px] font-bold text-secondary uppercase tracking-widest">Unidad {index + 1}</span>
                                                    {mod.fileExists && isEnrolled && !isExpired && (
                                                        <span className="flex items-center gap-1 text-[10px] font-bold text-green-600 bg-green-50 px-2 py-0.5">
                                                            <CheckCircle className="w-3 h-3" /> PDF
                                                        </span>
                                                    )}
                                                </div>
                                                <h4 className="font-bold mb-3 group-hover:text-primary transition-colors">{mod.title}</h4>
                                                
                                                {isEnrolled && !isExpired ? (
                                                    <div className="flex flex-wrap items-center gap-3">
                                                        <Link 
                                                            href={`/estudiante/cursos/${course.id}`}
                                                            className="inline-flex items-center gap-2 text-xs font-bold text-primary hover:underline"
                                                        >
                                                            <BookOpen className="w-3 h-3" /> Ir al Aula Virtual
                                                        </Link>
                                                        {isStaffView && mod.fileExists && (
                                                            <Link
                                                                href={`/diplomados/${course.id}/vista/${mod.docName}`}
                                                                className="inline-flex items-center gap-1 text-xs font-bold text-secondary hover:underline"
                                                            >
                                                                Ver PDF del Módulo
                                                            </Link>
                                                        )}
                                                    </div>
                                                ) : isEnrolled && isExpired ? (
                                                    <p className="text-[10px] text-red-600 font-bold">Tiempo expirado</p>
                                                ) : !session ? (
                                                    <div className="text-[10px] text-muted-foreground space-y-1">
                                                        <p>
                                                            ¿Ya estás inscrito/a?{" "}
                                                            <Link href="/login" className="text-primary hover:underline font-bold">
                                                                Inicia sesión
                                                            </Link>
                                                        </p>
                                                        <p>
                                                            ¿No tienes cuenta?{" "}
                                                            <Link href="/register" className="text-secondary hover:underline font-bold">
                                                                Inscríbete aquí
                                                            </Link>
                                                        </p>
                                                    </div>
                                                ) : (
                                                    <p className="text-[10px] text-muted-foreground">Inscríbete para acceder</p>
                                                )}
                                            </div>
                                        ))}
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* Accordion Item: Cuestionarios */}
                                <AccordionItem value="examenes" className="border border-border/50 bg-white">
                                    <AccordionTrigger className="hover:no-underline py-4 px-6 bg-secondary/5">
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-secondary text-white shadow-lg shadow-secondary/20">
                                                <Award className="w-5 h-5" />
                                            </div>
                                            <h3 className="text-xl font-bold text-secondary-dark">EXÁMENES</h3>
                                        </div>
                                    </AccordionTrigger>
                                    <AccordionContent>
                                        <div className="space-y-4 pt-6 pb-2 px-6">
                                        {courseModules.map((mod, index) => (
                                            <div
                                                key={`ques-${mod.id}`}
                                                className="p-5 bg-secondary/5 border border-secondary/10 hover:border-secondary/30 transition-all group animate-fade-up"
                                                style={{ animationDelay: `${index * 50}ms` }}
                                            >
                                                <div className="flex justify-between items-start mb-2">
                                                    <span className="text-[10px] font-bold text-primary uppercase tracking-widest">Eval. {index + 1}</span>
                                                </div>
                                                <h4 className="font-bold mb-3 group-hover:text-secondary transition-colors">Test de Unidad</h4>
                                                
                                                {isEnrolled && !isExpired && paymentVerified ? (
                                                    <div className="flex flex-wrap items-center gap-3">
                                                        <Link 
                                                            href={`/estudiante/cursos/${course.id}`}
                                                            className="inline-flex items-center gap-2 text-xs font-bold text-secondary hover:underline"
                                                        >
                                                            <Award className="w-3 h-3" /> Ir al Aula Virtual
                                                        </Link>
                                                        {isStaffView && (
                                                            <Link
                                                                href={`/diplomados/${course.id}/exam/${mod.id}`}
                                                                className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                                                            >
                                                                Ver Evaluación
                                                            </Link>
                                                        )}
                                                    </div>
                                                ) : isEnrolled && !isExpired && !paymentVerified ? (
                                                    <p className="text-[10px] text-amber-600 font-bold">Pago requerido para acceder</p>
                                                ) : isEnrolled && isExpired ? (
                                                    <p className="text-[10px] text-red-600 font-bold">Tiempo expirado</p>
                                                ) : !session ? (
                                                    <div className="text-[10px] text-muted-foreground space-y-1">
                                                        <p>
                                                            ¿Ya estás inscrito/a?{" "}
                                                            <Link href="/login" className="text-primary hover:underline font-bold">
                                                                Inicia sesión
                                                            </Link>
                                                        </p>
                                                        <p>
                                                            ¿No tienes cuenta?{" "}
                                                            <Link href="/register" className="text-secondary hover:underline font-bold">
                                                                Inscríbete aquí
                                                            </Link>
                                                        </p>
                                                    </div>
                                                ) : (
                                                    <p className="text-[10px] text-muted-foreground">Disponible tras inscripción</p>
                                                )}
                                            </div>
                                        ))}
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* Accordion Item: Autoevaluación */}
                                <AccordionItem value="autoevaluacion" className="border border-border/50 bg-white">
                                    <AccordionTrigger className="hover:no-underline py-4 px-6 bg-yellow-500/5">
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-yellow-500 text-white shadow-lg shadow-yellow-500/20">
                                                <CheckCircle className="w-5 h-5" />
                                            </div>
                                            <h3 className="text-xl font-bold text-yellow-700">AUTOEVALUACIÓN</h3>
                                        </div>
                                    </AccordionTrigger>
                                    <AccordionContent>
                                        <div className="space-y-4 pt-6 pb-4 px-6 text-sm text-muted-foreground leading-relaxed">
                                            <p className="font-semibold text-foreground">
                                                Mide tu progreso y asimila los conocimientos (Información Hipotética)
                                            </p>
                                            <p>
                                                La autoevaluación es un proceso fundamental en tu aprendizaje. A través de este módulo, 
                                                podrás reflexionar sobre las competencias adquiridas durante el desarrollo del programa 
                                                e identificar áreas de mejora.
                                            </p>
                                            <ul className="list-disc pl-5 space-y-2 mt-2">
                                                <li>No tiene calificación numérica que afecte tu promedio.</li>
                                                <li>Te permite prepararte mejor para los exámenes finales.</li>
                                                <li>Incluye retroalimentación automática al finalizar.</li>
                                            </ul>
                                            <div className="mt-4 p-4 bg-muted/30 border border-border/50 rounded-md">
                                                <p className="text-xs font-medium">
                                                    * Esta sección estará disponible en tu aula virtual una vez inicies el programa y completes el primer módulo.
                                                </p>
                                            </div>
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>
                            </Accordion>

                            {/* Completion Section */}
                            {isEnrolled && paymentVerified && (isEligibleForCert || isStaffView) && (
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.95 }}
                                    whileInView={{ opacity: 1, scale: 1 }}
                                    viewport={{ once: true }}
                                    className="mt-20 text-center bg-primary/5 p-12 border border-primary/10"
                                >
                                    <div className="w-16 h-16 bg-primary/10 text-primary flex items-center justify-center mx-auto mb-6">
                                        <CheckCircle className="w-8 h-8" />
                                    </div>
                                    <h3 className="text-2xl font-bold mb-4">
                                      {isStaffView ? "Certificación (Vista de Revisión)" : "Certificación Disponible"}
                                    </h3>
                                    <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
                                      {isStaffView
                                        ? "En modo de revisión puedes visualizar la plantilla oficial del certificado y el acta académica de este diplomado."
                                        : "Has completado los requisitos de este diplomado. Ya puedes descargar tu certificado oficial y acta de finalización."}
                                    </p>
                                    <Link href={`/diplomados/${course.id}/certificado`} className="inline-flex items-center justify-center px-8 py-4 border border-transparent text-lg font-bold text-white bg-primary hover:bg-primary/90 shadow-xl hover:shadow-primary/30 transition-all hover:-translate-y-1">
                                        {isStaffView ? "Vista Previa del Certificado" : "Descargar Certificado"} <ChevronRight className="ml-2 w-5 h-5" />
                                    </Link>
                                </motion.div>
                            )}
                            {isEnrolled && paymentVerified && !isEligibleForCert && !isStaffView && !isExpired && (
                                <motion.div
                                    initial={{ opacity: 0, scale: 0.95 }}
                                    whileInView={{ opacity: 1, scale: 1 }}
                                    viewport={{ once: true }}
                                    className="mt-20 text-center bg-muted/30 p-10 border border-border"
                                >
                                    <div className="w-14 h-14 bg-muted text-muted-foreground flex items-center justify-center mx-auto mb-4">
                                        <Award className="w-6 h-6" />
                                    </div>
                                    <h3 className="text-xl font-bold mb-2">Certificación en Progreso</h3>
                                    <p className="text-muted-foreground text-sm max-w-lg mx-auto">
                                        Tu pago está verificado. Continúa estudiando y completa al menos 4 unidades (o el 80% del diplomado) para habilitar la descarga de tu certificado oficial.
                                    </p>
                                </motion.div>
                            )}
                        </>
                    )}
                </div>
            </section>
        </main>
    )
}
