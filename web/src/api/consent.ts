// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
// The consent page's calls: what another app asks, and the user's answer.
import { requestHelpers, useAuthStore } from '@mochi/web'

// The consent actions act as the signed-in user, so each call carries the
// app token core requires. lib/web's store mints it and requestHelpers sends
// it; the login app's own store, which its other pages use, holds none.
let minted: Promise<void> | null = null
const token = () => (minted ??= useAuthStore.getState().initialize())

export interface ConsentAccount {
  id: string
  identifier: string
  name: string
  // The home feed posts made from apps land in, where one has been chosen.
  home: string
  // Whether the client named this account when it asked.
  hinted: boolean
}

export interface ConsentRequest {
  id: string
  client: { id: string; name: string; website: string }
  // Where the code goes: the host of the redirect, a native app's scheme, or
  // '' where the user copies the code into the app.
  destination: string
  network: string
  scope: string
  scopes: string[]
  // Whether the client asks to post, follow or otherwise write as the account.
  writes: boolean
  // Whether its posts land in a feed, the account's home feed: a Mastodon or
  // Bluesky app's do, a Matrix client's go to rooms.
  feed: boolean
  hint: string
  accounts: ConsentAccount[]
}

export interface ConsentFeed {
  id: string
  name: string
}

// Approval answers where the browser goes, or the code the user copies into
// an app that registered no redirect; refusal the address, or the error alone.
export interface ConsentApproval {
  url?: string
  code?: string
}

export interface ConsentRefusal {
  url?: string
  error?: string
}

export interface ConsentData {
  request: ConsentRequest
  feeds: ConsentFeed[]
}

export const consentApi = {
  request: async (id: string) => {
    await token()
    return requestHelpers.get<ConsentData>('-/oauth/consent/request', {
      params: { request: id },
    })
  },
  approve: async (data: {
    request: string
    account: string
    feed?: string
    create?: boolean
  }) => {
    await token()
    return requestHelpers.post<ConsentApproval>('-/oauth/consent/approve', {
      request: data.request,
      account: data.account,
      feed: data.feed ?? '',
      create: data.create ? 'true' : '',
    })
  },
  refuse: async (id: string) => {
    await token()
    return requestHelpers.post<ConsentRefusal>('-/oauth/consent/refuse', {
      request: id,
    })
  },
}
