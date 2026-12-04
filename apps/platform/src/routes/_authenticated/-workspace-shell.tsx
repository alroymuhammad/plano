import { Button } from '@plano/ui/components/button'
import { ScrollArea } from '@plano/ui/components/scroll-area'
import { Separator } from '@plano/ui/components/separator'
import type { Editor } from '@tiptap/react'
import { ChevronsRight, MessageSquare } from 'lucide-react'
import type { Dispatch, ReactNode } from 'react'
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
      <aside
        aria-label="Workspace navigation"
        style={{ width: `${leftRenderedWidth}px` }}
        className={`flex h-full shrink-0 flex-col overflow-hidden bg-[#EFF4F8] print:hidden ${paneTransitionClass} ${
          layout.leftOpen ? 'border-r border-[#D6E0EA]' : 'border-r-0'
        }`}
      >
        <div className="flex h-full flex-col" style={{ width: `${layout.leftWidth}px` }}>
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
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#E6EDF4] px-4 print:hidden">
          {!layout.leftOpen && (
            <Button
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
        aria-label="AI Chat assistant"
        style={{ width: `${rightRenderedWidth}px` }}
        className={`flex h-full shrink-0 flex-col overflow-hidden bg-white print:hidden ${paneTransitionClass} ${
          layout.rightOpen ? 'border-l border-[#D6E0EA]' : 'border-l-0'
        }`}
      >
        <div className="flex h-full flex-col" style={{ width: `${layout.rightWidth}px` }}>
          {rightPane}
        </div>
      </aside>
    </div>
  )
}
