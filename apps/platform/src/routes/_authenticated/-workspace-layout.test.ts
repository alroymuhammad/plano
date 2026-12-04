import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  WORKSPACE_LAYOUT_STORAGE_KEY,
  createWorkspaceLayoutState,
  parseStoredPaneWidths,
  resolveWorkspaceLayout,
  serializeStoredPaneWidths,
  workspaceLayoutReducer,
  type WorkspaceLayoutAction,
  type WorkspaceLayoutState,
} from './-workspace-layout'

function dispatchAll(
  initial: WorkspaceLayoutState,
  actions: WorkspaceLayoutAction[],
): WorkspaceLayoutState {
  return actions.reduce(workspaceLayoutReducer, initial)
}

describe('createWorkspaceLayoutState & resolveWorkspaceLayout: viewport routing and defaults', () => {
  it('routes <1024px to overlay mode with both panes closed by default', () => {
    const state = createWorkspaceLayoutState({ viewportWidth: 768 })
    const layout = resolveWorkspaceLayout(state)

    assert.equal(layout.mode, 'overlay')
    assert.equal(layout.leftOpen, false)
    assert.equal(layout.rightOpen, false)
    assert.equal(layout.mainWidth, 768)
    assert.equal(layout.showBackdrop, false)
  })

  it('routes 1024px to docked mode with left open (256px) and right closed', () => {
    const state = createWorkspaceLayoutState({ viewportWidth: 1024 })
    const layout = resolveWorkspaceLayout(state)

    assert.equal(layout.mode, 'docked')
    assert.equal(layout.leftOpen, true)
    assert.equal(layout.rightOpen, false)
    assert.equal(layout.leftWidth, 256)
    assert.equal(layout.rightWidth, 320)
    assert.equal(layout.mainWidth, 768)
  })

  it('defaults to 256px left and 320px right at 1440px, leaving 864px >= 858px for main', () => {
    const state = createWorkspaceLayoutState({ viewportWidth: 1440 })
    const layout = resolveWorkspaceLayout(state)

    assert.equal(layout.mode, 'docked')
    assert.equal(layout.leftOpen, true)
    assert.equal(layout.rightOpen, true)
    assert.equal(layout.leftWidth, 256)
    assert.equal(layout.rightWidth, 320)
    assert.equal(layout.mainWidth, 864)
  })

  it('defaults to 280px left and 420px right at 1536px', () => {
    const state = createWorkspaceLayoutState({ viewportWidth: 1536 })
    const layout = resolveWorkspaceLayout(state)

    assert.equal(layout.mode, 'docked')
    assert.equal(layout.leftWidth, 280)
    assert.equal(layout.rightWidth, 420)
    assert.equal(layout.mainWidth, 836)
  })

  it('defaults to 304px left and 520px right at 2560px', () => {
    const state = createWorkspaceLayoutState({ viewportWidth: 2560 })
    const layout = resolveWorkspaceLayout(state)

    assert.equal(layout.mode, 'docked')
    assert.equal(layout.leftWidth, 304)
    assert.equal(layout.rightWidth, 520)
    assert.equal(layout.mainWidth, 1736)
  })
})

describe('workspaceLayoutReducer: open/closed states and overlay mutual exclusion', () => {
  it('supports all four docked open/closed combinations including both closed', () => {
    const bothOpen = createWorkspaceLayoutState({ viewportWidth: 1440 })

    assert.equal(resolveWorkspaceLayout(bothOpen).mainWidth, 864)

    const leftOnly = workspaceLayoutReducer(bothOpen, {
      type: 'setPaneOpen',
      pane: 'right',
      open: false,
    })

    assert.equal(leftOnly.leftOpen, true)
    assert.equal(leftOnly.rightOpen, false)
    assert.equal(resolveWorkspaceLayout(leftOnly).mainWidth, 1184)
    assert.deepEqual(resolveWorkspaceLayout(leftOnly).showResizeHandles, {
      left: true,
      right: false,
    })

    const bothClosed = workspaceLayoutReducer(leftOnly, {
      type: 'setPaneOpen',
      pane: 'left',
      open: false,
    })

    assert.equal(bothClosed.leftOpen, false)
    assert.equal(bothClosed.rightOpen, false)
    assert.equal(resolveWorkspaceLayout(bothClosed).mainWidth, 1440)
    assert.deepEqual(resolveWorkspaceLayout(bothClosed).showResizeHandles, {
      left: false,
      right: false,
    })

    const rightOnly = workspaceLayoutReducer(bothClosed, {
      type: 'setPaneOpen',
      pane: 'right',
      open: true,
    })

    assert.equal(rightOnly.leftOpen, false)
    assert.equal(rightOnly.rightOpen, true)
    assert.equal(resolveWorkspaceLayout(rightOnly).mainWidth, 1120)
    assert.deepEqual(resolveWorkspaceLayout(rightOnly).showResizeHandles, {
      left: false,
      right: true,
    })
  })

  it('enforces overlay mutual exclusion below 1024px and tracks focus restore target', () => {
    const initial = createWorkspaceLayoutState({ viewportWidth: 768 })

    const leftOverlay = workspaceLayoutReducer(initial, {
      type: 'setPaneOpen',
      pane: 'left',
      open: true,
    })

    assert.equal(leftOverlay.leftOpen, true)
    assert.equal(leftOverlay.rightOpen, false)
    assert.equal(resolveWorkspaceLayout(leftOverlay).showBackdrop, true)
    assert.equal(leftOverlay.focusRestoreTarget, 'left-toggle')

    const rightOverlay = workspaceLayoutReducer(leftOverlay, {
      type: 'setPaneOpen',
      pane: 'right',
      open: true,
    })

    assert.equal(rightOverlay.leftOpen, false)
    assert.equal(rightOverlay.rightOpen, true)
    assert.equal(resolveWorkspaceLayout(rightOverlay).showBackdrop, true)
    assert.equal(rightOverlay.focusRestoreTarget, 'right-toggle')

    const dismissed = workspaceLayoutReducer(rightOverlay, { type: 'dismissOverlay' })

    assert.equal(dismissed.leftOpen, false)
    assert.equal(dismissed.rightOpen, false)
    assert.equal(resolveWorkspaceLayout(dismissed).showBackdrop, false)
    assert.equal(dismissed.focusRestoreTarget, 'right-toggle')
  })

  it('toggles panes cleanly and closes overlays when shrinking from docked to overlay', () => {
    const docked = createWorkspaceLayoutState({ viewportWidth: 1440 })
    const toggledLeftOff = dispatchAll(docked, [{ type: 'togglePane', pane: 'left' }])

    assert.equal(toggledLeftOff.leftOpen, false)
    assert.equal(toggledLeftOff.rightOpen, true)

    const shrunkToOverlay = workspaceLayoutReducer(toggledLeftOff, {
      type: 'viewportResized',
      viewportWidth: 800,
    })

    assert.equal(resolveWorkspaceLayout(shrunkToOverlay).mode, 'overlay')
    assert.equal(shrunkToOverlay.leftOpen, false)
    assert.equal(shrunkToOverlay.rightOpen, false)
  })
})

describe('workspaceLayoutReducer: drag-resizing, clamping, dynamic shrink, and reset', () => {
  it('clamps left pane to 220-400px and right pane to 300-680px while tracking drag state', () => {
    const initial = createWorkspaceLayoutState({ viewportWidth: 2560 })
    const draggingLeft = dispatchAll(initial, [
      { type: 'dragStarted', pane: 'left' },
      { type: 'resizePane', pane: 'left', width: 150 },
    ])

    assert.equal(draggingLeft.draggingPane, 'left')
    assert.equal(resolveWorkspaceLayout(draggingLeft).leftWidth, 220)

    const clampedMaxLeft = workspaceLayoutReducer(draggingLeft, {
      type: 'resizePane',
      pane: 'left',
      width: 500,
    })

    assert.equal(resolveWorkspaceLayout(clampedMaxLeft).leftWidth, 400)

    const clampedRight = dispatchAll(clampedMaxLeft, [
      { type: 'dragEnded' },
      { type: 'dragStarted', pane: 'right' },
      { type: 'resizePane', pane: 'right', width: 200 },
    ])

    assert.equal(clampedRight.draggingPane, 'right')
    assert.equal(resolveWorkspaceLayout(clampedRight).rightWidth, 300)

    const clampedMaxRight = dispatchAll(clampedRight, [
      { type: 'resizePane', pane: 'right', width: 900 },
      { type: 'dragEnded' },
    ])

    assert.equal(clampedMaxRight.draggingPane, null)
    assert.equal(resolveWorkspaceLayout(clampedMaxRight).rightWidth, 680)
  })

  it('enforces 480px minimum width floor for main during drag-resize', () => {
    const initial = createWorkspaceLayoutState({ viewportWidth: 1280 })
    const resized = workspaceLayoutReducer(initial, {
      type: 'resizePane',
      pane: 'right',
      width: 680,
    })
    const layout = resolveWorkspaceLayout(resized)

    assert.equal(layout.leftWidth, 256)
    assert.equal(layout.rightWidth, 544)
    assert.equal(layout.mainWidth, 480)
  })

  it('dynamically clamps rendered widths when viewport shrinks without mutating saved wide-screen widths', () => {
    const wide = dispatchAll(createWorkspaceLayoutState({ viewportWidth: 2560 }), [
      { type: 'resizePane', pane: 'left', width: 380 },
      { type: 'resizePane', pane: 'right', width: 640 },
    ])

    assert.equal(wide.savedLeftWidth, 380)
    assert.equal(wide.savedRightWidth, 640)

    const shrunk = workspaceLayoutReducer(wide, {
      type: 'viewportResized',
      viewportWidth: 1280,
    })
    const shrunkLayout = resolveWorkspaceLayout(shrunk)

    assert.equal(shrunk.savedLeftWidth, 380)
    assert.equal(shrunk.savedRightWidth, 640)
    assert.ok(shrunkLayout.mainWidth >= 480)
    assert.ok(shrunkLayout.leftWidth + shrunkLayout.rightWidth <= 800)

    const restored = workspaceLayoutReducer(shrunk, {
      type: 'viewportResized',
      viewportWidth: 2560,
    })
    const restoredLayout = resolveWorkspaceLayout(restored)

    assert.equal(restoredLayout.leftWidth, 380)
    assert.equal(restoredLayout.rightWidth, 640)
    assert.equal(restoredLayout.mainWidth, 1540)
  })

  it('resets a pane back to its responsive default on resetPaneWidth', () => {
    const customized = dispatchAll(createWorkspaceLayoutState({ viewportWidth: 2560 }), [
      { type: 'resizePane', pane: 'left', width: 380 },
      { type: 'resizePane', pane: 'right', width: 640 },
    ])

    const resetLeft = workspaceLayoutReducer(customized, {
      type: 'resetPaneWidth',
      pane: 'left',
    })

    assert.equal(resetLeft.savedLeftWidth, null)
    assert.equal(resolveWorkspaceLayout(resetLeft).leftWidth, 304)
    assert.equal(resolveWorkspaceLayout(resetLeft).rightWidth, 640)
  })
})

describe('workspace layout persistence: parseStoredPaneWidths & serializeStoredPaneWidths', () => {
  it('round-trips valid saved widths and clamps out-of-range numbers on read', () => {
    assert.equal(WORKSPACE_LAYOUT_STORAGE_KEY, 'plano.workspace.layout')

    const raw = serializeStoredPaneWidths({ left: 310, right: 480 })

    assert.deepEqual(parseStoredPaneWidths(raw), { left: 310, right: 480 })
    assert.deepEqual(parseStoredPaneWidths('{"left": 100, "right": 900}'), {
      left: 220,
      right: 680,
    })
  })

  it('ignores corrupt JSON, non-objects, and non-numeric or non-finite entries', () => {
    assert.deepEqual(parseStoredPaneWidths(null), { left: null, right: null })
    assert.deepEqual(parseStoredPaneWidths('not-json'), { left: null, right: null })
    assert.deepEqual(parseStoredPaneWidths('[]'), { left: null, right: null })
    assert.deepEqual(parseStoredPaneWidths('{"left": "300", "right": null}'), {
      left: null,
      right: null,
    })
    assert.deepEqual(parseStoredPaneWidths('{"left": NaN, "right": 450}'), {
      left: null,
      right: null,
    })
    assert.deepEqual(parseStoredPaneWidths('{"left": false, "right": 450}'), {
      left: null,
      right: 450,
    })
  })

  it('hydrates createWorkspaceLayoutState with parsed stored widths', () => {
    const state = createWorkspaceLayoutState({
      viewportWidth: 2560,
      storedWidths: parseStoredPaneWidths('{"left": 350, "right": null}'),
    })
    const layout = resolveWorkspaceLayout(state)

    assert.equal(layout.leftWidth, 350)
    assert.equal(layout.rightWidth, 520)
  })
})
