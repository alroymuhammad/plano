import { Button } from '@plano/ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@plano/ui/components/dropdown-menu'
import { Separator } from '@plano/ui/components/separator'
import { Toggle } from '@plano/ui/components/toggle'
import type { Editor } from '@tiptap/react'
import { useEditorState } from '@tiptap/react'
import { Bold, ChevronDown, Italic, List, ListOrdered } from 'lucide-react'
import { useRef, type MouseEvent } from 'react'

type Chain = ReturnType<Editor['chain']>
type FormatState = {
  style: 'subheading' | 'normal'
  bold: boolean
  italic: boolean
  bulletList: boolean
  orderedList: boolean
  canBold: boolean
  canItalic: boolean
  canBulletList: boolean
  canOrderedList: boolean
}

const IDLE: FormatState = {
  style: 'normal',
  bold: false,
  italic: false,
  bulletList: false,
  orderedList: false,
  canBold: false,
  canItalic: false,
  canBulletList: false,
  canOrderedList: false,
}

/** Focuses the editor synchronously, so typing continues straight after a toolbar click. */
function runCommand(editor: Editor | null, command: (chain: Chain) => Chain) {
  if (!editor) {
    return
  }

  editor.view.focus()
  command(editor.chain()).run()
}

/** A press on a control must not take focus from the editor, or the selection is lost. */
function keepEditorFocus(event: MouseEvent) {
  event.preventDefault()
}

const CONTROL_CLASS =
  'transition-[background-color,transform] duration-[120ms] ease-out active:scale-[0.97] motion-reduce:active:scale-100'

function FormatControls({
  editor,
  state,
  disabled,
}: {
  editor: Editor | null
  state: FormatState
  disabled: boolean
}) {
  /* The style is applied once the menu has closed: while it is open, its focus trap pulls focus back into it. */
  const pendingStyle = useRef<'subheading' | 'normal' | null>(null)
  const off = !editor || disabled

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            disabled={off}
            onMouseDown={keepEditorFocus}
            className={`h-8 w-36 justify-between gap-2 px-2.5 text-xs font-medium text-[#1B3B5C] hover:bg-[#EFF4F8] hover:text-[#142D47] ${CONTROL_CLASS}`}
          >
            <span>{state.style === 'subheading' ? 'Subheading' : 'Normal text'}</span>
            <ChevronDown className="size-3.5 text-[#5E7287]" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="w-48 border-[#D6E0EA] bg-white ease-out motion-reduce:zoom-in-100 motion-reduce:zoom-out-100 motion-reduce:[--tw-enter-translate-x:0px]! motion-reduce:[--tw-enter-translate-y:0px]!"
          onCloseAutoFocus={(event) => {
            const style = pendingStyle.current

            if (style === null) {
              return
            }

            event.preventDefault()
            pendingStyle.current = null
            runCommand(editor, (chain) =>
              style === 'subheading' ? chain.setHeading({ level: 2 }) : chain.setParagraph(),
            )
          }}
        >
          <DropdownMenuRadioGroup
            value={state.style}
            onValueChange={(value) => {
              pendingStyle.current = value === 'subheading' ? 'subheading' : 'normal'
            }}
          >
            <DropdownMenuRadioItem
              value="subheading"
              className="text-[20px] leading-[1.35] font-semibold tracking-[-0.01em] text-[#0F1E2E]"
            >
              Subheading
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem
              value="normal"
              className="text-[16px] leading-[1.7] font-normal text-[#0F1E2E]"
            >
              Normal text
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <Separator orientation="vertical" className="mx-1 h-4 bg-[#D6E0EA]" />

      <Toggle
        aria-label="Bold"
        title="Bold (⌘B / Ctrl+B)"
        pressed={state.bold}
        disabled={off || !state.canBold}
        onMouseDown={keepEditorFocus}
        onClick={() => runCommand(editor, (chain) => chain.toggleBold())}
        className={`size-8 text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] data-[state=on]:bg-[#E2EBF3] data-[state=on]:text-[#0F1E2E] data-[state=on]:transition-none ${CONTROL_CLASS}`}
      >
        <Bold className="size-4" aria-hidden="true" />
      </Toggle>
      <Toggle
        aria-label="Italic"
        title="Italic (⌘I / Ctrl+I)"
        pressed={state.italic}
        disabled={off || !state.canItalic}
        onMouseDown={keepEditorFocus}
        onClick={() => runCommand(editor, (chain) => chain.toggleItalic())}
        className={`size-8 text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] data-[state=on]:bg-[#E2EBF3] data-[state=on]:text-[#0F1E2E] data-[state=on]:transition-none ${CONTROL_CLASS}`}
      >
        <Italic className="size-4" aria-hidden="true" />
      </Toggle>

      <Separator orientation="vertical" className="mx-1 h-4 bg-[#D6E0EA]" />

      <Toggle
        aria-label="Bulleted list"
        title="Bulleted list (⌘⇧8 / Ctrl+Shift+8)"
        pressed={state.bulletList}
        disabled={off || !state.canBulletList}
        onMouseDown={keepEditorFocus}
        onClick={() => runCommand(editor, (chain) => chain.toggleBulletList())}
        className={`size-8 text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] data-[state=on]:bg-[#E2EBF3] data-[state=on]:text-[#0F1E2E] data-[state=on]:transition-none ${CONTROL_CLASS}`}
      >
        <List className="size-4" aria-hidden="true" />
      </Toggle>
      <Toggle
        aria-label="Numbered list"
        title="Numbered list (⌘⇧7 / Ctrl+Shift+7)"
        pressed={state.orderedList}
        disabled={off || !state.canOrderedList}
        onMouseDown={keepEditorFocus}
        onClick={() => runCommand(editor, (chain) => chain.toggleOrderedList())}
        className={`size-8 text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E] data-[state=on]:bg-[#E2EBF3] data-[state=on]:text-[#0F1E2E] data-[state=on]:transition-none ${CONTROL_CLASS}`}
      >
        <ListOrdered className="size-4" aria-hidden="true" />
      </Toggle>
    </>
  )
}

/** Reads the editor's state only while there is an editor, so the hook never sees null. */
function LiveFormatControls({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      style: editor.isActive('heading', { level: 2 }) ? 'subheading' : 'normal',
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      canBold: editor.can().toggleBold(),
      canItalic: editor.can().toggleItalic(),
      canBulletList: editor.can().toggleBulletList(),
      canOrderedList: editor.can().toggleOrderedList(),
    }),
  }) as FormatState

  return <FormatControls editor={editor} state={state} disabled={disabled} />
}

/**
 * Formatting controls for the workspace top bar. Rendered in the same place before the editor exists,
 * disabled, so the bar does not shift when the editor mounts. Hidden below md; shortcuts still work there.
 */
export function DocumentFormatToolbar({
  editor,
  disabled,
}: {
  editor: Editor | null
  disabled: boolean
}) {
  return (
    <div
      role="toolbar"
      aria-label="Document formatting"
      className="hidden items-center gap-1 md:flex"
    >
      {editor ? (
        <LiveFormatControls editor={editor} disabled={disabled} />
      ) : (
        <FormatControls editor={null} state={IDLE} disabled={disabled} />
      )}
    </div>
  )
}
