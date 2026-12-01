import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['warn', 'error'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db

type Numbered<T> = { [K in keyof T]: T[K] extends bigint ? number : T[K] }

// SQLite raw queries return integers (COUNT, SUM) as bigint, which JSON can't
// serialize. Counts here stay far below 2^53, so Number() is exact.
export function numbered<T extends object>(row: T): Numbered<T> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v]),
  ) as Numbered<T>
}