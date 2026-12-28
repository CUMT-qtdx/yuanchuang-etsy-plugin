/** In-memory, host-resident image generation queue. */

import { randomUUID } from 'node:crypto'
import type { GenerateRequest, GenerateResult, GenerationStage, GenerationTask, GenerationTaskSummary } from './protocol.ts'
import { rememberRecoverableDownload } from './result-download.ts'

export type GenerationTaskListener = (task: GenerationTask) => void

export class GenerationTaskQueue {
  private readonly tasks: GenerationTask[] = []
  private readonly controllers = new Map<string, AbortController>()
  private readonly listeners = new Set<GenerationTaskListener>()
  private running = 0

  constructor(
    private readonly run: (
      request: GenerateRequest,
      signal: AbortSignal,
      reportStage?: (stage: GenerationStage) => void,
    ) => Promise<GenerateResult>,
    private readonly concurrency = 1,
    private readonly executionBudget?: (request: GenerateRequest) => number | undefined,
  ) {}

  /** 执行预算不包含排队等待；由实际运行适配器提供生成与下载预算。 */
  executionBudgetMs(request: GenerateRequest): number | undefined {
    const value = this.executionBudget?.(request)
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
  }

  list(): GenerationTask[] {
    return this.tasks.map(task => this.snapshot(task))
  }

  /**
   * Bounded poll payload: active tasks plus the newest terminal summaries.
   * Image data and completed results are intentionally omitted.
   */
  summaries(terminalLimit = 100): GenerationTaskSummary[] {
    const limit = Math.max(0, Math.floor(terminalLimit))
    const active = this.tasks.filter(task => task.status === 'queued' || task.status === 'running')
    const terminal = this.tasks.filter(task => task.status !== 'queued' && task.status !== 'running').slice(0, limit)
    const selected = new Set([...active, ...terminal].map(task => task.id))
    return this.tasks.filter(task => selected.has(task.id)).map(task => this.summary(task))
  }

  get(id: string): GenerationTask | undefined {
    const task = this.tasks.find(item => item.id === id)
    return task === undefined ? undefined : this.snapshot(task)
  }

  /** 返回排队中任务在待执行队列中的 1-based 位次（先入先出），未排队则返回 0。 */
  queuePosition(id: string): number {
    const queued = this.tasks.filter(item => item.status === 'queued').reverse()
    const idx = queued.findIndex(item => item.id === id)
    return idx >= 0 ? idx + 1 : 0
  }

  /** 按 FIFO 顺序启动排队任务，超过并发上限的任务保持 queued 等待前序完成。 */
  private nextQueued(): GenerationTask | undefined {
    for (let i = this.tasks.length - 1; i >= 0; i--) {
      if (this.tasks[i]!.status === 'queued') return this.tasks[i]
    }
    return undefined
  }
  removeProject(projectId: string): void {
    const owned = this.tasks.filter(task => task.request.projectId === projectId)
    if (owned.some(task => ['queued', 'running'].includes(task.status) || this.controllers.has(task.id))) throw new Error('本组生图任务尚未结束，请先停止并稍候再删除')
    for (let index = this.tasks.length - 1; index >= 0; index--) if (this.tasks[index]!.request.projectId === projectId) this.tasks.splice(index, 1)
  }

  /** Observe queue state changes. Listener failures never disrupt generation. */
  subscribe(listener: GenerationTaskListener): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  submit(request: GenerateRequest): GenerationTask {
    const now = Date.now()
    const task: GenerationTask = { id: randomUUID(), request: { ...request }, status: 'queued', stage: 'queued', stageUpdatedAt: now, createdAt: now }
    this.tasks.unshift(task)
    this.publish(task)
    this.drain()
    return this.snapshot(task)
  }

  cancel(id: string): GenerationTask | undefined {
    const task = this.tasks.find(item => item.id === id)
    if (task === undefined || task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') return task
    task.status = 'cancelled'
    task.finishedAt = Date.now()
    this.controllers.get(id)?.abort()
    this.publish(task)
    this.drain()
    return this.snapshot(task)
  }

  retry(id: string): GenerationTask | undefined {
    const previous = this.tasks.find(item => item.id === id)
    return previous === undefined ? undefined : this.submit(previous.request)
  }

  /** Start queued tasks while capacity remains. Plain submissions and
   * comparison batches alike run in parallel up to the host-wide limit, so one
   * slow upstream can no longer hold back unrelated generations. */
  private drain(): void {
    while (this.running < Math.max(1, this.concurrency)) {
      const task = this.nextQueued()
      if (task === undefined) return
      this.running += 1
      void this.runTask(task).finally(() => {
        this.running -= 1
        this.drain()
      })
    }
  }

  private async runTask(task: GenerationTask): Promise<void> {
    const now = Date.now()
    task.status = 'running'
    task.stage = 'preparing'
    task.startedAt = now
    task.stageUpdatedAt = now
    this.publish(task)
    const controller = new AbortController()
    this.controllers.set(task.id, controller)
    const reportStage = (stage: GenerationStage): void => {
      if (task.status !== 'running' || task.stage === stage) return
      task.stage = stage
      task.stageUpdatedAt = Date.now()
      this.publish(task)
    }
    try {
      const result = await this.run(task.request, controller.signal, reportStage)
      if (this.tasks.find(item => item.id === task.id)?.status !== 'cancelled') {
        const doneAt = Date.now()
        task.status = 'completed'
        task.stage = 'completed'
        task.result = result
        task.finishedAt = doneAt
        task.stageUpdatedAt = doneAt
        this.publish(task)
      }
    } catch (error) {
      if (this.tasks.find(item => item.id === task.id)?.status !== 'cancelled') {
        const recoverable = (error as { recoverableDownload?: { url: string; apiUrl: string; apiKey: string; channelName?: string } } | null)?.recoverableDownload
        if (recoverable && typeof recoverable.url === 'string' && recoverable.url !== '') {
          rememberRecoverableDownload(`task:${task.id}`, recoverable)
        }
        task.status = 'failed'
        task.error = error instanceof Error ? error.message : String(error)
        task.finishedAt = Date.now()
        this.publish(task)
      }
    } finally {
      this.controllers.delete(task.id)
    }
  }

  private publish(task: GenerationTask): void {
    const snapshot = this.snapshot(task)
    for (const listener of this.listeners) {
      try {
        listener(snapshot)
      } catch {
        // Observers must not be able to interrupt the queue pump.
      }
    }
  }

  private summary(task: GenerationTask): GenerationTaskSummary {
    const request = { ...task.request }
    delete request.image
    delete request.images
    return {
      id: task.id,
      request,
      status: task.status,
      ...task.stage === undefined ? {} : { stage: task.stage },
      ...task.stageUpdatedAt === undefined ? {} : { stageUpdatedAt: task.stageUpdatedAt },
      createdAt: task.createdAt,
      ...task.startedAt === undefined ? {} : { startedAt: task.startedAt },
      ...task.finishedAt === undefined ? {} : { finishedAt: task.finishedAt },
      ...task.error === undefined ? {} : { error: task.error },
      resultAvailable: task.result !== undefined,
    }
  }

  private snapshot(task: GenerationTask): GenerationTask {
    return {
      ...task,
      request: { ...task.request },
      ...task.result === undefined ? {} : { result: task.result },
    }
  }
}
