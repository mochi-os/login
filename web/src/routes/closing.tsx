// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  Button,
  getErrorMessage,
  requestHelpers,
  toast,
  useFormat,
} from '@mochi/web'
import { RotateCcw } from 'lucide-react'
import { forget } from '@/lib/oauth-providers'
import { appUrl } from '@/lib/redirect'
import { AuthLayout } from '@/features/auth/auth-layout'

// Reactivation interstitial for an account pending closure (status='closing'):
// cancel the closure, or continue and sign out.

type IdentityResponse = {
  user?: { email?: string; name?: string; status?: string; purge?: number }
}

export const Route = createFileRoute('/closing')({
  // No beforeLoad guard: an /_/identity fetch here races the just-confirmed
  // session and a transient failure would bounce the user to the landing. The
  // component resolves status instead.
  component: ClosingRouteComponent,
})

function ClosingRouteComponent() {
  const { t } = useLingui()
  const { formatDate } = useFormat()
  const [purge, setPurge] = useState<number | null>(null)
  const [ready, setReady] = useState(false)
  const [working, setWorking] = useState(false)

  useEffect(() => {
    let cancelled = false
    requestHelpers
      .get<IdentityResponse>('/_/identity')
      .then((data) => {
        if (cancelled) return
        if (data.user?.status !== 'closing') {
          // Not (or no longer) closing — go to the normal destination.
          window.location.href = '/'
          return
        }
        setPurge(data.user?.purge ?? null)
        setReady(true)
      })
      .catch(() => {
        // No valid session — back to login.
        if (!cancelled) window.location.href = appUrl('')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const reactivate = async () => {
    setWorking(true)
    try {
      await requestHelpers.post('/_/auth/close/cancel', {})
      toast.success(t`Your account has been reactivated`)
      window.location.href = '/'
    } catch (error) {
      toast.error(getErrorMessage(error, t`Could not reactivate your account`))
      setWorking(false)
    }
  }

  const signOut = async () => {
    setWorking(true)
    try {
      await requestHelpers.post('/_/logout', {})
    } catch {
      // Going to login regardless — the goal is to leave this session.
    }
    // A deliberate sign-out forgets what network sign-ins this browser
    // remembers, as the shell's does.
    forget()
    window.location.href = appUrl('')
  }

  // Resolving status (or redirecting away) — render nothing rather than flash
  // the interstitial to a non-closing user.
  if (!ready) return null

  const purgeDate = purge !== null ? formatDate(new Date(purge * 1000)) : ''

  return (
    <AuthLayout>
      <div className='space-y-6'>
        <div className='space-y-2'>
          <h1 className='text-lg font-semibold tracking-tight'>
            <Trans>Your account is scheduled for deletion</Trans>
          </h1>
          <p className='text-muted-foreground text-sm break-words'>
            {purge ? (
              <Trans>
                Your account and all its data will be permanently deleted on{' '}
                {purgeDate}.
              </Trans>
            ) : (
              <Trans>Your account is scheduled for deletion.</Trans>
            )}
          </p>
        </div>

        <div className='space-y-2'>
          <Button
            type='button'
            className='w-full'
            disabled={working}
            onClick={reactivate}
          >
            <RotateCcw className='size-4' />
            <Trans>Reactivate my account</Trans>
          </Button>
          <Button
            type='button'
            variant='outline'
            className='w-full'
            disabled={working}
            onClick={signOut}
          >
            <Trans>Continue closing and sign out</Trans>
          </Button>
        </div>
      </div>
    </AuthLayout>
  )
}
