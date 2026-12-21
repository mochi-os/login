// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearch } from '@tanstack/react-router'
import { passkeyLogin } from '@/services/auth-service'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  Button,
  LanguagePicker,
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  getErrorMessage,
  naturalCompare,
  toast,
} from '@mochi/web'
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Contact,
  Crown,
  GitBranch,
  Key,
  MessageSquare,
  MessagesSquare,
  Rss,
  SquareKanban,
  Store,
} from 'lucide-react'
import { methodsQuery } from '@/api/auth'
import { type OAuthProvider } from '@/api/types/auth'
import { useAuthStore } from '@/stores/auth-store'
import { oauthErrorMessage } from '@/lib/oauth-errors'
import {
  held,
  hold,
  oauthEnabled,
  oauthProviders,
  providerAsks,
  release,
  startOauth,
} from '@/lib/oauth-providers'
import { NetworkSignIn } from '@/features/auth/components/network-sign-in'
import { appUrl, further, safeRedirect } from '@/lib/redirect'
import {
  AccountSourceAdvanced,
  type AccountSource,
} from '@/features/auth/sign-in/components/account-source-advanced'
import { UserAuthForm } from '@/features/auth/sign-in/components/user-auth-form'

function MochiLogo({
  size = 32,
  className = '',
}: {
  size?: number
  className?: string
}) {
  return (
    <img
      src={appUrl('images/logo-header.png')}
      alt='Mochi'
      width={size}
      height={size}
      className={className}
    />
  )
}

export function LandingPage() {
  const { t } = useLingui()
  const search = useSearch({ from: '/' }) as Record<string, string | undefined>
  const { redirect, reauth, signedout, missed, joined } = search
  // A signed-in visitor told a network account was not added, on the way
  // from a login made by redirect (the route's missed or joined): there is
  // nothing to sign in to, and nothing the address asks of a sign-in is done.
  const telling = missed !== undefined || joined !== undefined

  const [dialogOpen, setDialogOpen] = useState(false)
  const [step, setStep] = useState<'email' | 'verification'>('email')
  // Asked for by the route before it checked the session; read here once.
  const methods = useQuery(methodsQuery)
  const passkeyEnabled = methods.data?.passkey === true
  const enabledOauth = useMemo(
    () =>
      methods.data ? oauthEnabled(methods.data) : new Set<OAuthProvider>(),
    [methods.data]
  )
  // Without a visible error a failed methods fetch looks like the server
  // simply offers no passkeys or OAuth.
  const methodsFailed = methods.isError
  const [oauthLoading, setOauthLoading] = useState<OAuthProvider | null>(null)
  // A network provider asks for the account's server or handle first.
  const [asking, setAsking] = useState<OAuthProvider | null>(null)
  // A sign-in with a network account nobody holds yet finishes here, with the
  // email address the user gives and proves. Said whenever the tab holds one,
  // a load after the network sent the user back included, as every login the
  // tab makes then asks to add the account (joining).
  const [networkPending, setNetworkPending] = useState<OAuthProvider | null>(
    () => (telling ? null : held())
  )
  const [isPasskeyLoading, setIsPasskeyLoading] = useState(false)
  const [oauthError, setOauthError] = useState<string | null>(null)
  const [accountSource, setAccountSource] = useState<AccountSource>('none')
  const [restoreBundle, setRestoreBundle] = useState<File | null>(null)
  const [restorePassphrase, setRestorePassphrase] = useState('')

  const userEmail = useAuthStore((s) => s.user?.email)

  // reauth and signedout are one-shot signals (server bounce or auth-manager
  // logout; a deliberate sign-out from an app's frame); strip them once
  // consumed so reloads don't re-clear auth or forget a server typed since,
  // and the router's JSON search serialization doesn't rewrite them as
  // ?reauth=%221%22.
  useEffect(() => {
    // A signed-in visitor being told goes on to redirect once told.
    if ((redirect || reauth) && !telling) {
      setDialogOpen(true)
    }
    if (reauth || signedout) {
      const params = new URLSearchParams(window.location.search)
      params.delete('reauth')
      params.delete('signedout')
      const qs = params.toString()
      const next = qs
        ? `${window.location.pathname}?${qs}`
        : window.location.pathname
      window.history.replaceState({}, '', next + window.location.hash)
    }
  }, [redirect, reauth, signedout, telling])

  // Surface a callback error from the server (e.g. ?oauth_error=email_exists).
  // Stored in state and rendered as a persistent alert inside the dialog so
  // it survives the post-redirect page flash and the dialog opening.
  useEffect(() => {
    if (telling) {
      return
    }
    const params = new URLSearchParams(window.location.search)
    const network = params.get('network')
    if (network === 'mastodon' || network === 'bluesky') {
      setNetworkPending(network)
      // Held for the tab until the login completes, to say if it did not add
      // the account.
      hold(network)
      params.delete('network')
      const qs = params.toString()
      window.history.replaceState(
        {},
        '',
        (qs ? `${window.location.pathname}?${qs}` : window.location.pathname) +
          window.location.hash
      )
      setDialogOpen(true)
    }
    const err = params.get('oauth_error')

    if (!err) {
      return
    }

    const provider = params.get('provider') ?? undefined

    setOauthError(oauthErrorMessage(err, provider))

    params.delete('oauth_error')
    params.delete('provider')
    params.delete('email')

    const qs = params.toString()
    const next = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname

    window.history.replaceState({}, '', next + window.location.hash)
    setDialogOpen(true)
  }, [telling])

  const handleOauthLogin = async (provider: OAuthProvider) => {
    if (providerAsks(provider)) {
      setAsking(provider)
      return
    }
    setOauthLoading(provider)

    try {
      await startOauth(provider, { redirect })
    } catch (error) {
      setOauthLoading(null)
      toast.error(getErrorMessage(error, t`Could not start sign-in`))
    }
  }

  const handleOpenChange = (open: boolean) => {
    setDialogOpen(open)

    if (!open) {
      setStep('email')
      setOauthError(null)
      setAsking(null)
      // Closed while it said the login would add a network account: the user
      // has turned that down, so no login made later asks to add it.
      release()
      setNetworkPending(null)
      setAccountSource('none')
      setRestoreBundle(null)
      setRestorePassphrase('')
    }
  }

  const handlePasskeyLogin = async () => {
    setIsPasskeyLoading(true)

    try {
      const result = await passkeyLogin()

      if (result.mfa) {
        window.location.replace(further(redirect, result.code))
      } else {
        toast.success(t`Logged in`)

        const { hasIdentity, leave } = useAuthStore.getState()
        const targetPath = safeRedirect(redirect)

        leave(() => {
          if (hasIdentity) {
            window.location.href = targetPath
          } else {
            const identityParams =
              targetPath && targetPath !== '/'
                ? `?redirect=${encodeURIComponent(targetPath)}`
                : ''

            window.location.replace(appUrl(`identity${identityParams}`))
          }
        })
      }
    } catch (error) {
      const message = getErrorMessage(error, t`Passkey login failed`)

      if (
        typeof error === 'object' &&
        error !== null &&
        (error as { name?: string }).name === 'NotAllowedError'
      ) {
        toast.error(t`Passkey login cancelled`)
      } else {
        toast.error(message)
      }
    } finally {
      setIsPasskeyLoading(false)
    }
  }

  const openDialog = () => setDialogOpen(true)

  // The apps in the order their names take in the reader's language.
  const apps = [
    { label: t`Chat`, Icon: MessageSquare },
    { label: t`CRM`, Icon: Contact },
    { label: t`Feeds`, Icon: Rss },
    { label: t`Forums`, Icon: MessagesSquare },
    { label: t`Games`, Icon: Crown },
    { label: t`Git repositories`, Icon: GitBranch },
    { label: t`Market`, Icon: Store },
    { label: t`Projects`, Icon: SquareKanban },
    { label: t`Wikis`, Icon: BookOpen },
  ].sort((a, b) => naturalCompare(a.label, b.label))

  return (
    <div className='text-foreground relative flex min-h-svh flex-col overflow-hidden'>
      {/* Page background (colour + the theme's gentle gradient) comes from the
          body via the theme variables - see styles/index.css. */}

      {/* Top actions */}
      <header className='relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 pt-4 sm:gap-3 sm:px-6 sm:pt-5 md:justify-end lg:px-8'>
        <LanguagePicker />

        <Button
          type='button'
          variant='outline'
          onClick={openDialog}
          className='h-9'
        >
          <Trans>Sign up or log in</Trans>
          <ArrowRight className='size-4 shrink-0 rtl:rotate-180' />
        </Button>
      </header>

      {/* Hero */}
      <main className='relative z-10 flex flex-1 items-start justify-center px-4 pt-2 pb-10 sm:px-6 sm:pt-4 sm:pb-16 lg:px-8'>
        <section className='mx-auto w-full max-w-5xl text-center'>
          <div className='mb-6 flex justify-center sm:mb-8'>
            <MochiLogo
              size={120}
              className='h-24 w-24 object-contain sm:h-28 sm:w-28 lg:h-[120px] lg:w-[120px]'
            />
          </div>

          <h1 className='from-primary to-primary-light mx-auto mb-5 w-fit bg-linear-165 bg-clip-text text-[2.25rem] leading-[1.08] font-light tracking-[3px] text-transparent sm:mb-6 sm:text-5xl lg:text-[3.5rem]'>
            {/* jsx-text-ok: brand wordmark, verbatim in every locale */}
            mochi
          </h1>

          <p className='text-muted-foreground mx-auto mb-7 max-w-[820px] text-base leading-7 text-pretty sm:text-lg sm:leading-8'>
            <Trans>
              Mochi is an open source, federated, multi-user platform for
              distributed apps. Anyone can run their own server, and connect to
              any other user on the Mochi network. Anyone can create and publish
              apps. Every app is replaceable, even system ones. The server comes
              with over 20 apps, including:
            </Trans>
          </p>

          {/* Mobile: readable app cards. Desktop: compact inline list. */}
          <div className='text-muted-foreground mx-auto grid max-w-md grid-cols-2 gap-2 text-sm sm:max-w-3xl sm:grid-cols-3 sm:text-base md:flex md:max-w-5xl md:flex-wrap md:items-center md:justify-center md:gap-x-2 md:gap-y-3'>
            {apps.map(({ label, Icon }, i) => (
              <Fragment key={label}>
                {i > 0 && (
                  <span
                    aria-hidden='true'
                    className='text-muted-foreground/60 hidden md:inline'
                  >
                    ·
                  </span>
                )}

                <span className='border-border/70 bg-card/40 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 md:min-h-0 md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-0'>
                  <Icon className='size-4 shrink-0 sm:size-5' />
                  <span>{label}</span>
                </span>
              </Fragment>
            ))}
          </div>

          <p className='text-muted-foreground mx-auto mt-7 max-w-[820px] text-base leading-7 text-pretty sm:mt-8 sm:text-lg sm:leading-8'>
            <Trans>
              Create a{' '}
              <button
                type='button'
                onClick={openDialog}
                className='hover:text-primary cursor-pointer underline underline-offset-4 transition-colors'
              >
                free account
              </button>{' '}
              on our public server, run{' '}
              <a
                href='https://docs.mochi-os.org/install'
                target='_blank'
                rel='noopener noreferrer'
                className='hover:text-primary underline underline-offset-4 transition-colors'
              >
                your own server
              </a>
              , or explore the{' '}
              <a
                href='https://git.mochi-os.org/'
                target='_blank'
                rel='noopener noreferrer'
                className='hover:text-primary underline underline-offset-4 transition-colors'
              >
                source code
              </a>
              .
            </Trans>
          </p>
        </section>
      </main>

      {/* Login dialog */}
      <ResponsiveDialog open={dialogOpen} onOpenChange={handleOpenChange}>
        <ResponsiveDialogContent
          className='sm:max-w-[420px]'
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>
              {step === 'verification' && userEmail ? (
                userEmail
              ) : (
                <Trans>Sign up or log in</Trans>
              )}
            </ResponsiveDialogTitle>
          </ResponsiveDialogHeader>

          {(oauthError || methodsFailed) && (
            <div className='border-destructive/50 bg-destructive/10 text-destructive flex items-start gap-2 rounded-md border p-3 text-sm'>
              <AlertCircle className='mt-0.5 h-4 w-4 shrink-0' />
              <span>
                {oauthError ??
                  t`Could not load sign-in methods. Reload to try again.`}
              </span>
            </div>
          )}

          {networkPending && step === 'email' && (
            <p className='text-muted-foreground text-sm'>
              <Trans>
                Enter your email address to finish signing in with{' '}
                {oauthProviders.find((p) => p.key === networkPending)?.label}.
              </Trans>
            </p>
          )}

          <UserAuthForm
            redirectTo={redirect}
            step={step}
            setStep={setStep}
            onPasskeyLogin={handlePasskeyLogin}
            disabled={oauthLoading !== null || isPasskeyLoading}
            restoreBundle={accountSource === 'restore' ? restoreBundle : null}
            restorePassphrase={
              accountSource === 'restore' ? restorePassphrase : ''
            }
          />

          {(passkeyEnabled || enabledOauth.size > 0) && step === 'email' && (
            <>
              <div className='relative'>
                <div className='absolute inset-0 flex items-center'>
                  <span className='w-full border-t' />
                </div>

                <div className='relative flex justify-center text-xs uppercase'>
                  <span className='bg-background text-muted-foreground px-2 py-2'>
                    <Trans>Or log in with</Trans>
                  </span>
                </div>
              </div>

              {asking ? (
                <NetworkSignIn
                  provider={asking}
                  redirect={redirect}
                  onCancel={() => setAsking(null)}
                />
              ) : (
              <div className='space-y-2'>
                {passkeyEnabled && (
                  <Button
                    variant='outline'
                    className='w-full justify-start'
                    onClick={handlePasskeyLogin}
                    loading={isPasskeyLoading}
                    disabled={oauthLoading !== null}
                    icon={<Key className='me-2 h-5 w-5' />}
                  >
                    <Trans>Passkey</Trans>
                  </Button>
                )}

                {oauthProviders
                  .filter((provider) => enabledOauth.has(provider.key))
                  .map(({ key, label, Icon }) => (
                    <Button
                      key={key}
                      type='button'
                      variant='outline'
                      className='w-full justify-start'
                      aria-label={t`Log in with ${label}`}
                      onClick={() => handleOauthLogin(key)}
                      loading={oauthLoading === key}
                      disabled={oauthLoading !== null || isPasskeyLoading}
                      icon={<Icon className='me-2 h-5 w-5' />}
                    >
                      {label}
                    </Button>
                  ))}
              </div>
              )}
            </>
          )}

          {step === 'email' && (
            <AccountSourceAdvanced
              source={accountSource}
              onSourceChange={setAccountSource}
              restoreBundle={restoreBundle}
              onRestoreBundleChange={setRestoreBundle}
              restorePassphrase={restorePassphrase}
              onRestorePassphraseChange={setRestorePassphrase}
              disabled={oauthLoading !== null || isPasskeyLoading}
            />
          )}

          {step === 'email' && (
            <p className='text-muted-foreground space-x-2 pt-2 text-center text-xs'>
              <a
                href={appUrl('rules')}
                className='hover:text-foreground transition-colors'
              >
                <Trans>Server rules</Trans>
              </a>

              <span aria-hidden='true'>·</span>

              <a
                href={appUrl('terms')}
                className='hover:text-foreground transition-colors'
              >
                <Trans>Terms and conditions</Trans>
              </a>

              <span aria-hidden='true'>·</span>

              <a
                href={appUrl('privacy')}
                className='hover:text-foreground transition-colors'
              >
                <Trans>Privacy</Trans>
              </a>
            </p>
          )}
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </div>
  )
}
