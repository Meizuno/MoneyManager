import { describe, it, expect, beforeEach } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { demoRedirect, keepInDemo } from '../../../app/utils/demo'

// The rule that keeps the demo a demo: from a page under /demo, every
// link and navigation written for the app lands on its /demo twin.
const page = { render: () => null }
let router: Router

beforeEach(async () => {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'index', component: page, alias: '/demo' },
      { path: '/transactions', name: 'transactions', component: page, alias: '/demo/transactions' },
      { path: '/login', name: 'login', component: page }
    ]
  })
  keepInDemo(router)
  // As middleware/00.demo.global.ts does, ahead of everything else.
  router.beforeEach((to, from) => demoRedirect(router, to, from))
})

describe('keepInDemo', () => {
  it('leaves the app alone outside the demo', async () => {
    await router.push('/')
    expect(router.resolve('/transactions').fullPath).toBe('/transactions')
    await router.push('/transactions')
    expect(router.currentRoute.value.path).toBe('/transactions')
  })

  it('gives links their /demo twin, query kept', async () => {
    await router.push('/demo')
    expect(router.resolve({ path: '/transactions', query: { period: '2026-11' } }).fullPath).toBe('/demo/transactions?period=2026-11')
    expect(router.resolve('/').fullPath).toBe('/demo')
  })

  it('keeps navigation in the demo, a query-only change on an alias too', async () => {
    await router.push('/demo')
    await router.push('/transactions')
    expect(router.currentRoute.value.path).toBe('/demo/transactions')
    await router.push('/demo')
    await router.replace({ query: { period: '2026-11' } })
    expect(router.currentRoute.value.fullPath).toBe('/demo?period=2026-11')
  })

  it('lets a page with no twin leave', async () => {
    await router.push('/demo')
    expect(router.resolve('/login').fullPath).toBe('/login')
    await router.push('/login')
    expect(router.currentRoute.value.path).toBe('/login')
  })
})
