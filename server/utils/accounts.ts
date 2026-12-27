import type { GoogleProfile } from './google'

// The app's accounts (the `users` table). An account imported from the
// central auth service already has its row, under the id its data carries,
// and its first Google sign-in finds it by its address.

export type Account = { id: string, email: string, name: string, picture: string }

const pick = { id: true, email: true, name: true, picture: true } as const

/** The account a Google profile signs in: by Google's subject, else by address (linked then), else a new one. */
export async function accountForGoogle(profile: GoogleProfile, email: string): Promise<Account> {
  const prisma = getPrisma()
  const linked = await prisma.user.findUnique({ where: { google_sub: profile.sub }, select: pick })
  if (linked) {
    return prisma.user.update({ where: { id: linked.id }, data: { name: profile.name || linked.name, picture: profile.picture }, select: pick })
  }
  const byEmail = await prisma.user.findUnique({ where: { email }, select: { ...pick, google_sub: true } })
  if (byEmail) {
    return prisma.user.update({
      where: { id: byEmail.id },
      // An address already linked to another Google account keeps that link.
      data: { google_sub: byEmail.google_sub ?? profile.sub, name: byEmail.name || profile.name, picture: byEmail.picture || profile.picture },
      select: pick
    })
  }
  return prisma.user.create({ data: { email, google_sub: profile.sub, name: profile.name, picture: profile.picture }, select: pick })
}

export async function accountById(id: string): Promise<Account | null> {
  return getPrisma().user.findUnique({ where: { id }, select: pick })
}
