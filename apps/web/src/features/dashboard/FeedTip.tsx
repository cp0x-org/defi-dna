import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { Link } from 'react-router-dom'

const OPEN_DELAY_MS = 200
const CLOSE_DELAY_MS = 120

/**
 * Shared hover tip chrome for feed columns (header icons and reading dots).
 * Positioning and look only — callers supply the tip body.
 */
export const FeedTip = ({
  label,
  tip,
  children,
  triggerClassName = '',
  onTriggerClick,
  /** When set, the trigger navigates here (reading dots); otherwise it is a button. */
  to,
  /** Prefer above or below the trigger; flip only when that side does not fit. */
  placement = 'below',
  /** Keep the preferred side even when it runs off the viewport. */
  allowFlip = true,
}: {
  label: string
  tip: ReactNode | ((close: () => void) => ReactNode)
  children: ReactNode
  triggerClassName?: string
  onTriggerClick?: (event: MouseEvent<HTMLElement>) => void
  to?: string
  placement?: 'above' | 'below'
  allowFlip?: boolean
}) => {
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' })
  const rootRef = useRef<HTMLSpanElement>(null)
  const popoverRef = useRef<HTMLSpanElement>(null)
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tipId = useId()

  const clearTimers = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current)
      openTimer.current = null
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }, [])

  const showSoon = useCallback(() => {
    clearTimers()
    openTimer.current = setTimeout(() => setOpen(true), OPEN_DELAY_MS)
  }, [clearTimers])

  const hideSoon = useCallback(() => {
    clearTimers()
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS)
  }, [clearTimers])

  const hideNow = useCallback(() => {
    clearTimers()
    setOpen(false)
  }, [clearTimers])

  useEffect(() => clearTimers, [clearTimers])

  useLayoutEffect(() => {
    if (!open) {
      setStyle({ visibility: 'hidden' })
      return
    }
    const place = () => {
      const trigger = rootRef.current
      const popover = popoverRef.current
      if (!trigger || !popover) return
      const rect = trigger.getBoundingClientRect()
      // Size from the laid-out panel (max-content), not a fixed width guess.
      const width = popover.offsetWidth
      const height = popover.offsetHeight
      const above = rect.top - height - 8
      const below = rect.bottom + 8
      const fitsAbove = above >= 16
      const fitsBelow = below + height + 16 <= window.innerHeight
      const top = !allowFlip
        ? placement === 'above'
          ? above
          : below
        : placement === 'above'
          ? fitsAbove
            ? above
            : fitsBelow
              ? below
              : Math.max(16, above)
          : fitsBelow
            ? below
            : fitsAbove
              ? above
              : Math.max(16, below)
      setStyle({
        visibility: 'visible',
        left: Math.max(
          16,
          Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 16),
        ),
        top,
      })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, placement, allowFlip])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hideNow()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, hideNow])

  return (
    <span
      className="feed-tip"
      ref={rootRef}
      onMouseEnter={showSoon}
      onMouseLeave={hideSoon}
      onFocus={showSoon}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) hideNow()
      }}
      onClick={(event) => event.stopPropagation()}
    >
      {to ? (
        <Link
          to={to}
          className={triggerClassName}
          aria-label={label}
          aria-expanded={open}
          aria-controls={open ? tipId : undefined}
          onClick={onTriggerClick}
        >
          {children}
        </Link>
      ) : (
        <button
          type="button"
          className={triggerClassName}
          aria-label={label}
          aria-expanded={open}
          aria-controls={open ? tipId : undefined}
          onClick={onTriggerClick}
        >
          {children}
        </button>
      )}
      {open ? (
        <span
          className="feed-tip-panel"
          id={tipId}
          role="dialog"
          aria-label={label}
          ref={popoverRef}
          style={style}
          onMouseEnter={showSoon}
          onMouseLeave={hideSoon}
        >
          {typeof tip === 'function' ? tip(hideNow) : tip}
        </span>
      ) : null}
    </span>
  )
}
