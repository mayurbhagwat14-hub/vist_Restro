/**
 * Adds "keyboard-open" to <body> while the phone's keyboard covers part of the screen, so
 * bottom bars (.hide-on-keyboard: Place Order, bottom nav...) do not sit on top of it.
 *
 * Only a real loss of height counts. A focused text box is not enough: many phones keep the
 * focus after the keyboard is closed, and the bar (with the Place Order button) stayed hidden.
 * If a phone reports no height change, the bars simply stay visible.
 */
const MIN_KEYBOARD_PX = 150
const TEXT_INPUT_TYPES = ["text", "password", "email", "number", "search", "tel", "url"]

const isTextInputFocused = () => {
  const el = document.activeElement
  const tag = el?.tagName?.toLowerCase()
  return tag === "textarea" || (tag === "input" && TEXT_INPUT_TYPES.includes((el.type || "text").toLowerCase()))
}

export function setupKeyboardDetection() {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {}

  const viewport = window.visualViewport
  // Multiplying by the scale keeps a zoomed-in page from looking like an open keyboard.
  const getHeight = () => (viewport ? viewport.height * viewport.scale : window.innerHeight)

  let width = window.innerWidth
  let fullHeight = getHeight()

  const update = () => {
    const height = getHeight()
    if (window.innerWidth !== width) {
      // Rotated or resized: the old full height no longer applies.
      width = window.innerWidth
      fullHeight = height
    }
    fullHeight = Math.max(fullHeight, height)
    const isOpen = isTextInputFocused() && fullHeight - height > MIN_KEYBOARD_PX
    document.body.classList.toggle("keyboard-open", isOpen)
  }

  // The focus and the height settle a moment after these events.
  let timer
  const updateSoon = () => {
    clearTimeout(timer)
    timer = setTimeout(update, 200)
  }

  const resizeTarget = viewport || window
  resizeTarget.addEventListener("resize", update)
  // Also catches a text box that was removed from the page while focused (no focusout then).
  const settleEvents = ["focusin", "focusout", "touchend"]
  settleEvents.forEach((name) => document.addEventListener(name, updateSoon, { passive: true }))

  return () => {
    clearTimeout(timer)
    resizeTarget.removeEventListener("resize", update)
    settleEvents.forEach((name) => document.removeEventListener(name, updateSoon))
    document.body.classList.remove("keyboard-open")
  }
}
