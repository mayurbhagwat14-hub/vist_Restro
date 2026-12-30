import { useEffect } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import confetti from "canvas-confetti"

const AUTO_CLOSE_MS = 3500
const COLORS = ["#5C381E", "#C5A059", "#22c55e", "#f59e0b", "#ec4899", "#3b82f6"]

const shoot = (opts) =>
  confetti({ zIndex: 10031, colors: COLORS, disableForReducedMotion: true, ...opts })

// Party-popper shots from both bottom corners, then a burst behind the card
const firePoppers = () => {
  const cannons = (particleCount, startVelocity) => {
    shoot({ particleCount, startVelocity, angle: 60, spread: 60, origin: { x: 0, y: 0.95 } })
    shoot({ particleCount, startVelocity, angle: 120, spread: 60, origin: { x: 1, y: 0.95 } })
  }
  return [
    setTimeout(() => cannons(90, 65), 150),
    setTimeout(() => shoot({ particleCount: 80, spread: 110, startVelocity: 40, origin: { y: 0.4 } }), 500),
    setTimeout(() => cannons(60, 55), 950),
  ]
}

/**
 * Full-screen celebration shown when a coupon is applied.
 * @param {{ code: string, message: string } | null} celebration - null hides the popup
 * @param {Function} onClose - must be a stable reference (it is an effect dependency)
 */
export default function CouponCelebration({ celebration, onClose }) {
  useEffect(() => {
    if (!celebration) return
    const timers = [...firePoppers(), setTimeout(onClose, AUTO_CLOSE_MS)]
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => {
      timers.forEach(clearTimeout)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [celebration, onClose])

  if (typeof document === "undefined") return null

  return createPortal(
    <AnimatePresence>
      {celebration && (
        <motion.div
          className="fixed inset-0 z-[10030] flex items-center justify-center bg-black/70 backdrop-blur-sm px-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Offer applied"
        >
          <motion.div
            className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#FFF8EE] to-white dark:from-[#2a1c10] dark:to-[#1a1a1a] shadow-2xl px-6 py-8 text-center"
            initial={{ scale: 0.5, y: 60 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.85, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 17 }}
            onClick={(e) => e.stopPropagation()}
          >
            <motion.div
              className="text-7xl leading-none mb-5"
              initial={{ scale: 0, rotate: -40 }}
              animate={{ scale: [0, 1.3, 1], rotate: [-40, 15, 0] }}
              transition={{ duration: 0.6, delay: 0.1 }}
              aria-hidden="true"
            >
              {"\u{1F389}"}
            </motion.div>
            <p className="inline-block max-w-full break-words rounded-lg border-2 border-dashed border-[#C5A059] px-3 py-1 text-sm font-bold text-[#5C381E] dark:text-[#E8C27A]">
              '{celebration.code}' applied
            </p>
            <h3 className="mt-4 text-3xl font-extrabold text-[#5C381E] dark:text-[#E8C27A]">
              {celebration.message}
            </h3>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">Enjoy your order!</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full rounded-xl bg-[#5C381E] hover:bg-[#482A14] py-3 font-semibold text-white"
            >
              Yay! Thanks
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
