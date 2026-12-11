import { serviceDisplayText } from '../../shared/types.ts'
import { useEffect, useRef, useState } from 'react'
import type { ProviderInput, ServiceProblem } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { CheckIcon, CrossIcon } from './icons.tsx'
import { errorText } from './util.ts'

const api = window.harness

/** One thing a test found, or is waiting for. */
interface Finding {
  how: 'good' | 'bad' | 'note'
  text: string
  /** More on it, below: what the service said itself, or the app. */
  more?: string
}

/** How long something took, as it is read: "1.2 秒". */
const seconds = (ms: number): string => ui('{0} 秒', ms < 100 ? '0.1' : (ms / 1000).toFixed(1))

/**
 * Tries a provider out as its form has it, unsaved: its service is asked for its models, and the
 * model of the form has to answer (main/try-provider.ts). What was found is about the form as it
 * was then, and goes as soon as anything in it changes that a request depends on.
 */
export function useProviderTest(form: ProviderInput): { findings: readonly Finding[]; busy: boolean; start: () => void } {
  const [findings, setFindings] = useState<readonly Finding[]>([])
  const [busy, setBusy] = useState(false)
  /** Counts the tests, and the changes to the form: what comes of a test that was overtaken is for nobody. */
  const turn = useRef(0)
  // A key of nothing but spaces is one that is to be taken away, and not the same as none typed in.
  const tested = JSON.stringify([form.kind, form.baseURL.trim(), form.model.trim(), form.apiKey?.trim()])
  useEffect(() => {
    setFindings([])
    setBusy(false)
    // Changed or left, a form has nobody who waits for the answer.
    return () => {
      turn.current++
      api.endProviderTest()
    }
  }, [tested])

  const run = async (): Promise<void> => {
    const mine = ++turn.current
    const model = form.model.trim()
    const found: Finding[] = []
    const show = (waitingFor?: string): void => {
      if (turn.current === mine) setFindings([...found, ...(waitingFor ? [{ how: 'note' as const, text: waitingFor }] : [])])
    }
    const failed = (what: string, problem: ServiceProblem): void => void found.push({ how: 'bad', text: ui('{0}：{1}', what, serviceDisplayText(problem.reason)), more: problem.said && ui('原话：{0}', problem.said) })
    setBusy(true)
    show(ui('正在测试…'))
    try {
      const list = await api.testProvider(form, 'list')
      if (turn.current !== mine) return
      if (list.problem && !list.unlisted) return failed(ui('要不到模型列表'), list.problem)
      // Not every service has a list, and some give theirs without a look at the key. So this much says that the service is there, and no more.
      if (list.unlisted) found.push({ how: 'note', text: list.problem ? serviceDisplayText(list.problem.reason) : ui('服务没有列出模型') })
      else found.push({ how: 'good', text: ui('连上了，要到了模型列表（{0} 个）', list.models) })
      if (!model) return void found.push({ how: 'note', text: list.unlisted ? ui('填上模型再测一次，才知道能不能用') : ui('没有填模型，所以没有测模型能不能回答') })
      show(ui('正在等 {0} 回答…', model))
      const answer = await api.testProvider(form, 'model')
      if (answer.problem) failed(ui('{0} 没有回答', model), answer.problem)
      else if (answer.stopped) found.push({ how: 'note', text: ui('{0} 有回应，但没有正常答完', model), more: ui('原话：{0}', answer.stopped) })
      else if (answer.silent) found.push({ how: 'note', text: ui('{0} 有回应，但没有写出文字', model) })
      else found.push({ how: 'good', text: ui('{0} 能回答，用了 {1}', model, seconds(answer.ms ?? 0)) })
    } catch (err) {
      // The form itself cannot be tried: the reason is in the words it would be refused with on saving.
      found.push({ how: 'bad', text: errorText(err) })
    } finally {
      show()
      if (turn.current === mine) setBusy(false)
    }
  }
  return { findings, busy, start: () => void run() }
}

/** What a test has found so far. Brought into view as more of it comes. */
export function TestFindings({ findings }: { findings: readonly Finding[] }) {
  const ref = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (findings.length) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [findings])
  return (
    <ul className="provider-test" ref={ref} role="status" aria-label={ui('测试结果')}>
      {findings.map((finding) => (
        <li key={finding.text} data-how={finding.how}>
          {finding.how === 'good' ? <CheckIcon /> : finding.how === 'bad' ? <CrossIcon /> : <span className="provider-test-dot" />}
          <span className="provider-test-words">
            {finding.text}
            {finding.more && <span className="provider-test-more">{finding.more}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}
