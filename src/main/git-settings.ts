// What the settings of a repository may hold, for git to be run there (git.ts).
//
// Git does what `.git/config` says, and so do the programs that git starts (Git LFS is one).
// Settings can name programs, other files, other folders and other computers, and every new git
// knows more of them. A list of the dangerous ones always lacks some. So this goes the other way
// round. The settings are read as data before git is run, and each one has to be listed here:
//
//   - `LET` are let be as they are, and so are those whose value is fine (`fine`).
//   - `PATHS` name a file. They are let be where it lies on this computer, or on the one that the
//     repository is on. Most of them must not name one in the repository.
//   - `GIVEN` are given with every command, whoever has them.
//   - `ASIDE` are set aside: for each, the command is given the person's own setting, from outside
//     of the repository, or what stands for "none". They are set aside by their full names.
//   - Anything else that git may know is refused. That is anything in a section that git has:
//     git tells of nearly all the settings it knows, and not of all. So what a git yet to come adds
//     is refused, too, until somebody has looked at it.
//   - What is in a section that git does not have is of another tool, and is let be. So is what
//     other tools add for one branch or one remote (`OPEN`), by a name that git does not know.
//
// Afterwards, git itself is asked what it goes by: the repository must have the last word only on
// what is let be (`stillCounts`).
//
// A name is taken apart by its dots and by nothing else: the part in the middle is made up by
// whoever wrote it. It can be nothing at all, and can hold dots and all kinds of line ends.
//
// Not everybody who reads the settings reads them like this. Git LFS has git list them line by
// line, and takes each line apart at its first `=`. So a value with a line end in it can hold
// another setting to it, and a name with `=` in it can be another name. Both are refused
// (`otherwiseRead`).
//
// Nothing here runs git or reads a file. Nothing in this file depends on Electron.

import { untold } from './real-path.ts'

/**
 * The address that Git LFS is given for its server, so that it asks none (git.ts). No program can
 * listen there. Settings of a repository could put another address in its place.
 */
export const NO_SERVER = 'http://127.0.0.1:0/'

/** One setting of git's. The section and the last part of its name are in small letters, as git lists them. */
export interface Setting {
  key: string
  value: string
}

/** The same, with where it was read from. */
export interface ConfigEntry extends Setting {
  /** `system`, `global`, `local`, `worktree` or `command`, as git names where a setting stands. */
  scope: string
}

/** A setting in a list that ends each with a NUL: the name, a line feed, the value. One without a value stands for "true". */
function settingIn(named: string): Setting {
  const at = named.indexOf('\n')
  return at < 0 ? { key: named, value: 'true' } : { key: named.slice(0, at), value: named.slice(at + 1) }
}

/** Reads `git config --list -z`. */
export function readSettings(text: string): Setting[] {
  return text.split('\0').slice(0, -1).map(settingIn)
}

/** Reads `git config --show-scope --list -z`: where a setting stands, a NUL, the setting, a NUL. */
export function readConfigList(text: string): ConfigEntry[] {
  const parts = text.split('\0')
  const entries: ConfigEntry[] = []
  for (let i = 0; i + 1 < parts.length; i += 2) entries.push({ scope: parts[i], ...settingIn(parts[i + 1]) })
  return entries
}

/** A setting that is the person's own, on this computer, and not the repository's. */
const personal = (entry: ConfigEntry): boolean => entry.scope === 'system' || entry.scope === 'global'
/** A setting given with the command itself: those are the app's. */
const given = (entry: ConfigEntry): boolean => entry.scope === 'command'

/** The settings in a list that are the repository's: all that are neither the person's nor given with the command. */
export const ofRepository = (entries: readonly ConfigEntry[]): ConfigEntry[] => entries.filter((entry) => !personal(entry) && !given(entry))

/** Those that are the person's own. */
export const ofPerson = (entries: readonly ConfigEntry[]): ConfigEntry[] => entries.filter(personal)

/** The name of a setting, taken apart: `middle` is the part that is made up, and null where there is none. */
interface Parts {
  section: string
  middle: string | null
  name: string
}

function partsOf(key: string): Parts {
  const [first, last] = [key.indexOf('.'), key.lastIndexOf('.')]
  return { section: key.slice(0, Math.max(first, 0)).toLowerCase(), middle: first === last ? null : key.slice(first + 1, last), name: key.slice(last + 1).toLowerCase() }
}

/**
 * Names of settings, by section: in each line the section, a colon, and the names in it. `*.` in
 * front of a name is any part that is made up, another word there is just that one, and a `*` at
 * the end is any name.
 */
type Names = ReadonlyMap<string, ReadonlySet<string>>

function namesIn(text: string): Names {
  const names = new Map<string, Set<string>>()
  for (const line of text.split('\n')) {
    const [section, listed] = line.split(': ')
    if (listed !== undefined) names.set(section.trim().toLowerCase(), new Set(listed.trim().toLowerCase().split(' ')))
  }
  return names
}

function isIn(names: Names, { section, middle, name }: Parts): boolean {
  const listed = names.get(section)
  if (!listed) return false
  if (middle === null) return listed.has(name) || listed.has('*')
  return [`${middle}.${name}`, `*.${name}`, `${middle}.*`, '*.*'].some((one) => listed.has(one))
}

/**
 * What a repository may have as it is. Those of git were tried one by one with git 2.54, each
 * through the whole life of a worktree: no program was started for any of them, and no file that
 * one names was opened. Those of Git LFS are the ones that its own help says nothing of the kind of.
 * Eight that came later were tried the same way with Git for Windows 2.56.1, which is the first
 * to know them: `branch.<name>.deleteMerged`, `core.configLockTimeout`, `core.sha1dcBackend`
 * (by its values, `fine`), `fetch.followRemoteHEAD`, `log.graphIndent`,
 * `promisor.acceptFromServerUrl`, `remote.<name>.advertisedAs` and `repo.structure.top`.
 * `index.maxPathLen` came with them and is not here. It starts no program and names no file,
 * but with it git no longer goes by the files it tracks whose paths are longer: a merge that
 * brings one is refused with nothing changed, and so is an update, while `reset --keep`, which
 * takes a merge back, moves HEAD and leaves such a file in the folder as one that is not tracked.
 * The app would say that the merge was taken back with a file of it still there.
 *
 * Some name a program or an address for the network (`core.sshCommand`, `credential`, `http`,
 * `remote`). They are here only because nothing that is run gets there. That rests on all that
 * every command is given for it (`OFFLINE` and `fixedFlags` in git.ts), for git and for Git LFS,
 * which goes by other things. Whoever changes any of it has to go through these again.
 * `promisor.acceptFromServerUrl` is one of these: it says which addresses a server may name for
 * git to add as a remote of its own accord, and to take fields from that the server sends, a token
 * among them. It does nothing while git reaches no server, and is here for that alone.
 */
const LET = namesIn(`
  add: ignore-errors ignoreErrors
  advice: *
  alias: * *.*
  am: keepcr messageId threeWay
  apply: ignoreWhitespace whitespace
  author: email name
  bitmappseudomerge: *.decay *.maxMerges *.pattern *.sampleRate *.stableSize *.stableThreshold *.threshold
  blame: blankBoundary coloring date ignoreRevsFile markIgnoredLines markUnblamableLines showEmail showRoot
  branch: *.deleteMerged *.description *.merge *.pushRemote *.rebase *.remote autoSetupMerge autoSetupRebase sort
  checkout: defaultRemote guess thresholdForParallelism workers
  clean: requireForce
  clone: defaultRemoteName filterSubmodules rejectShallow
  color: * *.*
  column: *
  commit: cleanup gpgSign status template verbose
  commitgraph: changedPaths changedPathsVersion generationVersion maxNewFilters readChangedPaths
  committer: email name
  completion: commands
  core: WSLCompat abbrev alternateRefsPrefixes autocrlf bare bigFileThreshold checkRoundtripEncoding checkStat commentChar commentString commitGraph compression configLockTimeout configWriteLockTimeoutMS createObject deltaBaseCacheLimit editor eol fileMode filesRefLockTimeout fsmonitorHookVersion fsync fsyncMethod fsyncObjectFiles hideDotFiles ignoreCase lockfilePid logAllRefUpdates longpaths looseCompression maxTreeDepth notesRef packedGitLimit packedGitWindowSize packedRefsTimeout pager precomposeUnicode preloadIndex repositoryFormatVersion safecrlf sharedRepository sparseCheckout sparseCheckoutCone splitIndex sshCommand symlinks trustctime useReplaceRefs warnAmbiguousRefs whitespace
  credential: * *.*
  credentialcache: *
  credentialstore: *
  diff: *.binary *.cachetextconv *.funcname *.trustExitCode *.wordRegex *.xfuncname algorithm autoRefreshIndex colorMoved colorMovedWS context dirstat dstPrefix guitool ignoreSubmodules indentHeuristic interHunkContext mnemonicPrefix noPrefix relative renameLimit renames srcPrefix statGraphWidth statNameWidth submodule suppressBlankEmpty tool trustExitCode wordRegex wsErrorHighlight
  difftool: * *.*
  extensions: compatObjectFormat noop noop-v1 objectFormat partialClone preciousObjects relativeWorktrees submodulePathConfig worktreeConfig
  fastimport: unpackLimit
  feature: experimental manyFiles
  fetch: all bundleCreationToken bundleURI followRemoteHEAD fsck.* fsckObjects negotiationAlgorithm output parallel prune pruneTags recurseSubmodules showForcedUpdates unpackLimit writeCommitGraph
  filter: *.extrakeys *.required
  format: attach cc commitListFormat coverFromDescription coverLetter encodeEmailHeaders filenameMaxLength forceInBodyFrom from headers mboxrd noprefix notes numbered outputDirectory pretty signOff signature signatureFile subjectPrefix suffix thread to useAutoBase
  fsck: *
  fsmonitor: allowRemote
  gc: *.reflogExpire *.reflogExpireUnreachable aggressiveDepth aggressiveWindow autoDetach autoPackLimit bigPackThreshold cruftPacks logExpiry maxCruftSize packRefs pruneExpire reflogExpire reflogExpireUnreachable repackFilter rerereResolved rerereUnresolved worktreePruneExpire writeCommitGraph
  gitweb: avatar blame category description grep highlight owner patches pickaxe remote_heads showSizes snapshot url
  gpg: minTrustLevel
  grep: column extendedRegexp fallbackToNoIndex fullName lineNumber patternType threads
  gui: *
  guitool: *.*
  help: autoCorrect format
  http: * *.*
  i18n: * *.*
  imap: authMethod folder host pass port preformattedHTML sslverify user
  index: recordEndOfIndexEntries recordOffsetTable skipHash sparse threads version
  init: defaultBranch defaultObjectFormat defaultRefFormat defaultSubmodulePathConfig
  interactive: singleKey
  lfs: *.access *.activityTimeout *.contentType *.locksVerify *.sshTransfer activityTimeout allowIncompletePush basicTransfersOnly batch cacheCredentials concurrentTransfers contentType defaultTokenTTL dialTimeout fetchExclude fetchInclude fetchRecentAlways fetchRecentCommitsDays fetchRecentRefsDays fetchRecentRemoteRefs forceProgress gitProtocol keepAlive largeFileWarning lockIgnoredFiles locksVerify pathFilterCacheSize pruneOffsetDays pruneRemoteToCheck pruneVerifyRemoteAlways pruneVerifyUnreachableAlways pushUrl repositoryFormatVersion setLockableReadOnly ssh.autoMultiplex ssh.retries sshTransfer tlsTimeout transfer.batchSize transfer.enableHrefRewrite transfer.maxRetries transfer.maxRetryDelay transfer.maxVerifies tusTransfers
  log: abbrevCommit date decorate diffMerges excludeDecoration follow graphColors graphIndent initialDecorationSet showRoot showSignature
  lsrefs: unborn
  mailinfo: scissors
  mailmap: blob file
  maintenance: *.auto *.enabled *.schedule autoDetach geometric-repack.splitFactor loose-objects.batchSize strategy
  merge: *.name *.recursive branchdesc conflictStyle defaultToUpstream diffstat directoryRenames guitool log renameLimit renames renormalize stat summary suppressDest tool verbosity verifySignatures
  mergetool: * *.*
  notes: *.mergeStrategy displayRef mergeStrategy rewrite.* rewriteMode rewriteRef
  pack: allowPackReuse compression deltaCacheLimit deltaCacheSize depth indexVersion island islandCore packSizeLimit preferBitmapTips readReverseIndex threads useBitmapBoundaryTraversal useBitmaps usePathWalk useSparse window windowMemory writeBitmapHashCache writeBitmapLookupTable writeBitmaps writeReverseIndex
  pager: *
  pretty: *
  promisor: acceptFromServer acceptFromServerUrl advertise checkFields quiet sendFields storeFields
  protocol: *.allow allow version
  pull: autoStash ff rebase
  push: autoSetupRemote default followTags gpgSign negotiate pushOption recurseSubmodules useBitmaps useForceIfIncludes
  rebase: abbreviateCommands autoSquash autoStash backend forkPoint instructionFormat maxLabelLength missingCommitsCheck rebaseMerges rescheduleFailedExec stat updateRefs
  receive: advertiseAtomic advertisePushOptions autogc certNonceSeed certNonceSlop denyCurrentBranch denyDeleteCurrent denyDeletes denyNonFastForwards fsck.* fsckObjects hideRefs keepAlive maxInputSize procReceiveRefs shallowUpdate unpackLimit updateServerInfo
  reftable: blockSize geometricFactor indexObjects lockTimeout restartInterval
  remote: *.advertisedAs *.fetch *.followRemoteHEAD *.lfspushurl *.lfsurl *.mirror *.negotiationInclude *.negotiationRestrict *.partialclonefilter *.promisor *.proxy *.proxyAuthMethod *.prune *.pruneTags *.push *.pushurl *.serverOption *.skipDefaultUpdate *.skipFetchAll *.tagOpt *.url lfsdefault lfspushdefault pushDefault
  remotes: *
  repack: cruftDepth cruftThreads cruftWindow cruftWindowMemory midxMustContainCruft midxNewLayerThreshold midxSplitFactor packKeptObjects updateServerInfo useDeltaBaseOffset useDeltaIslands writeBitmaps
  replay: refAction
  repo: structure.top
  rerere: autoUpdate
  revert: reference
  safe: bareRepository directory
  sendemail: * *.*
  sendpack: sideband
  sequence: editor
  showbranch: default
  sideband: * *.*
  splitindex: maxPercentChange sharedIndexExpire
  ssh: variant
  stash: index showIncludeUntracked showPatch showStat
  status: aheadBehind branch compareBranches displayCommentPrefix relativePaths renameLimit renames short showStash
  submodule: *.active *.branch *.fetchRecurseSubmodules *.ignore *.shallow *.update *.url active alternateErrorStrategy alternateLocation fetchJobs propagateBranches stickyRecursiveClone
  tag: forceSignAnnotated gpgSign sort
  tar: umask
  trailer: *.ifexists *.ifmissing *.key *.where ifexists ifmissing separators where
  transfer: advertiseObjectInfo advertiseSID bundleURI credentialsInUrl fsckObjects hideRefs unpackLimit
  uploadarchive: allowUnreachable
  uploadpack: allowAnySHA1InWant allowFilter allowReachableSHA1InWant allowRefInWant allowTipSHA1InWant hideRefs keepAlive
  uploadpackfilter: *.allow allow tree.maxDepth
  user: *
  versionsort: prereleaseSuffix suffix
  windows: appendAtomically
  worktree: guessRemote useRelativePaths
`)

/** What every command is given by the app, whatever the repository has, and whatever the person has (`fixedFlags` in git.ts). */
const GIVEN = namesIn(`
  core: askPass fscache fsmonitor hooksPath multiPackIndex protectHFS protectNTFS quotePath untrackedCache
  credential: helper
  diff: orderFile
  gc: auto
  i18n: commitEncoding logOutputEncoding
  lfs: skipDownloadErrors url
  log: mailmap
  maintenance: auto
  merge: autoStash ff
  rerere: enabled
  sparse: expectFilesOutsideOfPatterns
  status: showUntrackedFiles submoduleSummary
  submodule: recurse
`)

/**
 * What names a file that git, or a program it starts, reads. It is never given another value:
 * `git add` of everything would then take in what the person means to leave out. Where the file
 * lies is looked at before each command (git-folder.ts).
 */
const PATHS = namesIn(`
  core: attributesFile excludesFile
  gpg: ssh.allowedSignersFile ssh.revocationFile
  user: signingKey
`)

/**
 * Those of them that are read by a command that can have checked files out before. A link on the way
 * to the file can be among those, and lies there only then. So the file must not lie in the
 * repository, nor be named from there. The others are read before that.
 */
const READ_LATE = namesIn(`
  core: attributesFile excludesFile
  user: signingKey
`)

/**
 * What is set aside, each with what stands in its place where the person has no setting of that
 * name. Git goes by the last one of each, and not by all of them.
 *
 *   - A filter with no command is no filter: the file is taken as it is. Where the person has one
 *     by that name, it is kept in use, and otherwise git is not run (`unfiltered`).
 *   - A merge driver cannot be left empty: one that ends well without merging would keep one
 *     side and drop the other. `exit 1` runs nothing and makes git report the file as in conflict.
 *   - The programs for signing go back to the ones git uses when nothing is set.
 */
const ASIDE: readonly (readonly [Names, string])[] = [
  [namesIn('filter: *.clean *.smudge *.process'), ''],
  [namesIn('merge: *.driver'), 'exit 1'],
  [namesIn('diff: external *.command *.textconv'), ''],
  [namesIn('gpg: program openpgp.program'), 'gpg'],
  [namesIn('gpg: x509.program'), 'gpgsm'],
  [namesIn('gpg: ssh.program'), 'ssh-keygen'],
  [namesIn('gpg: ssh.defaultKeyCommand'), '']
]

/**
 * The sections that the newest git has, and that of Git LFS. Any other is asked of the git that is
 * run (`Known`). `repo` is one that only Git for Windows 2.56.1 and later have: being here, what
 * is not listed under it is refused whichever git is run, and not let be by an older one that does
 * not know the section.
 */
const SECTIONS = new Set(
  (
    'add advice alias am apply attr author bitmappseudomerge blame branch browser bundle checkout clean clone color column commit commitgraph committer completion core credential credentialcache credentialstore ' +
    'diff difftool extensions fastimport feature fetch filter format fsck fsmonitor gc gitcvs gitweb gpg grep gui guitool help hook http i18n imap include includeif index init instaweb interactive lfs log lsrefs ' +
    'mailinfo mailmap maintenance man merge mergetool notes pack pager pretty promisor protocol pull push rebase receive reftable remote remotes repack replay repo rerere revert safe sendemail sendpack sequence showbranch ' +
    'sideband sparse splitindex ssh stash status submodule survey tag tar trace2 trailer transfer uploadarchive uploadpack uploadpackfilter url user versionsort web windows worktree'
  ).split(' ')
)

/** Where other tools put names of their own, as for a branch or a remote: they are let be where git does not know them. Git tells of all that it knows there. */
const OPEN = namesIn(`
  branch: *.*
  remote: *.*
`)

/** What names a program or another way to merge there. It is refused even by a git that does not tell of it. */
const CLOSED = namesIn(`
  branch: *.mergeOptions
  remote: *.receivepack *.uploadpack *.vcs
`)

/** What the git that is run knows, as it tells itself. */
export interface Known {
  /** The names, by section: any part that is made up counts as any. */
  names: Names
  /** That is all there is. Not where git did not tell, nor for the one of Microsoft's, which tells less than it knows. */
  all: boolean
}

/** Reads `git version` and `git help --config`. */
export function readKnown(version: string, help: string): Known {
  const names = new Map<string, Set<string>>()
  for (const line of help.split('\n')) {
    const { section, middle, name } = partsOf(line.trim())
    // The last line is no setting, and has no dot.
    if (!section) continue
    const rest = `${middle === null ? '' : '*.'}${/^[<*]/.test(name) ? '*' : name}`
    names.set(section, (names.get(section) ?? new Set()).add(rest))
  }
  return { names, all: names.has('core') && version.startsWith('git version ') && !version.includes('.vfs.') }
}

/**
 * Whether a setting can be given by its name with a command (`-c name=value`). Git takes the first
 * `=` there for the end of the name, and a name that is no text is told as another one. Nobody
 * gives anything an empty name.
 */
const canBeGiven = (key: string): boolean => !key.includes('=') && !untold(key) && partsOf(key).middle !== ''

const standIn = (parts: Parts): string | undefined => ASIDE.find(([names]) => isIn(names, parts))?.[1]

/** Whether it is up to what git knows what is done with a setting that is not listed. Nothing is where it has no section. */
const isForeign = (parts: Parts): boolean => parts.section !== '' && !SECTIONS.has(parts.section)
const isOpen = (parts: Parts): boolean => isIn(OPEN, parts) && !isIn(CLOSED, parts)

/** Whether what is done with a setting hangs on what the git that is run knows (`Known`). */
export function hangsOnGit({ key }: Setting): boolean {
  const parts = partsOf(key)
  return isForeign(parts) || (isOpen(parts) && !isIn(LET, parts))
}

/** The ways to sign that git knows. It takes them as they are written here, and no others. */
const FORMATS = new Set(['openpgp', 'x509', 'ssh'])
/** The one that it goes by where nothing is set. */
const USUAL_FORMAT = 'openpgp'

/** How git signs, by all the settings that it goes by. */
export const formatIn = (settings: readonly Setting[]): string => settings.findLast(({ key }) => key === 'gpg.format')?.value ?? USUAL_FORMAT

/** What has git sign in this way and in no other. Where git does not know it, it says so itself as it signs. */
export const signingAs = (format: string): string[] => (FORMATS.has(format) ? ['-c', `gpg.format=${format}`] : [])

/** What git takes off first from the name of a file, which says that the file does not have to be there. It does not do so for a key. */
const OPTIONAL = ':(optional)'

/** A file that a setting names. */
export interface FileNamed {
  name: string
  /** It must not lie in the repository, nor be named from there (`READ_LATE`). */
  outside: boolean
}

/**
 * The file that a setting names (`PATHS`): null where it names none. A key is one only where git
 * signs for SSH, and can be there itself then. Otherwise it is the name of a key, which is no file.
 * `format` is how git signs (`formatIn`), and null until that is known: nothing is signed before.
 */
export function fileNamed({ key, value }: Setting, format: string | null): FileNamed | null {
  const parts = partsOf(key)
  if (!isIn(PATHS, parts)) return null
  const outside = isIn(READ_LATE, parts)
  if (parts.section !== 'user') return { name: value.startsWith(OPTIONAL) ? value.slice(OPTIONAL.length) : value, outside }
  return format === null || format === 'openpgp' || format === 'x509' || /^(?:key::|ssh-)/.test(value) ? null : { name: value, outside }
}

/**
 * The values that some settings may have: null for a setting that is none of them.
 *
 *   - How the branches are kept. Another value can be a place elsewhere.
 *   - The beginning of an address that git, and Git LFS, put another in the place of. It must not
 *     be one of `NO_SERVER`; every address begins with nothing.
 *   - Where the repository of a module lies in this one.
 *   - How git signs. Whether a file is read for it hangs on that (`fileNamed`).
 *   - Which of its own ways Git for Windows works out SHA-1 with. Its documentation names three,
 *     each of which notices a collision that was made on purpose. They are taken as it writes
 *     them, and any other value is refused: a way that came later might not.
 */
function fine({ value }: Setting, parts: Parts): boolean | null {
  if (isIn(FORMAT, parts)) return FORMATS.has(value)
  if (isIn(SHA1DC_BACKEND, parts)) return SHA1DC_BACKENDS.has(value)
  if (isIn(REF_STORAGE, parts)) return value === 'files' || value === 'reftable'
  if (isIn(INSTEAD_OF, parts)) return !NO_SERVER.startsWith(value)
  if (isIn(MODULE_DIR, parts)) return !/^\/|\.\.|[:\\]/.test(value)
  return null
}

/** Why a setting is refused, as far as it is told. */
export type Why =
  /** It has git run a program. */
  | 'program'
  /** It has Git LFS run one. */
  | 'lfs-program'
  /** It has git read another file with settings. */
  | 'include'
  /** It places the files of the repository, or what Git LFS keeps of them, elsewhere. */
  | 'elsewhere'
  /** It puts another address in the place of `NO_SERVER`. */
  | 'address'
  /** The file it names is on another computer, or where that is cannot be told (git-folder.ts). */
  | 'away'
  /** It names its file from the folder of the repository, or one in there. */
  | 'inside'
  /** Git knows no such way to sign. */
  | 'format'
  /** It is a filter, and the person has none by that name (`unfiltered`). */
  | 'filter'
  /** It would take a filter of the person's own out of use (`unfiltered`). */
  | 'weakens'
  /** It has git take attributes from a commit, and not from the files that are there. */
  | 'attributes'
  /** It changes how git merges. */
  | 'merge'
  /** It takes away what keeps git from running programs. */
  | 'opens'
  /** It would be set aside, and cannot be given by its name. */
  | 'name'
  /** Git LFS reads it as another one, or finds another one in it. */
  | 'hidden'
  /** It is not listed. */
  | 'unknown'

const PARTIAL = namesIn('extensions: partialClone\nremote: *.promisor')
const REF_STORAGE = namesIn('extensions: refStorage')
const INSTEAD_OF = namesIn('url: *.insteadOf *.pushInsteadOf')
const MODULE_DIR = namesIn('submodule: *.gitdir')
const FORMAT = namesIn('gpg: format')
const SHA1DC_BACKEND = namesIn('core: sha1dcBackend')
const SHA1DC_BACKENDS: ReadonlySet<string> = new Set(['c', 'accel', 'rust'])
const REMOTE_URL = namesIn('remote: *.url')

const WHY: readonly (readonly [Names, Why])[] = [
  [namesIn('hook: * *.*'), 'program'],
  [namesIn('core: alternateRefsCommand gitProxy\ngc: recentObjectsHook\ninteractive: diffFilter\nremote: *.receivepack *.uploadpack *.vcs'), 'program'],
  [namesIn('trailer: *.cmd *.command\nuploadpack: packObjectsHook'), 'program'],
  [namesIn('branch: *.mergeOptions\nmerge: default\npull: octopus twohead'), 'merge'],
  [namesIn('lfs: standaloneTransferAgent *.standaloneTransferAgent'), 'lfs-program'],
  [namesIn('include: *'), 'include'],
  [namesIn('includeIf: *.*'), 'include'],
  [namesIn('core: worktree'), 'elsewhere'],
  [REF_STORAGE, 'elsewhere'],
  [namesIn('lfs: storage\nsubmodule: *.gitdir'), 'elsewhere'],
  [namesIn('core: unsetenvvars'), 'opens'],
  [namesIn('attr: tree'), 'attributes'],
  [FORMAT, 'format']
]

/** Why a setting is refused (`verdictOn`). Not where that is for the place of a file that it names. */
export function whyRefused(setting: Setting): Why {
  const parts = partsOf(setting.key)
  if (otherwiseRead(setting, parts)) return 'hidden'
  if (standIn(parts) !== undefined) return 'name'
  if (isLfsProgram(parts)) return 'lfs-program'
  if (isIn(INSTEAD_OF, parts)) return 'address'
  return WHY.find(([names]) => isIn(names, parts))?.[1] ?? 'unknown'
}

/** How a line begins that could be a setting by itself. */
const LIKE_A_SETTING = /^[ \t]*[A-Za-z0-9-]+\./

/**
 * Whether a setting is another one, or holds another one, to a program that reads the settings line
 * by line: a line of its value after the first is like one, with a section, a dot and `=`; or the
 * name is one of Git LFS's and ends earlier. In any other section, such a name is of that section
 * still. Text of several lines can be anything else, and have `=` in it.
 */
function otherwiseRead({ value }: Setting, { section, middle }: Parts): boolean {
  if (section === 'lfs' && middle?.includes('=')) return true
  const more = value.split('\n').slice(1)
  return more.some((line) => line.includes('=') && LIKE_A_SETTING.test(line.slice(0, line.indexOf('='))))
}

/** What Git LFS starts, or looks for, by names of their own under these two, whatever it is called. */
const isLfsProgram = ({ section, middle }: Parts): boolean => section === 'lfs' && /^(?:extension|customtransfer)\./i.test(middle ?? '')

/**
 * What is done with a setting of a repository: it is let be, given another value with the command
 * (`GIVEN`) or set aside (`ASIDE`), or refused. Where a file lies that one names (`fileNamed`) is
 * not looked at here. `known` has to be there where it hangs on that (`hangsOnGit`): the setting is
 * refused otherwise.
 */
export function verdictOn(setting: Setting, known: Known | null): 'let' | 'given' | 'aside' | 'refused' {
  const parts = partsOf(setting.key)
  if (otherwiseRead(setting, parts) || isLfsProgram(parts)) return 'refused'
  const value = fine(setting, parts)
  if (value !== null) return value ? 'let' : 'refused'
  // Listed by its whole name, so before the sections that are let be as a whole.
  if (isIn(GIVEN, parts)) return 'given'
  if (isIn(LET, parts) || isIn(PATHS, parts)) return 'let'
  if (standIn(parts) !== undefined) return canBeGiven(setting.key) ? 'aside' : 'refused'
  if (!known?.all) return 'refused'
  return (isForeign(parts) && !known.names.has(parts.section)) || (isOpen(parts) && !isIn(known.names, parts)) ? 'let' : 'refused'
}

/** Whether a repository is one that some of its content was not downloaded for (`git clone --filter`). Git downloads that as it is needed. */
export const isPartial = (settings: readonly Setting[]): boolean => settings.some(({ key }) => isIn(PARTIAL, partsOf(key)))

/** The last one by a name, which is the one that git goes by. */
const lastOf = (settings: readonly Setting[], key: string): Setting | undefined => settings.findLast((other) => other.key === key)

/** The programs of a filter. Git runs none of the other two where `process` is there, be it empty. */
const COMMANDS = ['clean', 'smudge', 'process']
const FILTER = namesIn('filter: *.clean *.smudge *.process')
const REQUIRED = namesIn('filter: *.required')

/** Whether there is a filter by a name, in some settings. */
const hasFilter = (settings: readonly Setting[], name: string): boolean => COMMANDS.some((command) => lastOf(settings, `filter.${name}.${command}`)?.value)

/** What turns a setting off that is yes or no. Git knows more ways to write it, and those only make it stricter. */
const isOff = ({ value }: Setting): boolean => ['false', 'no', 'off', '0', ''].includes(value.toLowerCase())

/**
 * A setting of a repository by which a file could be committed as it is, though there is a filter
 * for it, which may be there to encrypt it: null where there is none. No program is run that a
 * repository names. So each one that it names for a filter has to be one that the person names as
 * well, and is put in its place. Where they have no such filter (`filter`), the file would go
 * without one. Where theirs lacks a part that the repository names (`weakens`), that part cannot be
 * taken away again, and git may not run theirs for it: it counts even where it is empty. Nor can it
 * be said that theirs must not fail where its name cannot be given.
 */
export function unfiltered(settings: readonly Setting[], theirs: readonly Setting[]): { setting: Setting; why: 'filter' | 'weakens' } | null {
  for (const setting of settings) {
    const parts = partsOf(setting.key)
    const has = hasFilter(theirs, parts.middle ?? '')
    if (isIn(FILTER, parts) ? !lastOf(theirs, setting.key)?.value : has && isIn(REQUIRED, parts) && !canBeGiven(setting.key)) {
      return { setting, why: has ? 'weakens' : 'filter' }
    }
  }
  return null
}

/**
 * Those settings of a repository that decide what commands are given for all of them
 * (`overridesFor`, `unfiltered`, `formatIn`). The person's own can hang on where the repository is
 * from as well (`includeIf.hasconfig:remote.*.url`). Any other can change without a difference.
 */
export const deciding = (settings: readonly Setting[]): Setting[] =>
  settings.filter(({ key }) => {
    const parts = partsOf(key)
    return standIn(parts) !== undefined || [REQUIRED, FORMAT, REMOTE_URL].some((names) => isIn(names, parts))
  })

/**
 * What a command is given on top of the settings of a repository, as `-c name=value` pairs. For each
 * one that is set aside, that is the person's own setting of that name, where they have one
 * (`theirs`), and otherwise what stands for "none" (`ASIDE`).
 *
 * A filter is always the person's own (`unfiltered`). It is not allowed to fail where either of the
 * two says so. The last word of the repository does not count for that, as it can be about another
 * worktree.
 */
export function overridesFor(settings: readonly Setting[], theirs: readonly Setting[]): string[] {
  const flags = new Map<string, string>()
  for (const { key } of settings) {
    const instead = standIn(partsOf(key))
    if (instead !== undefined) flags.set(key, lastOf(theirs, key)?.value ?? instead)
  }
  for (const { key } of settings) {
    const parts = partsOf(key)
    const name = parts.middle ?? ''
    if (!isIn(FILTER, parts) && !isIn(REQUIRED, parts)) continue
    const required = `filter.${name}.required`
    const said = [...settings.filter((setting) => setting.key === required), ...[lastOf(theirs, required) ?? []].flat()]
    if (hasFilter(theirs, name) && said.length > 0) flags.set(required, String(!said.every(isOff)))
  }
  return [...flags].flatMap(([key, value]) => ['-c', `${key}=${value}`])
}

/**
 * In the list that git gives with what was given to it (`overridesFor`): a setting that it goes by
 * in another way than it was given. Null where there is none.
 */
export function notTaken(flags: readonly string[], entries: readonly ConfigEntry[]): Setting | null {
  const pairs = flags.filter((flag) => flag !== '-c').map((flag) => ({ key: flag.slice(0, flag.indexOf('=')), value: flag.slice(flag.indexOf('=') + 1) }))
  return pairs.find(({ key, value }) => lastOf(entries, key)?.value !== value) ?? null
}

/**
 * In the list that git gives with all that a command is given: a setting of the repository that
 * counts and must not. Null where there is none. This does not rest on what the settings were read
 * as, nor on how they were set aside. Each one has to be let be, or to have the last word taken
 * from it by one that is given with the command.
 */
export function stillCounts(entries: readonly ConfigEntry[], known: Known | null): Setting | null {
  const last = new Map(entries.map((entry) => [entry.key, entry]))
  const isFine = (entry: ConfigEntry): boolean => {
    const verdict = verdictOn(entry, known)
    return verdict === 'let' || (verdict !== 'refused' && given(last.get(entry.key) ?? entry))
  }
  return ofRepository(entries).find((entry) => !isFine(entry)) ?? null
}
