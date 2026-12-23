import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { confirmOpenpayCharge } from '@/lib/openpay'

interface OpenpayWebhookBody {
  type?: string
  verification_code?: string
  transaction?: { id?: string; order_id?: string }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as OpenpayWebhookBody

    // Openpay envía este evento al registrar el webhook en el dashboard.
    // El código aparece en los logs de Vercel y debe pegarse en el dashboard de Openpay.
    if (body.type === 'verification') {
      console.log('Openpay webhook verification_code:', body.verification_code)
      return NextResponse.json({ success: true })
    }

    if (body.type !== 'charge.succeeded') {
      return NextResponse.json({ success: true, message: 'Evento recibido pero no procesado' })
    }

    const chargeId = body.transaction?.id
    if (!chargeId) {
      return NextResponse.json({ error: 'Payload inválido' }, { status: 400 })
    }

    // No confiamos en el payload: confirmamos el cargo directamente con Openpay.
    // Webhook sin sesión de usuario → cliente admin (bypassa RLS, solo servidor).
    const result = await confirmOpenpayCharge(createAdminClient(), chargeId)
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({ success: true, message: 'Pago procesado y verificado con éxito' })
  } catch (error) {
    console.error('Openpay Webhook Error:', error)
    return NextResponse.json({ error: 'Error procesando el webhook' }, { status: 500 })
  }
}
