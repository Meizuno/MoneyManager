import { z } from 'zod'

// Required environment configuration, validated once at startup by
// server/plugins/validate-env. Kept in its own module (no Nitro
// auto-imports) so it can be unit-tested directly.
//
// Unknown keys are ignored — process.env carries hundreds of unrelated
// vars. Only the keys an instance cannot boot without are listed here.
export const envSchema = z.object({
  NUXT_DATABASE_URL: z.string().min(1, 'NUXT_DATABASE_URL is required'),
  NUXT_AUTH_SECRET: z.string().min(32, 'NUXT_AUTH_SECRET is required, at least 32 characters'),
  NUXT_PUBLIC_URL: z.union([z.literal(''), z.string().url('NUXT_PUBLIC_URL must be a URL')]).default('')
})

export type Env = z.infer<typeof envSchema>
