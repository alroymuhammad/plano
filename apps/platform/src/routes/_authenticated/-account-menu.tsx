import { Avatar, AvatarFallback } from '@plano/ui/components/avatar'
import { Button } from '@plano/ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@plano/ui/components/dropdown-menu'

function getAccountInitial(label: string): string {
  const trimmed = label.trim()

  if (!trimmed) {
    return 'A'
  }

  return trimmed[0].toUpperCase()
}

export function AccountMenu({
  email,
  name,
  signingOut,
  onSignOut,
}: {
  email: string
  name: string
  signingOut: boolean
  onSignOut: () => void
}) {
  const trimmedEmail = email.trim()
  const trimmedName = name.trim()
  const accountLabel = trimmedEmail || trimmedName || 'Account'
  const accountInitial = getAccountInitial(accountLabel)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 min-w-0 flex-1 justify-start gap-2 px-1.5 text-left text-[#0F1E2E] transition-[background-color,transform] duration-[150ms] ease-out hover:bg-[#E2EBF3] active:scale-[0.98] motion-reduce:active:scale-100"
        >
          <Avatar size="sm" className="shrink-0">
            <AvatarFallback className="bg-[#1B3B5C] text-xs font-semibold text-white">
              {accountInitial}
            </AvatarFallback>
          </Avatar>
          <span className="truncate text-sm font-medium text-[#0F1E2E] 2xl:text-[15px]">
            {accountLabel}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60 border-[#D6E0EA] bg-white">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col gap-0.5">
            <span className="truncate text-xs font-semibold text-[#0F1E2E]">{accountLabel}</span>
            {trimmedEmail && trimmedName && (
              <span className="truncate text-xs text-[#5E7287]">{trimmedName}</span>
            )}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-[#E6EDF4]" />
        <DropdownMenuItem
          disabled={signingOut}
          onClick={onSignOut}
          className="cursor-pointer text-[#1E3145] focus:bg-[#EFF4F8] focus:text-[#0F1E2E]"
        >
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
