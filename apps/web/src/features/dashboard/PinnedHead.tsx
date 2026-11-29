import { useEffect, useRef, type ComponentProps, type RefObject } from 'react'
import { MatrixHead } from './MatrixHead.tsx'

/**
 * A copy of the column names that takes over below the site header once the
 * table's own header has scrolled away. `position: sticky` cannot do this: the
 * table scrolls sideways inside its wrapper, so the wrapper would be the
 * sticky scrollport, not the window. The copy is a fixed block that follows
 * the real header's column widths and the wrapper's sideways scroll.
 *
 * It is a picture of the real header: hidden from assistive technology and
 * skipped by the keyboard, which keep the one real header. The mouse can
 * still sort and open definitions from it.
 */
export const PinnedHead = ({
  scroller,
  ...head
}: ComponentProps<typeof MatrixHead> & {
  /** The wrapper that holds the real table and scrolls it sideways. */
  scroller: RefObject<HTMLDivElement>
}) => {
  const block = useRef<HTMLDivElement>(null)
  const copy = useRef<HTMLTableElement>(null)

  useEffect(() => {
    const host = scroller.current
    const pinned = block.current
    const mirror = copy.current
    if (!host || !pinned || !mirror) return

    const siteHeader = document.querySelector('.site-header')
    let frame = 0

    const place = () => {
      frame = 0
      const table = host.querySelector('table')
      const source = table?.querySelector('thead')
      if (!table || !source) return

      // One pixel under the site header, so no row shows through between them.
      const top = (siteHeader?.getBoundingClientRect().bottom ?? 0) - 1
      const headBox = source.getBoundingClientRect()
      const show = headBox.top < top && table.getBoundingClientRect().bottom > top + headBox.height
      pinned.style.display = show ? 'block' : 'none'
      if (!show) return

      pinned.style.top = `${top}px`
      pinned.style.left = `${host.getBoundingClientRect().left}px`
      pinned.style.width = `${host.clientWidth}px`
      mirror.style.width = `${table.offsetWidth}px`
      const widths = [...source.querySelectorAll('th')].map(
        (th) => th.getBoundingClientRect().width,
      )
      mirror.querySelectorAll('th').forEach((th, k) => {
        th.style.width = `${widths[k] ?? 0}px`
      })
      pinned.scrollLeft = host.scrollLeft
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }

    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    host.addEventListener('scroll', schedule, { passive: true })
    const resizing = new ResizeObserver(schedule)
    resizing.observe(host)
    const table = host.querySelector('table')
    if (table) resizing.observe(table)
    schedule()

    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      host.removeEventListener('scroll', schedule)
      resizing.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [scroller])

  // Every render may bring new controls (sort buttons, feed icons): keep them out of the tab order.
  useEffect(() => {
    block.current
      ?.querySelectorAll('button, a')
      .forEach((control) => control.setAttribute('tabindex', '-1'))
  })

  return (
    <div className="pinned-head" ref={block} aria-hidden="true">
      <table className="grid" ref={copy}>
        <MatrixHead {...head} />
      </table>
    </div>
  )
}
