import {compact} from './compaction.ts'

type Job = Parameters<typeof compact>[0]
const reminder = '\nReturn exactly the five root fields v, goal, decisions, unresolved, next. Each item contains only source and text. No other fields.'

// Retry only after both native schema checks fail without committing a
// marker. Use the regular capacity checks, counters and source validator.
export async function compactWithSchemaRetry(job: Job, run = compact) {
  if (!job.active?.truthTables || !('schemaRetry' in job.active) || job.active.schemaRetry !== true) return run(job)
  const failures: string[] = []
  const result = await run({...job, onSummaryFailure(reason) {
    failures.push(reason)
    job.onSummaryFailure?.(reason)
  }})
  if (result.mark || !result.problem || job.signal.aborted ||
      failures.length !== 2 || failures.some(reason => reason !== 'schema')) return result
  return run({...job, onSummarizing: () => {},
    summarize: (system, record, max) => job.summarize(system + reminder, record, max)})
}
