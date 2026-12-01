import type { Metadata } from "next"
import { DiplomadosList } from "@/components/diplomados-list"
import { Breadcrumb } from "@/components/breadcrumb"
import { GraduationCap } from "@/components/ui/icons"
import Image from "next/image"
import { createAdminClient } from "@/utils/supabase/admin"
import { getSettings } from "@/app/actions/settings"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { ProgramInfoDialog } from "@/components/program-info-dialog"

export const dynamic = "force-dynamic"
export const revalidate = 0

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://www.lideresdelmerito.com"

export const metadata: Metadata = {
  title: "Diplomados Certificados | Formación Profesional Continua",
  description:
    "Explora nuestra oferta de diplomados certificados en gestión pública, finanzas y más. Estudia a tu propio ritmo con aval del Ministerio de Educación Nacional. Inscripciones abiertas.",
  keywords: [
    "diplomados certificados",
    "formación continua",
    "gestión pública",
    "sector público Colombia",
    "educación continua",
    "diplomado en línea",
    "Líderes del Mérito",
  ],
  alternates: {
    canonical: `${BASE_URL}/diplomados`,
  },
  openGraph: {
    type: "website",
    locale: "es_CO",
    url: `${BASE_URL}/diplomados`,
    title: "Diplomados Certificados | Líderes del Mérito",
    description:
      "Explora nuestra oferta de diplomados certificados. Estudia a tu propio ritmo con aval del Ministerio de Educación Nacional.",
    images: [
      {
        url: "/images/og-diplomados.png",
        width: 1200,
        height: 630,
        alt: "Catálogo de Diplomados – Líderes del Mérito",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Diplomados Certificados | Líderes del Mérito",
    description:
      "Diplomados en gestión pública, finanzas y más. Inscripciones abiertas.",
    images: ["/images/og-diplomados.png"],
  },
}

export default async function DiplomadosPage() {
  const supabaseAdmin = createAdminClient()
  
  const { data: rawCourses, error: coursesError } = await supabaseAdmin
    .from("courses")
    .select("*")
    .order("created_at", { ascending: true })

  if (coursesError) {
    console.error("Error fetching courses for diplomados:", coursesError)
  }

  // Si hay cursos en la base de datos, usamos los cursos reales
  const coursesData = (rawCourses && rawCourses.length > 0)
    ? rawCourses.filter((course) => course.type !== "etdh" || rawCourses.length === 1)
    : []

  let initialCourses = await Promise.all((coursesData || []).map(async (course) => {
    const { count: enrolledCount } = await supabaseAdmin
        .from("enrollments")
        .select("*", { count: "exact", head: true })
        .eq("course_id", course.id)

    return {
      id: String(course.id),
      title: course.title || "Diplomado en Gestión del Presupuesto Público",
      description: course.description || "Capacitación integral sobre la planeación, programación y ejecución del presupuesto en el sector público.",
      duration: course.duration || "80 horas",
      students: (course.students && course.students !== "Autoestudio") ? course.students.replace("40 cupos", "50 cupos") : "50 cupos",
      badge: course.badge || null,
      category: course.category || "Gestión",
      image: course.image || "/finance-budget-accounting-professional-calculator.jpg",
      price: course.price || "$1.150.000 COP",
      startDate: course.start_date || "Inscripciones Abiertas",
      modules: course.modules || 4,
      minStudents: course.min_students ?? 5,
      enrolledCount: enrolledCount ?? 0,
    }
  }))

  // Solo usamos el fallback si la BD está completamente vacía (0 registros en la tabla courses)
  if ((!rawCourses || rawCourses.length === 0) && initialCourses.length === 0) {
    initialCourses = [
      {
        id: '9',
        title: 'Diplomado en Gestión del Presupuesto Público',
        description: 'Capacitación integral sobre la planeación, programación y ejecución del presupuesto en el sector público.',
        category: 'Gestión',
        price: '$1.150.000 COP',
        duration: '80 horas',
        students: 'Autoestudio',
        badge: 'Certificado',
        image: '/finance-budget-accounting-professional-calculator.jpg',
        startDate: 'Inscripciones Abiertas',
        modules: 4,
        minStudents: 5,
        enrolledCount: 0
      }
    ]
  }

  const uniqueCategories = [
    "Todos",
    ...Array.from(new Set(initialCourses.map((c) => c.category).filter((cat): cat is string => Boolean(cat)))),
  ]

  let promoVideos = [
    { url: "", title: "" },
    { url: "", title: "" },
    { url: "", title: "" },
  ]
  try {
    const data = await getSettings("promo_videos")
    if (data && Array.isArray(data) && data.length > 0) {
      promoVideos = data
    }
  } catch (error) {
    console.error("Error fetching promo videos", error)
  }

  return (
    <main className="flex-grow">

      {/* Hero Section */}
      <section className="pt-[calc(6rem+1cm)] pb-[1cm] min-h-[100dvh] flex flex-col bg-primary relative overflow-hidden">
        <div className="absolute inset-0 opacity-5">
          <div
            className="absolute top-0 left-0 w-full h-full"
            style={{
              backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fillRule='evenodd'%3E%3Cg fill='%23ffffff' fillOpacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
            }}
          />
        </div>
        <div className="container mx-auto px-4 relative h-full flex flex-col justify-between flex-grow">
          <div>
            <Breadcrumb items={[{ label: "Inicio", href: "/" }, { label: "Diplomados" }]} />

            <div className="flex flex-col lg:flex-row items-start justify-between gap-8 w-full mt-6">
              <div className="max-w-3xl w-full">
                <div className="flex items-center gap-3 mb-4">
                  <div className="p-2.5 bg-white/10 rounded-none border border-white/20">
                    <GraduationCap className="h-6 w-6 text-secondary" />
                  </div>
                  <Image
                    src="/merito.svg"
                    alt="Líderes del Mérito"
                    width={162}
                    height={40}
                    className="h-8 md:h-10 w-auto object-contain"
                  />
                </div>
                
                <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-white mb-4 tracking-tight">Diplomados</h1>
                <p className="text-white/80 text-lg">
                  Para actualizar conocimientos, fortalecer tu hoja de vida y aportar formación complementaria en procesos donde sea valorada dentro de los antecedentes.
                </p>
                <p className="mt-4 text-white/80 text-[11px] md:text-xs leading-tight pl-3 py-1 border-l-2 border-secondary inline-block max-w-3xl">
                  Nuestra oferta de diplomados se desarrolla conforme al artículo 2.6.6.8 del Decreto 1075 de 2015, expedido por el Ministerio de Educación Nacional.
                </p>
              </div>

              <div className="w-full lg:w-[420px] flex-shrink-0 mt-4 lg:mt-[67px] flex justify-end">
                <Dialog>
                  <DialogTrigger className="w-full text-left px-4 py-3 bg-yellow-500/20 hover:bg-yellow-500/30 transition-colors border-l-4 border-yellow-400 backdrop-blur-xl shadow-lg outline-none rounded-none cursor-pointer">
                    <strong className="text-yellow-300 text-sm block">Información Legal Importante</strong>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl bg-foreground text-background border-yellow-500/30 rounded-none shadow-2xl">
                    <DialogHeader>
                      <DialogTitle className="text-yellow-400 text-xl font-bold">Información Legal Importante</DialogTitle>
                    </DialogHeader>
                    <div className="mt-4 text-sm leading-relaxed max-h-[70vh] overflow-y-auto pr-2 custom-scrollbar">
                      <p className="mb-4">
                        Al inscribirse en nuestros diplomados, el estudiante acepta los términos y condiciones de la institución. 
                        Todos nuestros programas cumplen con las normativas vigentes del Ministerio de Educación Nacional y están sujetos 
                        a las regulaciones de la Secretaría de Educación correspondiente. La institución se reserva el derecho de 
                        modificar las fechas de inicio, los contenidos curriculares y el cuerpo docente según sea necesario para 
                        garantizar la excelencia académica. Las certificaciones emitidas son de asistencia y participación, 
                        salvo que se indique explícitamente lo contrario para programas formales.
                      </p>
                      <p>
                        El presente documento constituye el acuerdo integral entre el estudiante y la institución. 
                        Cualquier modificación a estos términos deberá realizarse por escrito y contar con la aprobación de la dirección académica. 
                        Para información más detallada sobre las políticas de reembolso, retiro voluntario o cancelación de matrícula, 
                        por favor consulte nuestro Manual de Convivencia y Reglamento Estudiantil vigente. 
                        El uso de la plataforma educativa virtual y sus recursos asociados implica la aceptación total de nuestras políticas de privacidad y uso de datos.
                      </p>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
            </div>
          </div>
          {/* 4 Imágenes en fila al estilo brutalista */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mt-8 w-full">
            <div className="relative h-48 md:h-56 lg:h-64 w-full border-2 border-white/20 shadow-[4px_4px_0_0_rgba(255,255,255,0.1)]">
              <Image src="/images/diplomado-1.webp" fill className="object-cover" alt="Formación 1" />
            </div>
            <div className="relative h-48 md:h-56 lg:h-64 w-full border-2 border-white/20 shadow-[4px_4px_0_0_rgba(255,255,255,0.1)]">
              <Image src="/images/diplomado-2.webp" fill className="object-cover" alt="Formación 2" />
            </div>
            <div className="hidden sm:block relative h-48 md:h-56 lg:h-64 w-full border-2 border-white/20 shadow-[4px_4px_0_0_rgba(255,255,255,0.1)]">
              <Image src="/images/diplomado-3.webp" fill className="object-cover" alt="Formación 3" />
            </div>
            <div className="hidden sm:block relative h-48 md:h-56 lg:h-64 w-full border-2 border-white/20 shadow-[4px_4px_0_0_rgba(255,255,255,0.1)]">
              <Image src="/images/diplomado-4.webp" fill className="object-cover" alt="Formación 4" />
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 mt-8 relative z-20">
        <ProgramInfoDialog type="diplomados" />
      </div>

      <DiplomadosList initialCourses={initialCourses} initialCategories={uniqueCategories} />

      {/* Sección de Videos Motivacionales */}
      <section className="py-8 bg-muted/30 border-t border-border/50 mt-4">
        <div className="container mx-auto px-4">
          <div className="text-center mb-6">
            <h2 className="text-3xl font-bold text-[oklch(0.25_0.10_145)] mb-2">¿Por qué estudiar un Diplomado con nosotros?</h2>
            <p className="text-[oklch(0.55_0.04_145)] max-w-2xl mx-auto">
              Conoce la experiencia de nuestros estudiantes y descubre cómo nuestros programas han impulsado sus carreras profesionales.
            </p>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {promoVideos.map((video: any, index: number) => {
              if (!video.url) {
                return (
                  <div key={index} className="bg-white p-4 rounded-xl shadow-sm border border-[oklch(0.88_0.04_145)] flex flex-col group hover:shadow-md transition-shadow w-full max-w-xs mx-auto">
                    <div className="aspect-[9/16] bg-gradient-to-br from-[oklch(0.97_0.03_145)] to-[oklch(0.93_0.06_145)] rounded-lg overflow-hidden relative flex items-center justify-center">
                      {/* Insignia de diploma decorativa */}
                      <div className="flex flex-col items-center gap-3 select-none">
                        <div className="relative">
                          {/* Círculo exterior con borde dorado */}
                          <div className="w-20 h-20 rounded-full bg-[oklch(0.30_0.10_145)] flex items-center justify-center shadow-lg ring-4 ring-[oklch(0.80_0.14_80)] ring-offset-2 ring-offset-[oklch(0.95_0.04_145)]">
                            {/* Diploma SVG */}
                            <svg className="w-10 h-10 text-[oklch(0.90_0.14_80)]" fill="currentColor" viewBox="0 0 24 24">
                              <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5l-9-4zm-1 14l-3-3 1.41-1.41L11 12.17l4.59-4.58L17 9l-6 6z"/>
                            </svg>
                          </div>
                          {/* Estrella decorativa superior */}
                          <div className="absolute -top-1 -right-1 w-5 h-5 bg-[oklch(0.80_0.14_80)] rounded-full flex items-center justify-center shadow">
                            <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 24 24">
                              <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/>
                            </svg>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              }

              return (
                <div key={index} className="bg-white p-4 rounded-xl shadow-sm border border-[oklch(0.88_0.04_145)] flex flex-col group hover:shadow-md transition-shadow w-full max-w-xs mx-auto">
                  {/* Formato vertical 9:16; object-contain evita recortes si el video tiene otra proporción */}
                  <div className="aspect-[9/16] bg-black rounded-lg overflow-hidden relative">
                    <video
                      src={video.url}
                      controls
                      playsInline
                      preload="metadata"
                      className="absolute inset-0 w-full h-full object-contain"
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>
    </main>
  )
}
