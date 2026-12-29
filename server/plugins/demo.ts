import { syncDemo } from '../utils/demo'

// Keeps the demo ledger (/demo) going: shortly after the server starts, then
// every ten minutes, it writes what the demo household has done since the
// last run, and rebuilds it on the first run of a new day (server/utils/
// demo.ts). Off with NUXT_DEMO=false.
const log = useLog('demo')
const EVERY_MS = 10 * 60 * 1000

export default defineNitroPlugin((nitroApp) => {
  if (import.meta.prerender) return
  const config = useRuntimeConfig()
  if (String(config.demo) === 'false') return
  const timeZone = String(config.timezone || 'Europe/Prague')

  let running = false
  const run = async () => {
    if (running) return
    running = true
    try {
      const { reset, written } = await syncDemo(timeZone)
      if (reset || written) log.info('demo ledger synced', { reset, written })
    }
    catch (error) {
      log.error('demo sync failed', { error })
    }
    finally {
      running = false
    }
  }

  const first = setTimeout(() => void run(), 8_000)
  const timer = setInterval(() => void run(), EVERY_MS)
  nitroApp.hooks.hook('close', () => {
    clearTimeout(first)
    clearInterval(timer)
  })
})
