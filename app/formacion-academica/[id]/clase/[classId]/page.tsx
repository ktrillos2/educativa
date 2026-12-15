import { getSession } from "@/lib/auth"
import { isAdminRole, isStaffOrVisitor, isVisitorRole } from "@/lib/roles"
import { createClient } from "@/utils/supabase/server"
import { redirect } from "next/navigation"
import { LiveClassRoom } from "@/components/live-class-room"
import { Breadcrumb } from "@/components/breadcrumb"
import { CheckCircle, Video, Clock } from "lucide-react"
import { notFound } from "next/navigation"
import { ScreenRecorder } from "@/components/screen-recorder"
import Link from "next/link"

import { createAdminClient } from "@/utils/supabase/admin"

export default async function LiveClassPage(props: { params: Promise<{ id: string, classId: string }> }) {
  const params = await props.params
  const session = await getSession()
  
  if (!session) {
    redirect("/login")
  }

  const supabase = await createClient()
  const adminSupabase = createAdminClient()

  // Fetch class
  const { data: liveClass, error } = await adminSupabase
    .from("live_classes")
    .select("*")
    .eq("id", params.classId)
    .maybeSingle()

  console.log("Fetching live class:", params.classId, liveClass, error)

  if (!liveClass) notFound()

  // Fetch recording if finished
  let recordingUrl = null;
  if (liveClass.status === 'finished') {
    const { data: recording } = await supabase
      .from("class_recordings")
      .select("file_url")
      .eq("class_id", liveClass.id)
      .maybeSingle()
    if (recording?.file_url) {
      recordingUrl = recording.file_url;
    }
  }

  const isAdmin = isAdminRole(session.role)
  const isVisitor = isVisitorRole(session.role)
  const isStaffView = isStaffOrVisitor(session.role)

  // If not admin/visitor, verify enrollment and group
  if (!isStaffView) {
    const { data: enrollment } = await supabase
      .from("enrollments")
      .select("group_id")
      .eq("user_id", session.userId)
      .eq("course_id", params.id)
      .maybeSingle()
      
    if (!enrollment || enrollment.group_id !== liveClass.group_id) {
      return <div className="p-20 text-center text-red-600 font-bold">No tienes permiso para entrar a esta clase.</div>
    }

    // Check if they are trying to enter too early (more than 15 minutes before start)
    if (liveClass.scheduled_at && liveClass.status === 'scheduled') {
      const now = new Date();
      const scheduledAt = new Date(liveClass.scheduled_at);
      const fifteenMinsBefore = new Date(scheduledAt.getTime() - 15 * 60000);

      if (now < fifteenMinsBefore) {
        return (
          <div className="p-20 text-center flex flex-col items-center justify-center min-h-[60vh]">
            <div className="w-16 h-16 bg-blue-100 text-blue-600 flex items-center justify-center rounded-full mb-6">
              <Clock className="w-8 h-8" />
            </div>
            <h2 className="text-3xl font-bold mb-4">La sala aún no está abierta</h2>
            <p className="text-gray-600 mb-8 max-w-md">
              Esta clase está programada para las {scheduledAt.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}.
              Podrás ingresar a la sala a partir de las {fifteenMinsBefore.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}.
            </p>
            <Link 
              href={`/diplomados/${params.id}`}
              className="bg-primary text-white px-6 py-3 rounded-lg font-bold"
            >
              Volver al Diplomado
            </Link>
          </div>
        )
      }
    }
  }

  return (
    <main className="bg-muted/10 min-h-screen pt-24 pb-12">
      <div className="container mx-auto px-4 max-w-7xl">
        <div className="mb-4">
          <Breadcrumb items={[
            { label: "Inicio", href: "/" },
            { label: "Diplomados", href: "/diplomados" },
            { label: "Curso", href: `/diplomados/${params.id}` },
            { label: liveClass.title }
          ]} />
        </div>
        
        <div className="bg-white rounded-xl shadow-lg border border-border overflow-hidden">
          <div className="bg-primary px-6 py-4 flex justify-between items-center text-white">
            <div>
              <h1 className="text-xl font-bold">{liveClass.title}</h1>
              <p className="text-sm opacity-80">{liveClass.description || "Clase en vivo"}</p>
            </div>
            {isAdmin && (
              <span className="bg-white/20 text-white text-xs font-bold px-3 py-1 rounded-full border border-white/30">
                MODO PROFESOR
              </span>
            )}
            {isVisitor && (
              <span className="bg-amber-400/20 text-amber-100 text-xs font-bold px-3 py-1 rounded-full border border-amber-300/40">
                MODO VISITANTE (SOLO LECTURA)
              </span>
            )}
          </div>
          
          {/* LiveKit Room */}
          <div className="w-full relative bg-black">
            {liveClass.status === 'finished' ? (
              <div className="flex flex-col items-center justify-center h-[calc(100vh-100px)] text-center max-w-2xl mx-auto px-4">
                <div className="w-16 h-16 bg-green-100 text-green-600 flex items-center justify-center rounded-full mb-6">
                  <CheckCircle className="w-8 h-8" />
                </div>
                <h2 className="text-3xl font-bold mb-4 text-white">Clase Finalizada</h2>
                <p className="text-white/70 mb-8 text-lg">La sesión en vivo ha terminado. Puedes ver la grabación de la clase a continuación.</p>
                
                {recordingUrl ? (
                  <a 
                    href={recordingUrl} 
                    target="_blank" 
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 bg-primary text-white font-bold px-8 py-4 rounded-xl hover:bg-primary/90 transition-all hover:scale-105 shadow-xl shadow-primary/20"
                  >
                    <Video className="w-5 h-5" /> Ver Grabación de la Clase
                  </a>
                ) : (
                  <div className="p-4 bg-amber-500/20 text-amber-200 border border-amber-500/50 rounded-lg text-sm font-medium">
                    El profesor aún no ha subido el enlace de la grabación. Vuelve más tarde.
                  </div>
                )}
              </div>
            ) : isVisitor ? (
              <div className="flex flex-col items-center justify-center py-20 text-center max-w-2xl mx-auto px-6">
                <div className="w-16 h-16 bg-amber-100 text-amber-700 flex items-center justify-center rounded-full mb-6">
                  <Video className="w-8 h-8" />
                </div>
                <h2 className="text-2xl font-bold mb-3 text-white">Vista Previa de Sala en Vivo (Solo Lectura)</h2>
                <p className="text-white/75 mb-4 text-sm">
                  Esta clase está programada para transmisión en vivo mediante LiveKit. El rol de visitante temporal no puede conectarse ni transmitir audio/video en salas activas; una vez finalizada, podrás ver su grabación aquí.
                </p>
                <Link
                  href={`/estudiante/cursos/${params.id}`}
                  className="bg-primary text-white font-bold px-6 py-3 rounded-lg hover:bg-primary/90 transition-colors text-sm"
                >
                  Volver al Aula Virtual
                </Link>
              </div>
            ) : (
              <>
                {isAdmin && (
                  <ScreenRecorder classId={liveClass.id} courseId={params.id} />
                )}
                <LiveClassRoom 
                  roomName={liveClass.id} 
                  username={session.name || "Estudiante"}
                  courseId={params.id}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
