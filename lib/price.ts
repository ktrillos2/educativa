/** Convierte el precio guardado del curso ("$1.150.000 COP", "1150000", 1150000) a pesos enteros. */
export function parseCoursePrice(price: unknown): number | null {
  if (typeof price === 'number') return Number.isFinite(price) && price > 0 ? Math.round(price) : null
  if (typeof price !== 'string') return null
  // Ignorar decimales tipo ",00" o ".00" al final antes de quitar separadores de miles
  const withoutDecimals = price.trim().replace(/[.,]\d{1,2}(?=\D*$)/, '')
  const digits = withoutDecimals.replace(/[^0-9]/g, '')
  if (!digits) return null
  const parsed = parseInt(digits, 10)
  return parsed > 0 ? parsed : null
}
