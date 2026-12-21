// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
// The library's own reader and writer of the profile cookie, which every app's
// sign-out clears, so the two cannot drift.
import {
  clearProfileCookie,
  mergeProfileCookie,
  readProfileCookie,
} from '@mochi/web/lib/profile-cookie'
import { create } from 'zustand'
import { type AuthUser, type OAuthProvider } from '@/api/types/auth'

interface MfaState {
  required: boolean
  partial: string
  remaining: string[]
}

interface AuthState {
  user: AuthUser | null
  isInitialized: boolean
  hasIdentity: boolean
  mfa: MfaState
  // The network whose account the login just made did not add: the login
  // answered joined false for the sign-in this tab held (oauth-providers
  // hold). While it is set, leave keeps the page's way onward in next until
  // the user has read so (network-notice).
  missed: OAuthProvider | null
  next: (() => void) | null

  setAuth: (user: AuthUser | null) => void
  setUser: (user: AuthUser | null) => void
  clearAuth: () => void
  initialize: () => void
  setIdentity: (name: string) => void
  clearIdentity: () => void
  setMfa: (partial: string, remaining: string[]) => void
  clearMfa: () => void
  setMissed: (network: OAuthProvider | null) => void
  leave: (go: () => void) => void
  proceed: () => void
}

export const useAuthStore = create<AuthState>()((set, get) => {
  const initialProfile = readProfileCookie()

  return {
    user: null,
    isInitialized: false,
    hasIdentity: Boolean(initialProfile.name),
    mfa: { required: false, partial: '', remaining: [] },
    missed: null,
    next: null,

    setAuth: (user) => {
      // Only update cookie fields that were actually supplied. Passing
      // null would delete the field — we must not erase the OAuth-seeded
      // name just because the server's /_/identity response omitted it.
      mergeProfileCookie({
        email: user?.email,
        name: user?.name,
      })

      set({
        user,
        hasIdentity: Boolean(user?.name),
        isInitialized: true,
      })
    },

    // Profile data only; setUser never marks the session confirmed - use
    // setAuth once the server has. clearAuth is for explicit paths (logout,
    // ?reauth, abandonSignup), never a bare 401.
    setUser: (user) => {
      mergeProfileCookie({
        email: user?.email,
        name: user?.name,
      })
      set({ user })
    },

    clearAuth: () => {
      clearProfileCookie()

      set({
        user: null,
        hasIdentity: false,
        isInitialized: true,
        mfa: { required: false, partial: '', remaining: [] },
      })
    },

    initialize: () => {
      const profile = readProfileCookie()
      set({
        // The cookie is the only login state that survives a page load, so
        // user is restored from it too — the recovery and MFA pages read the
        // email after a mid-flow reload, when memory is gone but the cookie
        // is not.
        user:
          profile.email || profile.name
            ? {
                ...(profile.email ? { email: profile.email } : {}),
                ...(profile.name ? { name: profile.name } : {}),
              }
            : null,
        hasIdentity: Boolean(profile.name),
        isInitialized: true,
      })
    },

    setIdentity: (name) => {
      mergeProfileCookie({
        name,
      })
      set({
        hasIdentity: Boolean(name),
      })
    },

    clearIdentity: () => {
      // Clearing identity state must NOT wipe the profile cookie: the cookie
      // is the OAuth-provided prefill that seeds /login/identity. It is only
      // removed when the user explicitly logs out (clearAuth).
      set({
        hasIdentity: false,
      })
    },

    setMfa: (partial, remaining) => {
      set({
        mfa: { required: true, partial, remaining },
      })
    },

    clearMfa: () => {
      set({
        mfa: { required: false, partial: '', remaining: [] },
      })
    },

    setMissed: (network) => {
      set({ missed: network })
    },

    // Every way a completed login leaves the page goes through here: at once,
    // or, when the login did not add the network account, once the user has
    // read so.
    leave: (go) => {
      if (get().missed) {
        set({ next: go })
      } else {
        go()
      }
    },

    // The notice read: drop it and go on.
    proceed: () => {
      const { next } = get()
      set({ missed: null, next: null })
      next?.()
    },
  }
})
