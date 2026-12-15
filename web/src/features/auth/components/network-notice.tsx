// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { Trans } from '@lingui/react/macro'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@mochi/web'
import { useAuthStore } from '@/stores/auth-store'
import { oauthProviders } from '@/lib/oauth-providers'

// Said once a login is made, before the page leaves (the store's leave): the
// Mastodon or Bluesky account the sign-in it finished carried was not added.
// The sentence is the dialog's title, as a dialog must have one, and there is
// nothing else to say; closing it in any way goes on.
export function NetworkNotice() {
  const missed = useAuthStore((s) => s.missed)
  const next = useAuthStore((s) => s.next)
  const proceed = useAuthStore((s) => s.proceed)
  const label = oauthProviders.find((p) => p.key === missed)?.label

  return (
    <AlertDialog
      open={missed !== null && next !== null}
      onOpenChange={(open) => {
        if (!open) proceed()
      }}
    >
      <AlertDialogContent aria-describedby={undefined}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans>
              Your {label} account was not added. Sign in with it again to add
              it.
            </Trans>
          </AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction>
            <Trans>Continue</Trans>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
