export const DOCKED_BREAKPOINT = 1024
export const CHAT_DEFAULT_OPEN_BREAKPOINT = 1280
export const WIDE_BREAKPOINT = 1536
export const ULTRA_WIDE_BREAKPOINT = 2048

export const LEFT_PANE_MIN = 220
export const LEFT_PANE_MAX = 400
export const RIGHT_PANE_MIN = 300
export const RIGHT_PANE_MAX = 680
export const MAIN_PANE_MIN = 480
export const WORKSPACE_LAYOUT_STORAGE_KEY = 'plano.workspace.layout'

export type StoredPaneWidths = {
  left: number | null
  right: number | null
}

export type WorkspacePane = 'left' | 'right'
export type WorkspaceLayoutMode = 'overlay' | 'docked'
export type FocusRestoreTarget = 'left-toggle' | 'right-toggle' | null

export type WorkspaceLayoutState = {
  viewportWidth: number
  leftOpen: boolean
  rightOpen: boolean
  savedLeftWidth: number | null
  savedRightWidth: number | null
  draggingPane: WorkspacePane | null
  focusRestoreTarget: FocusRestoreTarget
}

export type ResolvedWorkspaceLayout = {
  mode: WorkspaceLayoutMode
  leftOpen: boolean
  rightOpen: boolean
  leftWidth: number
  rightWidth: number
  effectiveLeftMax: number
  effectiveRightMax: number
  mainWidth: number
  showResizeHandles: {
    left: boolean
    right: boolean
  }
  showBackdrop: boolean
  draggingPane: WorkspacePane | null
  focusRestoreTarget: FocusRestoreTarget
}

export function layoutModeForViewport(viewportWidth: number): WorkspaceLayoutMode {
  return viewportWidth < DOCKED_BREAKPOINT ? 'overlay' : 'docked'
}

export function defaultPaneWidthsForViewport(viewportWidth: number): {
  left: number
  right: number
} {
  if (viewportWidth >= ULTRA_WIDE_BREAKPOINT) {
    return { left: 304, right: 520 }
  }

  if (viewportWidth >= WIDE_BREAKPOINT) {
    return { left: 280, right: 420 }
  }

  return { left: 256, right: 320 }
}

function parseStoredWidth(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }

  return clamp(value, min, max)
}

export function parseStoredPaneWidths(raw: string | null): StoredPaneWidths {
  if (!raw) {
    return { left: null, right: null }
  }

  try {
    const parsed: unknown = JSON.parse(raw)

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { left: null, right: null }
    }

    const record = parsed as Record<string, unknown>

    return {
      left: parseStoredWidth(record.left, LEFT_PANE_MIN, LEFT_PANE_MAX),
      right: parseStoredWidth(record.right, RIGHT_PANE_MIN, RIGHT_PANE_MAX),
    }
  } catch {
    return { left: null, right: null }
  }
}

export function serializeStoredPaneWidths(widths: StoredPaneWidths): string {
  return JSON.stringify({
    left: widths.left,
    right: widths.right,
  })
}

export function createWorkspaceLayoutState(options: {
  viewportWidth: number
  storedWidths?: StoredPaneWidths
}): WorkspaceLayoutState {
  const { viewportWidth, storedWidths } = options

  return {
    viewportWidth,
    leftOpen: viewportWidth >= DOCKED_BREAKPOINT,
    rightOpen: viewportWidth >= CHAT_DEFAULT_OPEN_BREAKPOINT,
    savedLeftWidth: storedWidths?.left ?? null,
    savedRightWidth: storedWidths?.right ?? null,
    draggingPane: null,
    focusRestoreTarget: null,
  }
}

export type WorkspaceLayoutAction =
  | { type: 'setPaneOpen'; pane: WorkspacePane; open: boolean }
  | { type: 'togglePane'; pane: WorkspacePane }
  | { type: 'dismissOverlay' }
  | { type: 'viewportResized'; viewportWidth: number }
  | { type: 'dragStarted'; pane: WorkspacePane }
  | { type: 'dragEnded' }
  | { type: 'resizePane'; pane: WorkspacePane; width: number }
  | { type: 'resetPaneWidth'; pane: WorkspacePane }

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function workspaceLayoutReducer(
  state: WorkspaceLayoutState,
  action: WorkspaceLayoutAction,
): WorkspaceLayoutState {
  switch (action.type) {
    case 'setPaneOpen':
      return setPaneOpen(state, action.pane, action.open)
    case 'togglePane': {
      const currentOpen = action.pane === 'left' ? state.leftOpen : state.rightOpen

      return setPaneOpen(state, action.pane, !currentOpen)
    }
    case 'dismissOverlay':
      return {
        ...state,
        leftOpen: false,
        rightOpen: false,
      }
    case 'viewportResized': {
      const wasOverlay = layoutModeForViewport(state.viewportWidth) === 'overlay'
      const isOverlay = layoutModeForViewport(action.viewportWidth) === 'overlay'

      if (!wasOverlay && isOverlay) {
        return {
          ...state,
          viewportWidth: action.viewportWidth,
          leftOpen: false,
          rightOpen: false,
          draggingPane: null,
        }
      }

      return {
        ...state,
        viewportWidth: action.viewportWidth,
      }
    }
    case 'dragStarted':
      if (layoutModeForViewport(state.viewportWidth) === 'overlay') {
        return state
      }

      return {
        ...state,
        draggingPane: action.pane,
      }
    case 'dragEnded':
      if (state.draggingPane === null) {
        return state
      }

      return {
        ...state,
        draggingPane: null,
      }
    case 'resizePane':
      return resizePane(state, action.pane, action.width)
    case 'resetPaneWidth':
      if (action.pane === 'left') {
        return {
          ...state,
          savedLeftWidth: null,
        }
      }

      return {
        ...state,
        savedRightWidth: null,
      }
  }
}

function resizePane(
  state: WorkspaceLayoutState,
  pane: WorkspacePane,
  requestedWidth: number,
): WorkspaceLayoutState {
  if (layoutModeForViewport(state.viewportWidth) === 'overlay') {
    return state
  }

  const resolved = resolveWorkspaceLayout(state)

  if (pane === 'left') {
    return {
      ...state,
      savedLeftWidth: clamp(requestedWidth, LEFT_PANE_MIN, resolved.effectiveLeftMax),
    }
  }

  return {
    ...state,
    savedRightWidth: clamp(requestedWidth, RIGHT_PANE_MIN, resolved.effectiveRightMax),
  }
}

function setPaneOpen(
  state: WorkspaceLayoutState,
  pane: WorkspacePane,
  open: boolean,
): WorkspaceLayoutState {
  const isOverlay = layoutModeForViewport(state.viewportWidth) === 'overlay'
  const trigger: FocusRestoreTarget = pane === 'left' ? 'left-toggle' : 'right-toggle'

  if (isOverlay && open) {
    return {
      ...state,
      leftOpen: pane === 'left',
      rightOpen: pane === 'right',
      focusRestoreTarget: trigger,
    }
  }

  if (pane === 'left') {
    return {
      ...state,
      leftOpen: open,
      focusRestoreTarget: open ? 'left-toggle' : state.focusRestoreTarget,
    }
  }

  return {
    ...state,
    rightOpen: open,
    focusRestoreTarget: open ? 'right-toggle' : state.focusRestoreTarget,
  }
}

function fitDockedWidths(
  viewportWidth: number,
  leftOpen: boolean,
  rightOpen: boolean,
  desiredLeft: number,
  desiredRight: number,
): { leftWidth: number; rightWidth: number } {
  const budget = Math.max(0, viewportWidth - MAIN_PANE_MIN)

  if (leftOpen && rightOpen && desiredLeft + desiredRight > budget) {
    const excess = desiredLeft + desiredRight - budget
    const leftSlack = Math.max(0, desiredLeft - LEFT_PANE_MIN)
    const rightSlack = Math.max(0, desiredRight - RIGHT_PANE_MIN)
    const totalSlack = leftSlack + rightSlack

    if (totalSlack >= excess && totalSlack > 0) {
      const leftReduction = Math.round(excess * (leftSlack / totalSlack))
      const rightReduction = excess - leftReduction

      return {
        leftWidth: desiredLeft - leftReduction,
        rightWidth: desiredRight - rightReduction,
      }
    }

    const total = desiredLeft + desiredRight
    const leftWidth = total > 0 ? Math.floor((desiredLeft / total) * budget) : 0

    return {
      leftWidth,
      rightWidth: Math.max(0, budget - leftWidth),
    }
  }

  if (leftOpen && !rightOpen && desiredLeft > budget) {
    return { leftWidth: budget, rightWidth: desiredRight }
  }

  if (!leftOpen && rightOpen && desiredRight > budget) {
    return { leftWidth: desiredLeft, rightWidth: budget }
  }

  return { leftWidth: desiredLeft, rightWidth: desiredRight }
}

function effectivePaneMax(
  viewportWidth: number,
  min: number,
  max: number,
  otherOccupied: number,
): number {
  return Math.max(min, Math.min(max, viewportWidth - MAIN_PANE_MIN - otherOccupied))
}

export function resolveWorkspaceLayout(state: WorkspaceLayoutState): ResolvedWorkspaceLayout {
  const mode = layoutModeForViewport(state.viewportWidth)
  const defaults = defaultPaneWidthsForViewport(state.viewportWidth)
  const desiredLeft = clamp(state.savedLeftWidth ?? defaults.left, LEFT_PANE_MIN, LEFT_PANE_MAX)
  const desiredRight = clamp(
    state.savedRightWidth ?? defaults.right,
    RIGHT_PANE_MIN,
    RIGHT_PANE_MAX,
  )
  const fitted =
    mode === 'docked'
      ? fitDockedWidths(
          state.viewportWidth,
          state.leftOpen,
          state.rightOpen,
          desiredLeft,
          desiredRight,
        )
      : { leftWidth: desiredLeft, rightWidth: desiredRight }
  const occupiedLeft = mode === 'docked' && state.leftOpen ? fitted.leftWidth : 0
  const occupiedRight = mode === 'docked' && state.rightOpen ? fitted.rightWidth : 0

  return {
    mode,
    leftOpen: state.leftOpen,
    rightOpen: state.rightOpen,
    leftWidth: fitted.leftWidth,
    rightWidth: fitted.rightWidth,
    effectiveLeftMax: effectivePaneMax(
      state.viewportWidth,
      LEFT_PANE_MIN,
      LEFT_PANE_MAX,
      occupiedRight,
    ),
    effectiveRightMax: effectivePaneMax(
      state.viewportWidth,
      RIGHT_PANE_MIN,
      RIGHT_PANE_MAX,
      occupiedLeft,
    ),
    mainWidth: Math.max(0, state.viewportWidth - occupiedLeft - occupiedRight),
    showResizeHandles: {
      left: mode === 'docked' && state.leftOpen,
      right: mode === 'docked' && state.rightOpen,
    },
    showBackdrop: mode === 'overlay' && (state.leftOpen || state.rightOpen),
    draggingPane: state.draggingPane,
    focusRestoreTarget: state.focusRestoreTarget,
  }
}
