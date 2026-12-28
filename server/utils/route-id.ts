import { createError, getRouterParam, type H3Event } from 'h3'

// A positive integer id from the route, or a 400 naming what it is the id of.
export function routeId(event: H3Event, name: string, what: string): number {
  const id = Number(getRouterParam(event, name))
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: `Invalid ${what} id` })
  }
  return id
}
