// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useState } from 'react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate, useSearch, Link } from '@tanstack/react-router'
import {
  completeMfa,
  completeMfaMultiple,
  passkeyLogin,
} from '@/services/auth-service'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  Button,
  Form,
  FormField,
  FormItem,
  FormControl,
  FormMessage,
  InputOTP,
  InputOTPGroup,
  toast,
  getErrorMessage,
  InputOTPSlot,
  Input,
} from '@mochi/web'
import {
  ArrowLeft,
  ArrowRight,
  Smartphone,
  Key,
  Mail,
  Globe,
} from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { authErrorCode } from '@/lib/auth-error'
import { safeRedirect } from '@/lib/redirect'
import { OauthButtons } from '@/features/auth/components/oauth-buttons'
import { AuthLayout } from '../auth-layout'

const mfaSchema = z.object({
  emailCode: z.string().optional(),
  totpCode: z.string().optional(),
})

export function Mfa() {
  // Read the requested destination from the route search (the recovery
  // component does the same) so it survives MFA completion and cancel. Typed
  // by route id rather than by importing the route module: routes/codes.tsx
  // imports this component, so the other direction would be a cycle.
  const { redirect: redirectTo, code } = useSearch({ from: '/codes' })
  const { t } = useLingui()
  const navigate = useNavigate()
  const { mfa, clearMfa, user } = useAuthStore()
  const [isLoading, setIsLoading] = useState(false)
  // Why the server emailed no code where the email factor remains: from the
  // address, and from a passkey completed here, which sends one again.
  const [reason, setReason] = useState(code)

  const remaining = mfa.remaining || []
  const needsEmail = remaining.includes('email')
  const needsTotp = remaining.includes('totp')
  const needsPasskey = remaining.includes('passkey')
  const needsOauth = remaining.includes('oauth')

  // Said in place of asking for the emailed code, as none is on its way. One
  // whole sentence for each reason the server gives.
  const unsent = (() => {
    if (!needsEmail || !reason) return null
    switch (reason) {
      case 'too_many_codes':
        return t`No code was sent: too many codes have been asked for. Try again later.`
      case 'unable_to_send':
        return t`No code was sent: the email could not be sent. Try again later.`
      case 'email_disabled':
        return t`No code was sent: this server does not send login codes by email.`
      case 'signup_disabled':
        return t`No code was sent: this server is not taking new accounts.`
      case 'invalid_email':
        return t`No code was sent: the email address is not valid.`
    }
    return t`No code was sent.`
  })()

  const form = useForm<z.infer<typeof mfaSchema>>({
    resolver: zodResolver(mfaSchema),
    defaultValues: { emailCode: '', totpCode: '' },
  })

  const handleSuccess = async () => {
    const store = useAuthStore.getState()
    const targetPath = safeRedirect(redirectTo)

    store.leave(() => {
      if (store.hasIdentity) {
        window.location.href = targetPath
      } else {
        navigate({
          to: '/identity',
          search: { redirect: targetPath },
          replace: true,
        })
      }
    })
  }

  const handleCancel = () => {
    clearMfa()
    navigate({
      to: '/',
      search: redirectTo && redirectTo !== '/' ? { redirect: redirectTo } : {},
      replace: true,
    })
  }

  // Run the passkey ceremony; the server folds it into this partial, so the
  // response either completes the login or returns the factors still needed
  // (which passkeyLogin already writes to the store).
  const handlePasskeyAuth = async () => {
    setIsLoading(true)
    try {
      const result = await passkeyLogin()
      if (!result.mfa) {
        await handleSuccess()
      } else {
        setReason(result.code)
      }
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        (error as { name?: string }).name === 'NotAllowedError'
      ) {
        toast.error(t`Passkey login cancelled`)
      } else {
        toast.error(getErrorMessage(error, t`Passkey login failed`))
      }
    } finally {
      setIsLoading(false)
    }
  }

  async function onSubmit(data: z.infer<typeof mfaSchema>) {
    setIsLoading(true)

    try {
      // When both email and TOTP are required, validate both atomically
      if (needsEmail && needsTotp) {
        if (!data.emailCode || !data.totpCode) {
          toast.error(t`Invalid code`, {
            description: t`Please check your codes and try again.`,
          })
          return
        }

        const result = await completeMfaMultiple({
          email_code: data.emailCode,
          totp_code: data.totpCode,
        })

        if (result.mfa && result.remaining) {
          // More methods required (passkey?)
          return
        }

        await handleSuccess()
        return
      }

      // Handle email-only verification
      if (needsEmail && data.emailCode) {
        const result = await completeMfa('email', data.emailCode)

        if (result.mfa && result.remaining) {
          return
        }

        await handleSuccess()
        return
      }

      // Handle TOTP-only verification
      if (needsTotp && data.totpCode) {
        const result = await completeMfa('totp', data.totpCode)

        if (result.mfa && result.remaining) {
          return
        }

        await handleSuccess()
      }
    } catch (error) {
      const code = authErrorCode(error)
      if (code === 'suspended') {
        toast.error(t`Account suspended`, {
          description: getErrorMessage(
            error,
            t`Your account has been suspended.`
          ),
        })
      } else if (code === 'session_expired') {
        // The partial lives five minutes on the server; once it has lapsed no
        // code can complete it, so start the login over rather than asking
        // for another code.
        toast.error(t`Login session expired, please try again`)
        handleCancel()
      } else {
        toast.error(t`Invalid code`, {
          description: t`Please check your code and try again.`,
        })
      }
    } finally {
      setIsLoading(false)
    }
  }

  // One whole message for each case the server can ask: a factor alone in
  // its own sentence, and more than one in a sentence naming none, since each
  // factor's block below is then labelled. Translated nouns joined into one
  // sentence read wrongly wherever a word agrees with its noun, and the list
  // separator is not a comma everywhere.
  const getDescription = () => {
    const count = [needsEmail, needsTotp, needsPasskey, needsOauth].filter(
      Boolean
    ).length
    if (count > 1) return t`Complete each step below`
    if (needsEmail) return unsent ?? t`Enter the code from your email`
    if (needsTotp) return t`Enter the code from your authenticator app`
    if (needsPasskey) return t`Use your passkey`
    if (needsOauth) return t`Verify with your linked account`
    return t`Complete verification to continue`
  }

  return (
    <AuthLayout>
      <Card className='gap-4'>
        <CardHeader>
          <CardDescription>{getDescription()}</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className='grid gap-4'>
              {needsEmail && (
                <FormField
                  control={form.control}
                  name='emailCode'
                  render={({ field }) => (
                    <FormItem>
                      {(needsTotp || needsPasskey || needsOauth) && (
                        <div className='mb-2 flex items-center gap-2 text-sm font-medium'>
                          <Mail className='h-4 w-4' />
                          <span>
                            <Trans>Email code</Trans>
                          </span>
                        </div>
                      )}
                      {unsent && (needsTotp || needsPasskey || needsOauth) && (
                        <p className='text-muted-foreground text-sm'>
                          {unsent}
                        </p>
                      )}
                      <FormControl>
                        <Input
                          className='text-center font-mono tracking-wider'
                          autoComplete='one-time-code'
                          autoCorrect='off'
                          spellCheck={false}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              {needsTotp && (
                <FormField
                  control={form.control}
                  name='totpCode'
                  render={({ field }) => (
                    <FormItem className='flex flex-col items-center'>
                      {(needsEmail || needsPasskey || needsOauth) && (
                        <div className='mb-2 flex items-center gap-2 self-start text-sm font-medium'>
                          <Smartphone className='h-4 w-4' />
                          <span>
                            <Trans>Authenticator code</Trans>
                          </span>
                        </div>
                      )}
                      <FormControl>
                        <InputOTP
                          maxLength={6}
                          value={field.value}
                          onChange={field.onChange}
                          disabled={isLoading}
                        >
                          <InputOTPGroup>
                            <InputOTPSlot index={0} />
                            <InputOTPSlot index={1} />
                            <InputOTPSlot index={2} />
                            <InputOTPSlot index={3} />
                            <InputOTPSlot index={4} />
                            <InputOTPSlot index={5} />
                          </InputOTPGroup>
                        </InputOTP>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              {needsPasskey && (
                <div className='space-y-2'>
                  {(needsEmail || needsTotp || needsOauth) && (
                    <div className='mb-2 flex items-center gap-2 text-sm font-medium'>
                      <Key className='h-4 w-4' />
                      <span>
                        <Trans>Passkey</Trans>
                      </span>
                    </div>
                  )}
                  <Button
                    type='button'
                    variant='outline'
                    className='w-full'
                    onClick={handlePasskeyAuth}
                    loading={isLoading}
                    trailingIcon={<Key />}
                  >
                    <Trans>Verify with passkey</Trans>
                  </Button>
                </div>
              )}

              {needsOauth && (
                <div className='space-y-2'>
                  {(needsEmail || needsTotp || needsPasskey) && (
                    <div className='mb-2 flex items-center gap-2 text-sm font-medium'>
                      <Globe className='h-4 w-4' />
                      <span>
                        <Trans>Linked account</Trans>
                      </span>
                    </div>
                  )}
                  <OauthButtons email={user?.email} redirect={redirectTo} />
                </div>
              )}

              {(needsEmail || needsTotp) && (
                <Button
                  type='submit'
                  className='w-full'
                  loading={isLoading}
                  trailingIcon={<ArrowRight className='rtl:rotate-180' />}
                >
                  <Trans>Log in</Trans>
                </Button>
              )}

              <Button
                type='button'
                variant='ghost'
                onClick={handleCancel}
                className='w-full'
                disabled={isLoading}
              >
                <Trans>Start again</Trans>
                <ArrowLeft className='rtl:rotate-180' />
              </Button>
            </form>

            <div className='pt-4 text-center'>
              <Link
                to='/recovery'
                search={
                  redirectTo && redirectTo !== '/'
                    ? { redirect: redirectTo }
                    : {}
                }
                className='text-muted-foreground/70 hover:text-muted-foreground text-xs underline-offset-4 hover:underline'
              >
                <Trans>Lost access? Use a recovery code</Trans>
              </Link>
            </div>
          </Form>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
