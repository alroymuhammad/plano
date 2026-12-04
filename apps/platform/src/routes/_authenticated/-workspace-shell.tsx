import { Button } from '@plano/ui/components/button'
import { ScrollArea } from '@plano/ui/components/scroll-area'
import { Separator } from '@plano/ui/components/separator'
import type { Editor } from '@tiptap/react'
import { ChevronsRight, MessageSquare } from 'lucide-react'
import { useEffect, useRef, type Dispatch, type MouseEvent, type ReactNode } from 'react'
import { DocumentExport } from '../../modules/documents/components/document-export'
import { DocumentFormatToolbar } from '../../modules/documents/components/document-toolbar'
import type { SaveStatus } from '../../modules/documents/types'
import type { WorkspaceHeader } from './-workspace-header'
import {
  LEFT_PANE_MAX,
  LEFT_PANE_MIN,
  MAIN_PANE_MIN,
  RIGHT_PANE_MAX,
  RIGHT_PANE_MIN,
  type ResolvedWorkspaceLayout,
  type WorkspaceLayoutAction,
} from './-workspace-layout'
import { WorkspaceResizeHandle } from './-workspace-resize-handle'

const saveStatusLabels: Record<SaveStatus, string> = {
  idle: '',
  dirty: 'Unsaved changes',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Couldn’t save',
}

const PRESS_BUTTON_CLASS =
  'transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100'

const OVERLAY_DRAWER_TRANSITION_CLASS =
  'transition-[transform,opacity] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:translate-x-0 motion-reduce:transition-opacity motion-reduce:duration-150'

function asideClassName(options: {
  side: 'left' | 'right'
  isOverlay: boolean
  isOpen: boolean
  paneTransitionClass: string
}): string {
  const { side, isOverlay, isOpen, paneTransitionClass } = options
  const bgClass = side === 'left' ? 'bg-[#EFF4F8]' : 'bg-white'
  const borderSide = side === 'left' ? 'border-r' : 'border-l'

  if (isOverlay) {
    const positionClass = side === 'left' ? 'left-0' : 'right-0'
    const closedTransform = side === 'left' ? '-translate-x-full' : 'translate-x-full'
    const stateClass = isOpen
      ? 'translate-x-0 opacity-100 duration-300'
      : `${closedTransform} opacity-0 pointer-events-none duration-200`

    return `fixed inset-y-0 ${positionClass} z-50 flex h-full max-w-full flex-col overflow-hidden ${borderSide} border-[#D6E0EA] ${bgClass} shadow-xl outline-none print:hidden ${OVERLAY_DRAWER_TRANSITION_CLASS} ${stateClass}`
  }

  const dockedBorder = isOpen ? `${borderSide} border-[#D6E0EA]` : `${borderSide}-0`

  return `flex h-full shrink-0 flex-col overflow-hidden ${bgClass} print:hidden ${paneTransitionClass} ${dockedBorder}`
}

export function WorkspaceShell({
  layout,
  viewportWidth,
  dispatch,
  header,
  onDocumentRoute,
  editor,
  titleFocused,
  leftRail,
  rightPane,
  children,
}: {
  layout: ResolvedWorkspaceLayout
  viewportWidth: number
  dispatch: Dispatch<WorkspaceLayoutAction>
  header: WorkspaceHeader
  onDocumentRoute: boolean
  editor: Editor | null
  titleFocused: boolean
  leftRail: ReactNode
  rightPane: ReactNode
  children: ReactNode
}) {
  const isOverlay = layout.mode === 'overlay'
  const leftAsideRef = useRef<HTMLElement>(null)
  const rightAsideRef = useRef<HTMLElement>(null)
  const leftToggleRef = useRef<HTMLButtonElement>(null)
  const rightToggleRef = useRef<HTMLButtonElement>(null)
  const previousOverlayPaneRef = useRef<'left' | 'right' | null>(null)
  let activeOverlayPane: 'left' | 'right' | null = null

  if (isOverlay) {
    if (layout.leftOpen) {
      activeOverlayPane = 'left'
    } else if (layout.rightOpen) {
      activeOverlayPane = 'right'
    }
  }

  useEffect(() => {
    if (!isOverlay || (!layout.leftOpen && !layout.rightOpen)) {
      return
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return
      }

      dispatch({ type: 'dismissOverlay' })
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOverlay, layout.leftOpen, layout.rightOpen, dispatch])

  useEffect(() => {
    const previousPane = previousOverlayPaneRef.current

    previousOverlayPaneRef.current = activeOverlayPane

    if (activeOverlayPane === 'left' && previousPane !== 'left') {
      leftAsideRef.current?.focus()
    } else if (activeOverlayPane === 'right' && previousPane !== 'right') {
      rightAsideRef.current?.focus()
    } else if (activeOverlayPane === null && previousPane !== null && isOverlay) {
      if (layout.focusRestoreTarget === 'left-toggle') {
        leftToggleRef.current?.focus()
      } else if (layout.focusRestoreTarget === 'right-toggle') {
        rightToggleRef.current?.focus()
      }
    }
  }, [activeOverlayPane, isOverlay, layout.focusRestoreTarget])

  function handleLeftRailClick(event: MouseEvent<HTMLElement>) {
    if (!isOverlay || !layout.leftOpen) {
      return
    }

    const target = event.target

    if (target instanceof Element && target.closest('a[href]')) {
      dispatch({ type: 'dismissOverlay' })
    }
  }

  const isDragging = layout.draggingPane !== null
  const paneTransitionClass = isDragging
    ? 'transition-none'
    : 'transition-[width] duration-200 ease-out motion-reduce:transition-none'
  const leftRenderedWidth = layout.leftOpen ? layout.leftWidth : 0
  const rightRenderedWidth = layout.rightOpen ? layout.rightWidth : 0
  const rightOccupied = layout.rightOpen ? layout.rightWidth : 0
  const leftOccupied = layout.leftOpen ? layout.leftWidth : 0
  const effectiveLeftMax = Math.max(
    LEFT_PANE_MIN,
    Math.min(LEFT_PANE_MAX, viewportWidth - MAIN_PANE_MIN - rightOccupied),
  )
  const effectiveRightMax = Math.max(
    RIGHT_PANE_MIN,
    Math.min(RIGHT_PANE_MAX, viewportWidth - MAIN_PANE_MIN - leftOccupied),
  )

  return (
    <div
      className={`flex h-dvh w-screen flex-row overflow-hidden bg-[#EFF4F8] text-[#0F1E2E] print:h-auto print:overflow-visible print:bg-white ${
        isDragging ? 'select-none' : ''
      }`}
    >
      {isOverlay && (
        <div
          data-testid="workspace-drawer-backdrop"
          aria-hidden="true"
          onClick={() => dispatch({ type: 'dismissOverlay' })}
          className={`fixed inset-0 z-40 bg-[#0F1E2E]/30 transition-opacity ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-150 print:hidden ${
            layout.showBackdrop
              ? 'opacity-100 duration-300'
              : 'pointer-events-none opacity-0 duration-200'
          }`}
        />
      )}

      <aside
        ref={leftAsideRef}
        aria-label="Workspace navigation"
        role={isOverlay && layout.leftOpen ? 'dialog' : undefined}
        aria-modal={isOverlay && layout.leftOpen ? true : undefined}
        aria-hidden={!layout.leftOpen ? true : undefined}
        inert={!layout.leftOpen}
        tabIndex={isOverlay && layout.leftOpen ? -1 : undefined}
        onClick={handleLeftRailClick}
        style={
          isOverlay
            ? { width: `${layout.leftWidth}px`, maxWidth: '100vw' }
            : { width: `${leftRenderedWidth}px` }
        }
        className={asideClassName({
          side: 'left',
          isOverlay,
          isOpen: layout.leftOpen,
          paneTransitionClass,
        })}
      >
        <div
          className="flex h-full w-full flex-col"
          style={isOverlay ? undefined : { width: `${layout.leftWidth}px` }}
        >
          {leftRail}
        </div>
      </aside>

      {layout.showResizeHandles.left && (
        <WorkspaceResizeHandle
          pane="left"
          width={layout.leftWidth}
          minWidth={LEFT_PANE_MIN}
          maxWidth={effectiveLeftMax}
          dragging={layout.draggingPane === 'left'}
          onDragStart={() => dispatch({ type: 'dragStarted', pane: 'left' })}
          onResize={(width) => dispatch({ type: 'resizePane', pane: 'left', width })}
          onDragEnd={() => dispatch({ type: 'dragEnded' })}
          onReset={() => dispatch({ type: 'resetPaneWidth', pane: 'left' })}
        />
      )}

      <main className="@container/main flex min-w-0 flex-1 flex-col bg-white">
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#E6EDF4] px-3 sm:gap-3 sm:px-4 print:hidden">
          {!layout.leftOpen && (
            <Button
              ref={leftToggleRef}
              variant="ghost"
              size="icon-sm"
              onClick={() => dispatch({ type: 'setPaneOpen', pane: 'left', open: true })}
              aria-label="Expand left sidebar"
              className={`shrink-0 text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] ${PRESS_BUTTON_CLASS}`}
            >
              <ChevronsRight className="size-4" />
            </Button>
          )}

          <div className="flex min-w-0 flex-1 items-center justify-between gap-3 @min-[858px]/main:mx-auto @min-[858px]/main:max-w-[794px]">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-medium text-[#0F1E2E] 2xl:text-[15px]">
                {header.title.trim() || 'Untitled'}
              </span>
              <span
                aria-live="polite"
                className={`shrink-0 whitespace-nowrap text-xs 2xl:text-[13px] ${
                  header.status === 'error' ? 'text-[#B42318]' : 'text-[#8A9BAE]'
                }`}
              >
                {saveStatusLabels[header.status]}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {onDocumentRoute && (
                <>
                  <DocumentFormatToolbar editor={editor} disabled={titleFocused} />
                  <Separator
                    orientation="vertical"
                    className="mx-1 hidden h-5 bg-[#D6E0EA] @min-[640px]/main:block"
                  />
                  <DocumentExport title={header.title} editor={editor} />
                </>
              )}
            </div>
          </div>

          {!layout.rightOpen && (
            <Button
              ref={rightToggleRef}
              variant="outline"
              size="sm"
              onClick={() => dispatch({ type: 'setPaneOpen', pane: 'right', open: true })}
              aria-label="Open AI Chat panel"
              className={`h-8 shrink-0 gap-1.5 border-[#CBD6E2] bg-white px-2.5 text-xs font-medium text-[#1B3B5C] shadow-none hover:bg-[#EFF4F8] hover:text-[#142D47] ${PRESS_BUTTON_CLASS}`}
            >
              <MessageSquare className="size-3.5" />
              <span>AI Chat</span>
            </Button>
          )}
        </header>

        <ScrollArea className="min-h-0 flex-1">{children}</ScrollArea>
      </main>

      {layout.showResizeHandles.right && (
        <WorkspaceResizeHandle
          pane="right"
          width={layout.rightWidth}
          minWidth={RIGHT_PANE_MIN}
          maxWidth={effectiveRightMax}
          dragging={layout.draggingPane === 'right'}
          onDragStart={() => dispatch({ type: 'dragStarted', pane: 'right' })}
          onResize={(width) => dispatch({ type: 'resizePane', pane: 'right', width })}
          onDragEnd={() => dispatch({ type: 'dragEnded' })}
          onReset={() => dispatch({ type: 'resetPaneWidth', pane: 'right' })}
        />
      )}

      <aside
        ref={rightAsideRef}
        aria-label="AI Chat assistant"
        role={isOverlay && layout.rightOpen ? 'dialog' : undefined}
        aria-modal={isOverlay && layout.rightOpen ? true : undefined}
        aria-hidden={!layout.rightOpen ? true : undefined}
        inert={!layout.rightOpen}
        tabIndex={isOverlay && layout.rightOpen ? -1 : undefined}
        style={
          isOverlay
            ? { width: `${layout.rightWidth}px`, maxWidth: '100vw' }
            : { width: `${rightRenderedWidth}px` }
        }
        className={asideClassName({
          side: 'right',
          isOverlay,
          isOpen: layout.rightOpen,
          paneTransitionClass,
        })}
      >
        <div
          className="flex h-full w-full flex-col"
          style={isOverlay ? undefined : { width: `${layout.rightWidth}px` }}
        >
          {rightPane}
        </div>
      </aside>
    </div>
  )
}
