// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useEffect, useState } from 'react'
import { Trans } from '@lingui/react/macro'
import { requestHelpers, typography } from '@mochi/web'
import { Loader2 } from 'lucide-react'
import endpoints from '@/api/endpoints'

type DocumentName = 'rules' | 'terms' | 'privacy'

interface DocumentResponse {
  name: string
  html: string
}

export function DocumentPage({ name }: { name: DocumentName }) {
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    requestHelpers
      .post<DocumentResponse>(endpoints.document.get, { name })
      .then((data) => {
        if (cancelled) return
        setHtml(data.html ?? '')
      })
      .catch(() => {
        if (cancelled) return
        setError('failed')
      })
    return () => {
      cancelled = true
    }
  }, [name])

  return (
    // The background is the body's, from the theme variables, as on the landing.
    <div className='text-foreground min-h-svh'>
      <main className='mx-auto max-w-[760px] px-6 py-12'>
        {error ? (
          <p className='text-destructive'>
            <Trans>Could not load this document. Please try again later.</Trans>
          </p>
        ) : html === null ? (
          <div className='text-muted-foreground flex items-center gap-2'>
            <Loader2 className='size-4 animate-spin' />
            <span>
              <Trans>Loading...</Trans>
            </span>
          </div>
        ) : (
          <div
            className={typography}
            // Server-side rendered + sanitised by mochi.text.markdown (bluemonday).
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
      </main>
    </div>
  )
}
