// Fold only the three fixed scaffolding lines. All cited material (including
// the observation distinction) stays in place, as does the stored handoff.
const intro='Verified settings take priority over the generated draft and historical quotes. Later user instructions still override them.'
const approved='APPROVED TARGETS for implementation and current settings. Use Verified values below, even when a file or draft differs. These do not prove implementation. Later user changes override them.'
const settings='Current settings from user history (partial, no permissions). Verified values supersede drafts and old files. Later user changes win.'
export const compactLead='Verified targets override drafts, old files and historical quotes. Later user corrections win.'
export const compactTargets='APPROVED TARGETS (partial, no permissions). Use for implementation, not as proof of it.'
export function conciseHandoff(sent:string){
  const lines=sent.split('\n')
  const i=lines.indexOf(approved)
  if(lines[0]!=='<conversation-summary>'||lines[1]!==intro||i<3||lines[i+1]!==settings||
    lines.at(-1)!=='</conversation-summary>'||!lines[i+2]?.startsWith('Verified ')||
    [intro,approved,settings].some(v=>lines.indexOf(v)!==lines.lastIndexOf(v)))return sent
  lines[1]=compactLead
  lines.splice(i,2,compactTargets)
  return lines.join('\n')
}
