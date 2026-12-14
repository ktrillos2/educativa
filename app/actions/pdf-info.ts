"use server"

import { createAdminClient } from "@/utils/supabase/admin"
import { getSession } from "@/lib/auth"
import { isAdminRole, VISITOR_READ_ONLY_ERROR } from "@/lib/roles"
import { revalidatePath, unstable_noStore as noStore } from "next/cache"

/** Supabase Storage bucket configured for PDF files */
const BUCKET_NAME = "course-modules"

/**
 * Uploads a PDF file to Supabase Storage (course-modules bucket) and returns an accessible URL.
 */
async function uploadPdfToStorage(pdfFile: File, destinationPath: string): Promise<string> {
  const isPdf =
    pdfFile.type === "application/pdf" ||
    pdfFile.type.includes("pdf") ||
    pdfFile.name.toLowerCase().endsWith(".pdf")

  if (!isPdf) {
    throw new Error(`El archivo "${pdfFile.name}" debe ser un documento PDF (.pdf).`)
  }

  const maxSizeBytes = 20 * 1024 * 1024 // 20 MB
  if (pdfFile.size > maxSizeBytes) {
    throw new Error(`El PDF pesa ${(pdfFile.size / 1024 / 1024).toFixed(1)} MB. El límite máximo es 20 MB.`)
  }

  const arrayBuffer = await pdfFile.arrayBuffer()
  const supabase = createAdminClient()

  // Attempt upload with application/pdf first, fallback to octet-stream if bucket rules require
  let uploadResult = await supabase.storage
    .from(BUCKET_NAME)
    .upload(destinationPath, arrayBuffer, {
      contentType: "application/pdf",
      upsert: true,
    })

  if (uploadResult.error) {
    uploadResult = await supabase.storage
      .from(BUCKET_NAME)
      .upload(destinationPath, arrayBuffer, {
        contentType: "application/octet-stream",
        upsert: true,
      })
  }

  if (uploadResult.error) {
    console.error("Error al subir PDF a Supabase Storage:", uploadResult.error)
    throw new Error(`Error al subir el archivo PDF: ${uploadResult.error.message}`)
  }

  // Generate signed URL (valid for 10 years) to support both public & private buckets
  const { data: signedData } = await supabase.storage
    .from(BUCKET_NAME)
    .createSignedUrl(destinationPath, 60 * 60 * 24 * 365 * 10)

  if (signedData?.signedUrl) {
    return signedData.signedUrl
  }

  // Fallback to public URL if bucket is public
  const { data: publicData } = supabase.storage.from(BUCKET_NAME).getPublicUrl(destinationPath)
  return publicData.publicUrl
}

/**
 * Uploads a general info PDF (Diplomados or ETDH) and saves its URL in platform_settings.
 * Keys: "info_diplomados_pdf" | "info_etdh_pdf"
 */
export async function uploadGeneralInfoPdf(formData: FormData) {
  const session = await getSession()
  if (!session || !isAdminRole(session.role)) {
    return { error: VISITOR_READ_ONLY_ERROR }
  }
  const type = formData.get("type") as string // "diplomados" | "etdh"
  const pdfFile = formData.get("pdf_file") as File | null

  if (!pdfFile || pdfFile.size === 0) {
    return { error: "No se seleccionó ningún archivo PDF." }
  }

  try {
    const ts = Date.now()
    const filename = `info/general-${type}-${ts}.pdf`
    await uploadPdfToStorage(pdfFile, filename)

    const key = type === "etdh" ? "info_etdh_pdf" : "info_diplomados_pdf"
    const viewerUrl = `/api/file/${encodeURIComponent(`General - ${type} - ${ts}.pdf`)}`
    const supabase = createAdminClient()

    // Clean up older keys for this type
    const keysToClean = type === "etdh" 
      ? ["info_etdh_pdf", "info_etdh", "general_etdh_pdf", "info_etdh_url"] 
      : ["info_diplomados_pdf", "info_diplomados", "general_diplomados_pdf", "info_diplomados_url"]

    await supabase.from("platform_settings").delete().in("key", keysToClean)

    const { error: upsertError } = await supabase
      .from("platform_settings")
      .upsert(
        { key, value: viewerUrl, updated_at: new Date().toISOString() },
        { onConflict: "key" }
      )

    if (upsertError) {
      console.error("Error al guardar la URL del PDF:", upsertError)
      return { error: "Error de base de datos al registrar el PDF." }
    }

    revalidatePath("/diplomados", "page")
    revalidatePath("/diplomados", "layout")
    revalidatePath("/formacion-academica", "page")
    revalidatePath("/formacion-academica", "layout")
    revalidatePath("/admin/configuracion", "page")
    revalidatePath("/admin/configuracion", "layout")

    return { success: true, pdfUrl: viewerUrl }
  } catch (err: any) {
    console.error("Error al procesar PDF general:", err)
    return { error: err?.message || "Error al subir el archivo PDF." }
  }
}

/**
 * Uploads a course-specific info PDF and saves its URL in platform_settings.
 * Key: "course_pdf_{courseId}"
 */
export async function uploadCourseInfoPdf(formData: FormData) {
  const session = await getSession()
  if (!session || !isAdminRole(session.role)) {
    return { error: VISITOR_READ_ONLY_ERROR }
  }
  const courseId = formData.get("course_id") as string
  const pdfFile = formData.get("pdf_file") as File | null

  if (!courseId) {
    return { error: "Falta el identificador del curso." }
  }

  if (!pdfFile || pdfFile.size === 0) {
    return { error: "No se seleccionó ningún archivo PDF." }
  }

  const isPdf =
    pdfFile.type === "application/pdf" ||
    pdfFile.type.includes("pdf") ||
    pdfFile.name.toLowerCase().endsWith(".pdf")

  if (!isPdf) {
    return { error: `El archivo "${pdfFile.name}" debe ser un documento PDF (.pdf).` }
  }

  const maxSizeBytes = 40 * 1024 * 1024
  if (pdfFile.size > maxSizeBytes) {
    return { error: `El PDF pesa ${(pdfFile.size / 1024 / 1024).toFixed(1)} MB. El límite es 40 MB.` }
  }

  try {
    const arrayBuffer = await pdfFile.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    if (!buffer || buffer.length < 500) {
      return { error: "El archivo PDF está vacío o corrupto." }
    }

    const supabase = createAdminClient()
    const ts = Date.now()
    // URL a través del proxy API con timestamp para invalidar caché del navegador al subir nuevo PDF
    const viewerUrl = `/api/file/${encodeURIComponent(`Info - ${courseId} - ${ts}.pdf`)}`

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(destinationPath, buffer, {
        contentType: "application/pdf",
        upsert: true,
      })

    if (uploadError) {
      console.error("Error al subir PDF a Supabase Storage:", uploadError)
      return { error: `Error al subir el archivo PDF: ${uploadError.message}` }
    }

    const key = `course_pdf_${courseId}`
    const { error: upsertError } = await supabase
      .from("platform_settings")
      .upsert(
        { key, value: viewerUrl, updated_at: new Date().toISOString() },
        { onConflict: "key" }
      )

    if (upsertError) {
      console.error("Error al guardar la URL del PDF del curso:", upsertError)
      return { error: "Error de base de datos al guardar la información." }
    }

    revalidatePath("/diplomados")
    revalidatePath("/formacion-academica")
    revalidatePath(`/diplomados/${courseId}`)
    revalidatePath(`/formacion-academica/${courseId}`)
    revalidatePath("/admin/configuracion")

    return { success: true, pdfUrl: viewerUrl, courseId }
  } catch (err: any) {
    console.error("Error al subir PDF del curso:", err)
    return { error: err?.message || "Error al subir el archivo PDF." }
  }
}

/**
 * Retrieves the stored PDF URL for a given key from platform_settings.
 */
export async function getPdfUrl(key: string): Promise<string | null> {
  try {
    noStore()
    const supabase = createAdminClient()
    const { data, error } = await supabase
      .from("platform_settings")
      .select("value")
      .eq("key", key)
      .maybeSingle()

    if (error || !data?.value) {
      console.log(`[getPdfUrl] Key "${key}": No encontrado o error`, error)
      return null
    }

    const val = String(data.value).trim()
    console.log(`[getPdfUrl] Key "${key}": Encontrado -> ${val}`)
    if (
      val.startsWith("http://") ||
      val.startsWith("https://") ||
      val.startsWith("/") ||
      val.startsWith("data:")
    ) {
      return val
    }
    return null
  } catch (e) {
    console.error("Error al obtener URL de PDF:", e)
    return null
  }
}

/**
 * Backward compatibility helper for getting content or PDF URL.
 */
export async function getInfoContent(key: string): Promise<string | null> {
  return getPdfUrl(key)
}

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
}

/**
 * Deletes the course info PDF from platform_settings and storage.
 */
export async function deleteCourseInfoPdf(courseId: string) {
  const session = await getSession()
  if (!session || !isAdminRole(session.role)) {
    return { error: VISITOR_READ_ONLY_ERROR }
  }
  try {
    const supabase = createAdminClient()
    const slugId = slugify(courseId)
    
    const keysToDelete = [
      `course_pdf_${courseId}`,
      `course_info_${courseId}`,
      `course_pdf_${slugId}`,
      `course_info_${slugId}`,
    ]

    await supabase
      .from("platform_settings")
      .delete()
      .in("key", keysToDelete)

    try {
      await supabase.storage.from(BUCKET_NAME).remove([`${courseId}/info.pdf`])
    } catch (e) {}

    revalidatePath("/diplomados", "page")
    revalidatePath("/diplomados", "layout")
    revalidatePath("/formacion-academica", "page")
    revalidatePath("/formacion-academica", "layout")
    revalidatePath("/diplomados/[id]", "page")
    revalidatePath("/diplomados/[id]", "layout")
    revalidatePath("/formacion-academica/[id]", "page")
    revalidatePath("/formacion-academica/[id]", "layout")
    revalidatePath("/admin/configuracion", "page")
    revalidatePath("/admin/configuracion", "layout")
    revalidatePath(`/admin/cursos/${courseId}/editar`, "page")
    revalidatePath(`/admin/cursos/${courseId}/editar`, "layout")

    return { success: true, message: "PDF eliminado exitosamente." }
  } catch (err: any) {
    console.error("Error al eliminar PDF del curso:", err)
    return { error: err?.message || "Error al eliminar el documento PDF." }
  }
}

export async function deleteGeneralInfoPdf(type: "diplomados" | "etdh") {
  const session = await getSession()
  if (!session || !isAdminRole(session.role)) {
    return { error: VISITOR_READ_ONLY_ERROR }
  }
  try {
    const supabase = createAdminClient()
    const keysToDelete = type === "etdh" 
      ? ["info_etdh_pdf", "info_etdh", "general_etdh_pdf", "info_etdh_url"] 
      : ["info_diplomados_pdf", "info_diplomados", "general_diplomados_pdf", "info_diplomados_url"]

    // 1. Eliminar todas las entradas de configuraciones en la BD (incluyendo cualquier clave heredada)
    if (type === "etdh") {
      await supabase.from("platform_settings").delete().ilike("key", "%etdh%")
    } else {
      await supabase.from("platform_settings").delete().ilike("key", "%diplomado%")
    }

    // 2. Listar y eliminar todos los archivos físicos almacenados en info/ e info-pdfs/
    try {
      for (const folder of ["info", "info-pdfs"]) {
        const { data: files } = await supabase.storage.from(BUCKET_NAME).list(folder)
        if (files && files.length > 0) {
          const prefix = type === "etdh" ? "general-etdh" : "general-diplomados"
          const filesToRemove = files
            .filter(f => f.name.startsWith(prefix) || f.name.includes(type))
            .map(f => `${folder}/${f.name}`)

          if (filesToRemove.length > 0) {
            await supabase.storage.from(BUCKET_NAME).remove(filesToRemove)
          }
        }
      }
    } catch (e) {
      console.warn("No se pudieron limpiar archivos de storage:", e)
    }

    revalidatePath("/diplomados", "page")
    revalidatePath("/diplomados", "layout")
    revalidatePath("/formacion-academica", "page")
    revalidatePath("/formacion-academica", "layout")
    revalidatePath("/admin/configuracion", "page")
    revalidatePath("/admin/configuracion", "layout")

    return { success: true, message: "PDF general eliminado exitosamente." }
  } catch (err: any) {
    console.error("Error al eliminar PDF general:", err)
    return { error: err?.message || "Error al eliminar el documento PDF general." }
  }
}
