/**
 * The live `progress` table is shared by the flywheel apps: primary key (user_id, app), app NOT
 * NULL (read from the database 2026-11-28). Autoškola must read and write only its own row.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { emptyProgress, recordAnswer, type ProgressData } from '@/domain/progress'

type Row = { user_id: string; app: string; data: unknown }

/** A fake of the live table: a filter per .eq(), upsert keyed like the real primary key. */
function liveTable(rows: Row[]) {
  return {
    from: (table: string) => {
      if (table !== 'progress') throw new Error(`unexpected table: ${table}`)
      const filters: Record<string, string> = {}
      const query = {
        select: () => query,
        eq: (col: string, val: string) => {
          filters[col] = val
          return query
        },
        maybeSingle: async () => {
          const hits = rows.filter((r) => Object.entries(filters).every(([k, v]) => (r as Record<string, unknown>)[k] === v))
          if (hits.length > 1) return { data: null, error: new Error('multiple rows returned') }
          return { data: hits[0] ? { data: hits[0].data } : null, error: null }
        },
        upsert: async (row: Row, opts: { onConflict: string }) => {
          if (!row.app) return { error: new Error('null value in column "app" violates not-null constraint') }
          if (opts.onConflict !== 'user_id,app')
            return { error: new Error('there is no unique or exclusion constraint matching the ON CONFLICT specification') }
          const i = rows.findIndex((r) => r.user_id === row.user_id && r.app === row.app)
          if (i >= 0) rows[i] = { ...rows[i], ...row }
          else rows.push({ user_id: row.user_id, app: row.app, data: row.data })
          return { error: null }
        },
      }
      return query
    },
  }
}

const { holder } = vi.hoisted(() => ({ holder: { client: null as unknown } }))
vi.mock('./supabase', () => ({
  get supabase() {
    return holder.client
  },
  isAuthConfigured: true,
}))
const { supabaseStore, PROGRESS_APP } = await import('./supabaseStore')

const UID = '00000000-0000-0000-0000-000000000001'
let rows: Row[]
beforeEach(() => {
  rows = []
  holder.client = liveTable(rows)
})

describe('supabaseStore on the shared progress table', () => {
  it('saves under app "autoskola-kviz"', async () => {
    const p = recordAnswer(emptyProgress(), 13, true, 1000)
    await supabaseStore.save(UID, p)
    expect(PROGRESS_APP).toBe('autoskola-kviz')
    expect(rows).toEqual([{ user_id: UID, app: 'autoskola-kviz', data: p }])
  })

  it('a second save updates the same row', async () => {
    await supabaseStore.save(UID, emptyProgress())
    const p = recordAnswer(emptyProgress(), 13, true, 2000)
    await supabaseStore.save(UID, p)
    expect(rows).toHaveLength(1)
    expect((rows[0].data as ProgressData).stats[13].seen).toBe(1)
  })

  it("never reads another app's row for the same account", async () => {
    rows.push({ user_id: UID, app: 'zbrojni', data: recordAnswer(emptyProgress(), 7, true, 1) })
    expect(await supabaseStore.fetch(UID)).toBeNull()
    rows.push({ user_id: UID, app: 'medicina', data: recordAnswer(emptyProgress(), 8, true, 1) })
    expect(await supabaseStore.fetch(UID)).toBeNull()
    const own = recordAnswer(emptyProgress(), 13, true, 3000)
    rows.push({ user_id: UID, app: 'autoskola-kviz', data: own })
    expect((await supabaseStore.fetch(UID))!.stats).toEqual(own.stats)
  })
})
