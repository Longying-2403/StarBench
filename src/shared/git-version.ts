// Which Git for Windows is too old to be run without a word about it. Git's maintainers told of
// security problems in November 2026; Git for Windows has the fixes from 2.56.1 on (README,
// CHANGELOG). The app says so in the corner of its window when the git it would run is older.
// Nothing here depends on Electron or on the git module.

/** The first Git for Windows that has the fixes, by its three numbers. */
export const SAFE_GIT_FOR_WINDOWS = [2, 56, 1] as const
/** That version as it is written for a person. */
export const SAFE_GIT_FOR_WINDOWS_NAME = SAFE_GIT_FOR_WINDOWS.join('.')
/** Where Git for Windows is got from: the project's own site. Fixed, and never made from anything that was read. */
export const GIT_FOR_WINDOWS_URL = 'https://gitforwindows.org/'

/**
 * The version of a Git for Windows that is older than `SAFE_GIT_FOR_WINDOWS`, as it names itself
 * ("2.53.0.windows.4"), read from what `git version` wrote. Null for one that is new enough, for a
 * git that is no Git for Windows (it names itself without ".windows."), and for whatever does not
 * read as such a version: nobody is told anything on a guess. Only the three numbers are
 * compared, so a build of the version that has the fixes is never taken for an older one.
 */
export function oldGitForWindows(said: string): string | null {
  const found = /^git version ((\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:\.[0-9A-Za-z]{1,16}){0,3}\.windows\.\d{1,5})\s*$/.exec(said)
  if (!found) return null
  const numbers = [Number(found[2]), Number(found[3]), Number(found[4])]
  for (let i = 0; i < SAFE_GIT_FOR_WINDOWS.length; i++) {
    if (numbers[i]! < SAFE_GIT_FOR_WINDOWS[i]!) return found[1]!
    if (numbers[i]! > SAFE_GIT_FOR_WINDOWS[i]!) return null
  }
  return null
}
