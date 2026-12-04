import '../../lib/test-dom'
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { WORKSPACE_LAYOUT_STORAGE_KEY } from './-workspace-layout'
import { useWorkspaceLayout } from './-use-workspace-layout'
import { WorkspaceShell } from './-workspace-shell'

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  })
}

function TestWorkspace({
  initialViewportWidth,
  onDocumentRoute = true,
}: {
  initialViewportWidth: number
  onDocumentRoute?: boolean
}) {
  setViewportWidth(initialViewportWidth)
  const { layout, viewportWidth, dispatch } = useWorkspaceLayout()

  return (
    <WorkspaceShell
      layout={layout}
      viewportWidth={viewportWidth}
      dispatch={dispatch}
      header={{ title: 'Perda RTRW Surabaya', status: 'saved' }}
      onDocumentRoute={onDocumentRoute}
      editor={null}
      titleFocused={false}
      leftRail={
        <div>
          <button
            type="button"
            onClick={() => dispatch({ type: 'setPaneOpen', pane: 'left', open: false })}
          >
            Collapse left sidebar
          </button>
          <a href="/document/doc-1">Regulation 1</a>
        </div>
      }
      rightPane={
        <div>
          <button
            type="button"
            onClick={() => dispatch({ type: 'setPaneOpen', pane: 'right', open: false })}
          >
            Collapse AI Chat
          </button>
        </div>
      }
    >
      <div>Document body</div>
    </WorkspaceShell>
  )
}

describe('WorkspaceShell docked panes, resize handles, and wide top bar', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    window.localStorage.clear()
  })

  it('renders 256px/320px defaults at 1440px and 304px/520px defaults at 2560px', () => {
    const { unmount } = render(<TestWorkspace initialViewportWidth={1440} />)

    const left1440 = screen.getByLabelText('Workspace navigation')
    const right1440 = screen.getByLabelText('AI Chat assistant')

    assert.equal(left1440.style.width, '256px')
    assert.equal(right1440.style.width, '320px')
    unmount()

    render(<TestWorkspace initialViewportWidth={2560} />)

    const left2560 = screen.getByLabelText('Workspace navigation')
    const right2560 = screen.getByLabelText('AI Chat assistant')

    assert.equal(left2560.style.width, '304px')
    assert.equal(right2560.style.width, '520px')
  })

  it('supports pointer drag resizing with clamps, zero transition during drag, and localStorage persistence', () => {
    render(<TestWorkspace initialViewportWidth={1440} />)

    const leftPane = screen.getByLabelText('Workspace navigation')
    const leftHandle = screen.getByRole('separator', { name: 'Resize left sidebar' })

    assert.equal(leftHandle.getAttribute('aria-valuenow'), '256')
    assert.equal(leftHandle.getAttribute('aria-valuemin'), '220')

    fireEvent.pointerDown(leftHandle, { button: 0, clientX: 256, pointerId: 1 })
    assert.ok(leftPane.className.split(' ').includes('transition-none'))
    assert.equal(document.body.style.userSelect, 'none')

    fireEvent.pointerMove(leftHandle, { clientX: 336, pointerId: 1 })
    assert.equal(leftPane.style.width, '336px')
    assert.equal(leftHandle.getAttribute('aria-valuenow'), '336')

    fireEvent.pointerMove(leftHandle, { clientX: 900, pointerId: 1 })
    assert.equal(leftPane.style.width, '400px')

    fireEvent.pointerUp(leftHandle, { clientX: 900, pointerId: 1 })
    assert.ok(!leftPane.className.split(' ').includes('transition-none'))
    assert.equal(document.body.style.userSelect, '')

    const stored = JSON.parse(window.localStorage.getItem(WORKSPACE_LAYOUT_STORAGE_KEY) ?? '{}')

    assert.equal(stored.left, 400)
  })

  it('supports keyboard ArrowLeft/ArrowRight resizing and double-click reset on both handles', () => {
    render(<TestWorkspace initialViewportWidth={2560} />)

    const leftPane = screen.getByLabelText('Workspace navigation')
    const rightPane = screen.getByLabelText('AI Chat assistant')
    const leftHandle = screen.getByRole('separator', { name: 'Resize left sidebar' })
    const rightHandle = screen.getByRole('separator', { name: 'Resize AI Chat panel' })

    fireEvent.keyDown(leftHandle, { key: 'ArrowRight' })
    assert.equal(leftPane.style.width, '320px')

    fireEvent.keyDown(leftHandle, { key: 'ArrowLeft' })
    assert.equal(leftPane.style.width, '304px')

    fireEvent.keyDown(leftHandle, { key: 'ArrowRight' })
    assert.equal(leftPane.style.width, '320px')

    fireEvent.doubleClick(leftHandle)
    assert.equal(leftPane.style.width, '304px')

    fireEvent.keyDown(rightHandle, { key: 'ArrowLeft' })
    assert.equal(rightPane.style.width, '536px')

    fireEvent.keyDown(rightHandle, { key: 'ArrowRight' })
    assert.equal(rightPane.style.width, '520px')

    fireEvent.keyDown(rightHandle, { key: 'ArrowLeft' })
    assert.equal(rightPane.style.width, '536px')

    fireEvent.doubleClick(rightHandle)
    assert.equal(rightPane.style.width, '520px')
  })

  it('keeps both outer-edge restore triggers visible and clickable when both sidebars are closed', () => {
    render(<TestWorkspace initialViewportWidth={2560} />)

    assert.equal(screen.queryByRole('button', { name: 'Expand left sidebar' }), null)
    assert.equal(screen.queryByRole('button', { name: 'Open AI Chat panel' }), null)

    fireEvent.click(screen.getByRole('button', { name: 'Collapse left sidebar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Collapse AI Chat' }))

    assert.equal(screen.queryByRole('separator', { name: 'Resize left sidebar' }), null)
    assert.equal(screen.queryByRole('separator', { name: 'Resize AI Chat panel' }), null)

    const expandLeft = screen.getByRole('button', { name: 'Expand left sidebar' })
    const openChat = screen.getByRole('button', { name: 'Open AI Chat panel' })

    assert.ok(expandLeft)
    assert.ok(openChat)
    assert.ok(screen.getByText('Perda RTRW Surabaya'))
    assert.ok(screen.getByText('Saved'))

    fireEvent.click(expandLeft)
    assert.equal(screen.getByLabelText('Workspace navigation').style.width, '304px')

    fireEvent.click(openChat)
    assert.equal(screen.getByLabelText('AI Chat assistant').style.width, '520px')
  })

  it('hides resize handles below 1024px in overlay mode', () => {
    render(<TestWorkspace initialViewportWidth={768} />)

    assert.equal(screen.queryByRole('separator', { name: 'Resize left sidebar' }), null)
    assert.equal(screen.queryByRole('separator', { name: 'Resize AI Chat panel' }), null)
    assert.ok(screen.getByRole('button', { name: 'Expand left sidebar' }))
    assert.ok(screen.getByRole('button', { name: 'Open AI Chat panel' }))
  })

  it('steps up top-bar title and save status typography at 2xl without sub-12px classes', () => {
    const { container } = render(<TestWorkspace initialViewportWidth={2560} />)

    const title = screen.getByText('Perda RTRW Surabaya')
    const status = screen.getByText('Saved')

    assert.ok(title.className.split(/\s+/).includes('2xl:text-[15px]'))
    assert.ok(status.className.split(/\s+/).includes('text-xs'))
    assert.ok(status.className.split(/\s+/).includes('2xl:text-[13px]'))
    assert.equal(container.innerHTML.includes('text-[11px]'), false)
    assert.equal(container.innerHTML.includes('text-[10px]'), false)
  })
})

describe('WorkspaceShell overlay drawers (<1024px) with scoped attention', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    window.localStorage.clear()
  })

  it('renders LeftRail and AiChatPane as fixed overlay drawers without squeezing <main> below 1024px', () => {
    for (const width of [320, 375, 768]) {
      const { unmount } = render(<TestWorkspace initialViewportWidth={width} />)

      const main = screen.getByRole('main')
      const leftAside = document.querySelector('aside[aria-label="Workspace navigation"]')
      const rightAside = document.querySelector('aside[aria-label="AI Chat assistant"]')

      assert.ok(leftAside)
      assert.ok(rightAside)
      assert.ok(main.className.includes('flex-1'))
      assert.ok(leftAside.className.includes('fixed'))
      assert.ok(rightAside.className.includes('fixed'))
      assert.equal(leftAside.getAttribute('aria-hidden'), 'true')
      assert.equal(rightAside.getAttribute('aria-hidden'), 'true')
      assert.ok(leftAside.className.includes('-translate-x-full'))
      assert.ok(rightAside.className.includes('translate-x-full'))

      fireEvent.click(screen.getByRole('button', { name: 'Expand left sidebar' }))

      const openLeftDialog = screen.getByRole('dialog', { name: 'Workspace navigation' })

      assert.equal(openLeftDialog.getAttribute('aria-modal'), 'true')
      assert.equal(openLeftDialog.getAttribute('aria-hidden'), null)
      assert.ok(openLeftDialog.className.includes('translate-x-0'))
      assert.ok(openLeftDialog.className.includes('opacity-100'))
      assert.ok(openLeftDialog.className.includes('motion-reduce:translate-x-0'))

      unmount()
    }
  })

  it('enforces mutual exclusion between LeftRail and AiChatPane and dismisses via backdrop scrim', () => {
    render(<TestWorkspace initialViewportWidth={768} />)

    const backdrop = screen.getByTestId('workspace-drawer-backdrop')

    assert.ok(backdrop.className.includes('opacity-0'))
    assert.ok(backdrop.className.includes('pointer-events-none'))

    fireEvent.click(screen.getByRole('button', { name: 'Expand left sidebar' }))

    assert.ok(screen.getByRole('dialog', { name: 'Workspace navigation' }))
    assert.equal(screen.queryByRole('dialog', { name: 'AI Chat assistant' }), null)
    assert.ok(backdrop.className.includes('opacity-100'))
    assert.ok(!backdrop.className.includes('pointer-events-none'))

    fireEvent.click(screen.getByRole('button', { name: 'Open AI Chat panel' }))

    assert.equal(screen.queryByRole('dialog', { name: 'Workspace navigation' }), null)
    assert.ok(screen.getByRole('dialog', { name: 'AI Chat assistant' }))
    assert.ok(backdrop.className.includes('opacity-100'))

    fireEvent.click(screen.getByRole('button', { name: 'Expand left sidebar' }))

    assert.ok(screen.getByRole('dialog', { name: 'Workspace navigation' }))
    assert.equal(screen.queryByRole('dialog', { name: 'AI Chat assistant' }), null)

    fireEvent.click(backdrop)

    assert.equal(screen.queryByRole('dialog', { name: 'Workspace navigation' }), null)
    assert.equal(screen.queryByRole('dialog', { name: 'AI Chat assistant' }), null)
    assert.ok(backdrop.className.includes('opacity-0'))
    assert.ok(backdrop.className.includes('pointer-events-none'))
  })

  it('dismisses overlay drawers on Escape, collapse button, or left-rail navigation and restores focus to the triggering toggle', () => {
    render(<TestWorkspace initialViewportWidth={375} />)

    const expandLeft = screen.getByRole('button', { name: 'Expand left sidebar' })

    fireEvent.click(expandLeft)

    const leftDialog = screen.getByRole('dialog', { name: 'Workspace navigation' })

    assert.equal(document.activeElement, leftDialog)

    const preventedEsc = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    })

    preventedEsc.preventDefault()
    window.dispatchEvent(preventedEsc)
    assert.ok(screen.getByRole('dialog', { name: 'Workspace navigation' }))

    fireEvent.keyDown(window, { key: 'Escape' })
    assert.equal(screen.queryByRole('dialog', { name: 'Workspace navigation' }), null)
    assert.equal(
      document.activeElement,
      screen.getByRole('button', { name: 'Expand left sidebar' }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open AI Chat panel' }))

    const rightDialog = screen.getByRole('dialog', { name: 'AI Chat assistant' })

    assert.equal(document.activeElement, rightDialog)

    fireEvent.click(screen.getByTestId('workspace-drawer-backdrop'))
    assert.equal(screen.queryByRole('dialog', { name: 'AI Chat assistant' }), null)
    assert.equal(document.activeElement, screen.getByRole('button', { name: 'Open AI Chat panel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Expand left sidebar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Collapse left sidebar' }))
    assert.equal(screen.queryByRole('dialog', { name: 'Workspace navigation' }), null)
    assert.equal(
      document.activeElement,
      screen.getByRole('button', { name: 'Expand left sidebar' }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Expand left sidebar' }))
    fireEvent.click(screen.getByRole('link', { name: 'Regulation 1' }))
    assert.equal(screen.queryByRole('dialog', { name: 'Workspace navigation' }), null)
    assert.equal(
      document.activeElement,
      screen.getByRole('button', { name: 'Expand left sidebar' }),
    )
  })

  it('keeps both-sidebars-closed top-bar restore triggers reachable at 320px, 375px, and 768px', () => {
    for (const width of [320, 375, 768]) {
      const { unmount } = render(<TestWorkspace initialViewportWidth={width} />)

      const expandLeft = screen.getByRole('button', { name: 'Expand left sidebar' })
      const openChat = screen.getByRole('button', { name: 'Open AI Chat panel' })

      assert.ok(expandLeft)
      assert.ok(openChat)
      assert.ok(screen.getByText('Perda RTRW Surabaya'))
      assert.ok(screen.getByText('Saved'))

      fireEvent.click(expandLeft)
      assert.ok(screen.getByRole('dialog', { name: 'Workspace navigation' }))

      fireEvent.click(screen.getByTestId('workspace-drawer-backdrop'))
      assert.ok(screen.getByRole('button', { name: 'Expand left sidebar' }))
      assert.ok(screen.getByRole('button', { name: 'Open AI Chat panel' }))

      unmount()
    }
  })
})
