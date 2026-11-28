import { supabase } from './supabase'
import { emptyStreak, PROGRESS_VERSION, type ProgressData } from '@/domain/progress'
import type { RemoteProgressStore } from './sync'

/** This app's rows in the shared table. */
export const PROGRESS_APP = 'autoskola-kviz'

/**
 * Cloud progress in the `progress` table shared by the flywheel apps (live schema, read
 * 2026-11-28): primary key (user_id, app), app not null, data jsonb, updated_at timestamptz.
 * Row-level security limits each account to its own rows; `app` keeps this app to its own row.
 * Before 2026-11-28 this store ignored `app`, so every save failed (no autoskola-kviz row exists)
 * and a fetch could have returned another app's row. The events table shows no signed-in visitor
 * and no signup for this app up to 2026-11-28, so nothing was mixed.
 */
export const supabaseStore: RemoteProgressStore = {
  async fetch(userId: string): Promise<ProgressData | null> {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('progress')
      .select('data')
      .eq('user_id', userId)
      .eq('app', PROGRESS_APP)
      .maybeSingle()
    if (error) throw error
    const stored = data?.data as ProgressData | undefined
    if (!stored) return null
    // Normalize shape regardless of version: a row missing stats/bookmarks/streak
    // would crash mergeProgress on Object.entries(undefined) / spread of undefined.
    return {
      version: PROGRESS_VERSION,
      stats: stored.stats ?? {},
      bookmarks: stored.bookmarks ?? [],
      streak: stored.streak ?? emptyStreak(),
      updatedAt: stored.updatedAt ?? 0,
    }
  },

  async save(userId: string, data: ProgressData): Promise<void> {
    if (!supabase) return
    const { error } = await supabase
      .from('progress')
      .upsert(
        { user_id: userId, app: PROGRESS_APP, data, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,app' },
      )
    if (error) throw error
  },
}
