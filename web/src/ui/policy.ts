import { config } from 'zod/v4/core'

// The page policy forbids eval. Without this, the schema library tries it once and the browser reports a violation.
config({ jitless: true })
