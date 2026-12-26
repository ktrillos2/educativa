/**
 * Configuración compartida de Openpay Colombia (solo servidor).
 * OPENPAY_SANDBOX='true' → sandbox; cualquier otro valor → producción.
 */
export { parseCoursePrice } from './price'

const SANDBOX_BASE_URL = 'https://sandbox-api.openpay.co'
const PRODUCTION_BASE_URL = 'https://api.openpay.co'

export interface OpenpayConfig {
  baseUrl: string
  merchantId: string
  authHeader: string
}

export function getOpenpayConfig(): OpenpayConfig | null {
  const merchantId = process.env.OPENPAY_MERCHANT_ID
  const privateKey = process.env.OPENPAY_PRIVATE_KEY

  if (!merchantId || !privateKey) return null

  return {
    baseUrl: process.env.OPENPAY_SANDBOX === 'true' ? SANDBOX_BASE_URL : PRODUCTION_BASE_URL,
    merchantId,
    authHeader: `Basic ${Buffer.from(`${privateKey}:`).toString('base64')}`,
  }
}

export interface OpenpayCharge {
  id: string
  status: string
  order_id?: string
  amount: number
}

/** Consulta un cargo directamente en Openpay para confirmar su estado real. */
export async function fetchOpenpayCharge(chargeId: string): Promise<OpenpayCharge | null> {
  const config = getOpenpayConfig()
  if (!config) return null

  const res = await fetch(`${config.baseUrl}/v1/${config.merchantId}/charges/${encodeURIComponent(chargeId)}`, {
    headers: { Authorization: config.authHeader },
    cache: 'no-store',
  })

  if (!res.ok) {
    console.error('Openpay: no se pudo consultar el cargo', chargeId, res.status)
    return null
  }

  return (await res.json()) as OpenpayCharge
}


type ConfirmResult =
  | { ok: true; userId: string; courseId: string }
  // retryable: el cargo aún no está completado o Openpay no respondió; puede confirmarse más tarde
  | { ok: false; status: number; error: string; retryable?: boolean }

/**
 * Confirma un cargo consultándolo directamente en Openpay y, si está completado y cubre el monto,
 * marca la orden como pagada y activa la inscripción. Lo usan el webhook y la página de regreso.
 * Si se pasa expectedUserId, la orden debe pertenecer a ese usuario.
 */
export async function confirmOpenpayCharge(
  supabase: any,
  chargeId: string,
  expectedUserId?: string
): Promise<ConfirmResult> {
  const charge = await fetchOpenpayCharge(chargeId)
  if (!charge || charge.status !== 'completed' || !charge.order_id) {
    console.error('Openpay: cargo no verificado', chargeId, charge?.status)
    return { ok: false, status: 400, error: 'Cargo no verificado', retryable: true }
  }

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select('id, user_id, course_id, amount, status')
    .eq('reference', charge.order_id)
    .maybeSingle()

  if (orderError) {
    console.error('Error consultando la orden:', charge.order_id, orderError)
    return { ok: false, status: 500, error: 'Error consultando la orden', retryable: true }
  }
  if (!order) {
    console.error('Order not found for reference:', charge.order_id)
    return { ok: false, status: 404, error: 'Order no encontrada' }
  }

  if (expectedUserId && String(order.user_id) !== String(expectedUserId)) {
    console.error('Openpay: la orden no pertenece al usuario', charge.order_id)
    return { ok: false, status: 403, error: 'Orden de otro usuario' }
  }

  if (Number(charge.amount) < Number(order.amount)) {
    console.error('Openpay: monto inferior al de la orden', charge.order_id, charge.amount, order.amount)
    return { ok: false, status: 400, error: 'Monto inválido' }
  }

  if (order.status !== 'PAID') {
    const { error: updateOrderError } = await supabase
      .from('orders')
      .update({ status: 'PAID', updated_at: new Date().toISOString() })
      .eq('id', order.id)

    if (updateOrderError) {
      console.error('Error updating order:', updateOrderError)
      return { ok: false, status: 500, error: 'Error actualizando orden', retryable: true }
    }
  }

  // La inscripción se crea/activa SOLO cuando Openpay confirma el pago.
  const enrollmentsOf = () =>
    supabase
      .from('enrollments')
      .select('id, group_id, created_at')
      .eq('user_id', order.user_id)
      .eq('course_id', order.course_id)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })

  const { data: existing } = await enrollmentsOf().limit(1)

  const { error: enrollmentError } = existing?.length
    ? await supabase
        .from('enrollments')
        .update({ payment_verified: true })
        .eq('user_id', order.user_id)
        .eq('course_id', order.course_id)
    : await supabase.from('enrollments').insert({
        user_id: order.user_id,
        course_id: order.course_id,
        payment_verified: true,
      })

  if (enrollmentError) {
    console.error('Error updating enrollment:', enrollmentError)
    return { ok: false, status: 500, error: 'Error actualizando matricula', retryable: true }
  }

  // El webhook y la página de regreso pueden confirmar el mismo pago a la vez y la tabla no tiene
  // restricción única (user_id, course_id), así que ambos podrían insertar. Solo se limpian las
  // copias que nacen de esa carrera: sin grupo y creadas hace menos de 10 minutos, conservando
  // siempre la más antigua. Nunca se tocan inscripciones previas (con grupo o certificado emitido).
  if (!existing?.length) {
    const { data: all } = await enrollmentsOf()
    if (all && all.length > 1) {
      const raceWindowStart = Date.now() - 10 * 60 * 1000
      const extraIds = all
        .slice(1)
        .filter((e: { group_id: string | null; created_at: string | null }) =>
          !e.group_id && e.created_at && new Date(e.created_at).getTime() >= raceWindowStart
        )
        .map((e: { id: string }) => e.id)
      if (extraIds.length) {
        const { error: dedupeError } = await supabase.from('enrollments').delete().in('id', extraIds)
        if (dedupeError) console.error('No se pudieron eliminar inscripciones duplicadas:', dedupeError)
      }
    }
  }

  return { ok: true, userId: order.user_id, courseId: order.course_id }
}
