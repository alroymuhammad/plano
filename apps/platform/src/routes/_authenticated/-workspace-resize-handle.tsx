import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { WorkspacePane } from './-workspace-layout'

const KEYBOARD_STEP = 16
const KEYBOARD_SHIFT_STEP = 32

function clearBodyDragStyles() {
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
}

export function WorkspaceResizeHandle({
  pane,
  width,
  minWidth,
  maxWidth,
  dragging,
  onDragStart,
  onResize,
  onDragEnd,
  onReset,
}: {
  pane: WorkspacePane
  width: number
  minWidth: number
  maxWidth: number
  dragging: boolean
  onDragStart: () => void
  onResize: (width: number) => void
  onDragEnd: () => void
  onReset: () => void
}) {
  const dragRef = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null)
  const label = pane === 'left' ? 'Resize left sidebar' : 'Resize AI Chat panel'

  const finishDrag = useCallback(() => {
    if (!dragRef.current) {
      return
    }

    dragRef.current = null
    clearBodyDragStyles()
    onDragEnd()
  }, [onDragEnd])

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const drag = dragRef.current

      if (!drag) {
        return
      }

      const delta = clientX - drag.startX
      const nextWidth = pane === 'left' ? drag.startWidth + delta : drag.startWidth - delta

      onResize(nextWidth)
    },
    [onResize, pane],
  )

  useEffect(() => {
    if (!dragging) {
      return
    }

    function handleWindowPointerMove(event: globalThis.PointerEvent) {
      const drag = dragRef.current

      if (!drag || event.pointerId !== drag.pointerId) {
        return
      }

      updateFromClientX(event.clientX)
    }

    function handleWindowPointerEnd(event: globalThis.PointerEvent) {
      const drag = dragRef.current

      if (!drag || event.pointerId !== drag.pointerId) {
        return
      }

      finishDrag()
    }

    window.addEventListener('pointermove', handleWindowPointerMove)
    window.addEventListener('pointerup', handleWindowPointerEnd)
    window.addEventListener('pointercancel', handleWindowPointerEnd)

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove)
      window.removeEventListener('pointerup', handleWindowPointerEnd)
      window.removeEventListener('pointercancel', handleWindowPointerEnd)
    }
  }, [dragging, finishDrag, updateFromClientX])

  useEffect(() => () => clearBodyDragStyles(), [])

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) {
      return
    }

    event.preventDefault()

    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      /* Synthetic pointer events in tests may not have an active pointer id. */
    }

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: width,
    }
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    onDragStart()
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current

    if (!drag || event.pointerId !== drag.pointerId) {
      return
    }

    updateFromClientX(event.clientX)
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current

    if (!drag || event.pointerId !== drag.pointerId) {
      return
    }

    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture?.(event.pointerId)
      }
    } catch {
      /* Ignore release errors on uncaptured synthetic events. */
    }

    finishDrag()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return
    }

    event.preventDefault()

    const step = event.shiftKey ? KEYBOARD_SHIFT_STEP : KEYBOARD_STEP
    const direction = event.key === 'ArrowRight' ? 1 : -1
    const delta = pane === 'left' ? direction * step : -direction * step

    onResize(width + delta)
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      className="group relative z-10 w-0 shrink-0 cursor-col-resize select-none focus-visible:outline-none print:hidden"
    >
      <div
        className={`absolute inset-y-0 -left-1 w-2 transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
          dragging
            ? 'bg-[#1B3B5C]/25'
            : 'bg-transparent group-hover:bg-[#9FB3C8]/35 group-focus-visible:bg-[#1B3B5C]/25'
        }`}
      />
      <div
        className={`pointer-events-none absolute inset-y-0 left-0 w-px transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
          dragging
            ? 'bg-[#1B3B5C]'
            : 'bg-transparent group-hover:bg-[#7A90A8] group-focus-visible:bg-[#1B3B5C]'
        }`}
      />
    </div>
  )
}
