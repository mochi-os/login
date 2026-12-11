// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import configuration from '@mochi/web/configuration/vite'

// The sign-in page never loads in the shell's frame: native modules.
export default configuration({
  directory: __dirname,
  base: '/login/',
  frame: false,
})
