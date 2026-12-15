"use client"

import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { VISITOR_READ_ONLY_ERROR } from "@/lib/roles"

interface VisitorReadOnlyGuardProps {
  enabled: boolean
  children: React.ReactNode
}

function isAllowedElement(el: Element | null): boolean {
  if (!el) return false
  if (el.closest('[data-visitor-allow="true"]')) return true
  if (el.closest('[role="tablist"]')) return true
  if (el.closest('[data-slot="accordion-trigger"]')) return true
  if (el.closest('[data-slot="dialog-close"]')) return true
  if (el.closest('[data-slot="dialog-trigger"]')) return true
  return false
}

function isButtonMutation(btn: HTMLButtonElement): boolean {
  if (btn.closest('[data-visitor-allow="true"]')) return false
  if (btn.hasAttribute("data-visitor-lock")) return true
  if (btn.closest('[data-visitor-lock-container="true"]')) {
    return !isAllowedElement(btn)
  }
  if (btn.type === "submit") return true
  const form = btn.closest("form")
  if (form && !form.hasAttribute("data-visitor-allow")) return true
  return false
}

function lockDomSubtree(root: ParentNode) {
  // 1. Bloquear todos los inputs, textareas y selects que no sean filtros de solo lectura
  const fields = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    "input, textarea, select"
  )
  fields.forEach((field) => {
    if (isAllowedElement(field)) return
    if (field.type === "hidden") return

    field.disabled = true
    if ("readOnly" in field) {
      field.readOnly = true
    }
    field.setAttribute("aria-disabled", "true")
    field.setAttribute("data-visitor-locked", "true")

    const parentLabel = field.closest("label")
    if (parentLabel && !isAllowedElement(parentLabel)) {
      parentLabel.setAttribute("data-visitor-locked", "true")
    }
  })

  // 2. Bloquear controles tipo radio/checkbox/switch personalizados (Radix UI)
  const customControls = root.querySelectorAll<HTMLElement>(
    '[role="radio"], [role="checkbox"], [role="switch"]'
  )
  customControls.forEach((ctrl) => {
    if (isAllowedElement(ctrl)) return
    ctrl.setAttribute("aria-disabled", "true")
    ctrl.setAttribute("data-visitor-locked", "true")
    ctrl.tabIndex = -1
    if (ctrl instanceof HTMLButtonElement) {
      ctrl.disabled = true
    }
  })

  // 3. Bloquear botones de mutación/envío
  const buttons = root.querySelectorAll<HTMLButtonElement>("button")
  buttons.forEach((btn) => {
    if (isAllowedElement(btn)) return
    if (isButtonMutation(btn)) {
      btn.disabled = true
      btn.setAttribute("aria-disabled", "true")
      btn.setAttribute("data-visitor-locked", "true")
    }
  })
}

/**
 * Bloquea visual e interactivamente la edición de campos y el envío de cambios
 * cuando la sesión activa pertenece a un visitante temporal (solo lectura),
 * manteniendo habilitada la navegación, pestañas, acordeones, PDFs y videos.
 */
export function VisitorReadOnlyGuard({ enabled, children }: VisitorReadOnlyGuardProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!enabled) return

    const syncLocks = () => {
      if (containerRef.current) {
        lockDomSubtree(containerRef.current)
      }
      // También bloquear formularios abiertos dentro de portales/modales (Radix Dialog)
      document.querySelectorAll('[role="dialog"]').forEach((dialog) => {
        lockDomSubtree(dialog)
      })
    }

    syncLocks()

    const observer = new MutationObserver(() => {
      syncLocks()
    })

    if (containerRef.current) {
      observer.observe(containerRef.current, { childList: true, subtree: true })
    }
    observer.observe(document.body, { childList: true, subtree: true })

    let lastToastAt = 0
    const notifyReadOnly = () => {
      const now = Date.now()
      if (now - lastToastAt > 2000) {
        lastToastAt = now
        toast.info(VISITOR_READ_ONLY_ERROR)
      }
    }

    const blockEvent = (e: Event) => {
      const target = e.target as Element | null
      if (!target) return
      if (isAllowedElement(target)) return

      const lockedEl = target.closest('[data-visitor-locked="true"]')
      if (lockedEl) {
        e.preventDefault()
        e.stopPropagation()
        if (e.type === "click") notifyReadOnly()
        return
      }

      if (e.type === "submit") {
        const form = target.closest("form")
        if (form && !form.hasAttribute("data-visitor-allow")) {
          e.preventDefault()
          e.stopPropagation()
          notifyReadOnly()
        }
      }
    }

    const events = ["submit", "beforeinput", "input", "change", "drop", "click"] as const
    events.forEach((evt) => document.addEventListener(evt, blockEvent, true))

    return () => {
      observer.disconnect()
      events.forEach((evt) => document.removeEventListener(evt, blockEvent, true))
    }
  }, [enabled])

  if (!enabled) {
    return <>{children}</>
  }

  return (
    <div ref={containerRef} data-visitor-readonly="true">
      <style>{`
        [data-visitor-locked="true"] {
          opacity: 0.65 !important;
          cursor: not-allowed !important;
        }
      `}</style>
      {children}
    </div>
  )
}
