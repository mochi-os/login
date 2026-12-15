// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { z } from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import {
  discardSession,
  missedNetwork,
  takeSession,
} from '@/services/auth-service'
import { methodsQuery } from '@/api/auth'
import { useAuthStore } from '@/stores/auth-store'
import { forget, release } from '@/lib/oauth-providers'
import { appUrl, safeRedirect } from '@/lib/redirect'
import { LandingPage } from '@/features/landing/landing-page'

const searchSchema = z.object({
  redirect: z.string().optional(),
  reauth: z.coerce.string().optional(),
  signedout: z.coerce.string().optional(),
  missed: z.coerce.string().optional(),
  joined: z.coerce.string().optional(),
})

export const Route = createFileRoute('/')({
  beforeLoad: async ({ search, context }) => {
    // What the page needs whoever the visitor turns out to be starts now
    // rather than after the session check below: the sign-in methods, and
    // the page's own code, which the router otherwise loads only once every
    // beforeLoad has settled. A signed-in visitor leaves by redirect and the
    // two answers go unused. On the page's first load main.tsx has already
    // asked for both, and these find them under way.
    void context.queryClient.prefetchQuery(methodsQuery)
    void (
      Route.options.component as { preload?: () => Promise<void> } | undefined
    )?.preload?.()

    const store = useAuthStore.getState()

    // Sync from cookies if not initialized (handles page refresh)
    if (!store.isInitialized) {
      store.initialize()
    }

    // If server indicated reauth is needed (suspended, expired session, etc),
    // clear auth state to break redirect loop and show login form
    if (search.reauth) {
      discardSession()
      store.clearAuth()
      return
    }

    // The store holds no token, so only the server knows whether the visitor is
    // already logged in. On the page's first load the question was asked as
    // its script loaded (main.tsx); the answer is applied only here, after the
    // reauth check above.
    const session = await takeSession()
    if (session) {
      // Account pending closure: on to the reactivation interstitial rather
      // than into the app.
      const onward = session.closing
        ? appUrl('closing')
        : session.hasIdentity
          ? safeRedirect(search.redirect)
          : appUrl(
              `identity${search.redirect ? `?redirect=${encodeURIComponent(search.redirect)}` : ''}`
            )

      // A login made by redirect that carried a pending network sign-in
      // comes here on its way (the server's network_login_redirect), with
      // no answer to say what became of it: missed, the network of one not
      // joined, or joined, the network of one joined, perhaps another tab's
      // in place of this one's. The page says, as for a login answered
      // here, that an account was not added, then goes on.
      // A visitor already signed in has finished any login the tab held a
      // network for, so it is spent here whether or not it was missed.
      const held = release()
      if (search.missed !== undefined || search.joined !== undefined) {
        const missed = missedNetwork(
          search.missed !== undefined
            ? { joined: false, network: search.missed }
            : { joined: true, network: search.joined },
          held
        )
        if (missed) {
          store.setMissed(missed)
          store.leave(() => window.location.replace(onward))
          return
        }
      }

      window.location.replace(onward)
      // Return a pending promise to prevent route from rendering
      return new Promise(() => {})
    }

    // Arrived with no session from a deliberate sign-out made where this
    // page's storage is out of reach (an app's frame, such as settings
    // revoking its own session or closing the account): forget the network
    // sign-ins this browser remembers. A visitor still signed in left above,
    // so a link carrying the mark cannot clear theirs.
    if (search.signedout) {
      forget()
    }

    // Not authenticated, allow login page to render
  },
  component: LandingPage,
  validateSearch: searchSchema,
})
