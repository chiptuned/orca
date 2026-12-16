import type { RedactionSpan } from '../../../../shared/broadcast-mode/broadcast-mode-types'

const MAX_CACHE_ENTRIES = 1024
const MAX_CACHEABLE_TEXT_LENGTH = 8192

type PendingRequest = {
  text: string
  generation: number
  resolvers: ((spans: RedactionSpan[]) => void)[]
}

class KnownSecretSpanCache {
  private readonly cache = new Map<string, RedactionSpan[]>()
  private readonly inFlight = new Map<string, PendingRequest>()
  private readonly queuedTexts: string[] = []
  private readonly listeners = new Set<() => void>()
  private flushScheduled = false
  private active = false
  private generation = 0

  setActive(nextActive: boolean): void {
    if (this.active === nextActive) {
      return
    }
    this.active = nextActive
    this.clear()
  }

  clear(): void {
    this.generation += 1
    this.cache.clear()
    this.queuedTexts.length = 0
    this.flushScheduled = false
    for (const pending of this.inFlight.values()) {
      for (const resolve of pending.resolvers) {
        resolve([])
      }
    }
    this.inFlight.clear()
    this.notify()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getCachedSpans(text: string): RedactionSpan[] | null {
    if (!this.active || !text) {
      return []
    }
    const existing = this.cache.get(text)
    if (!existing) {
      return null
    }
    // Refresh recency for bounded LRU eviction.
    this.cache.delete(text)
    this.cache.set(text, existing)
    return existing
  }

  requestSpans(text: string): void {
    if (!this.active || !text) {
      return
    }
    if (this.cache.has(text) || this.inFlight.has(text)) {
      return
    }
    if (typeof window === 'undefined' || !window.api?.broadcastMode?.findKnownSecretMatches) {
      return
    }
    this.enqueue(text)
  }

  resolveSpans(text: string): Promise<RedactionSpan[]> {
    if (!this.active || !text) {
      return Promise.resolve([])
    }
    const cached = this.getCachedSpans(text)
    if (cached !== null) {
      return Promise.resolve(cached)
    }
    if (typeof window === 'undefined' || !window.api?.broadcastMode?.findKnownSecretMatches) {
      return Promise.resolve([])
    }
    return new Promise((resolve) => {
      const pending = this.enqueue(text)
      pending.resolvers.push(resolve)
    })
  }

  private enqueue(text: string): PendingRequest {
    const existing = this.inFlight.get(text)
    if (existing) {
      return existing
    }
    const pending: PendingRequest = {
      text,
      generation: this.generation,
      resolvers: []
    }
    this.inFlight.set(text, pending)
    this.queuedTexts.push(text)
    if (!this.flushScheduled) {
      this.flushScheduled = true
      queueMicrotask(() => {
        void this.flush()
      })
    }
    return pending
  }

  private async flush(): Promise<void> {
    this.flushScheduled = false
    if (!this.active || this.queuedTexts.length === 0) {
      this.queuedTexts.length = 0
      return
    }
    const api = typeof window !== 'undefined' ? window.api?.broadcastMode : undefined
    if (!api?.findKnownSecretMatches) {
      this.clear()
      return
    }

    const batchGeneration = this.generation
    const texts = this.queuedTexts.splice(0)
    let results: RedactionSpan[][] = []
    try {
      results = await api.findKnownSecretMatches(texts)
    } catch {
      results = []
    }

    if (batchGeneration !== this.generation || !this.active) {
      for (const text of texts) {
        const pending = this.inFlight.get(text)
        if (pending && pending.generation === batchGeneration) {
          this.inFlight.delete(text)
          for (const resolve of pending.resolvers) {
            resolve([])
          }
        }
      }
      return
    }

    let updatedAny = false
    for (let index = 0; index < texts.length; index += 1) {
      const text = texts[index]
      const spans = results[index] ?? []
      const pending = this.inFlight.get(text)
      if (pending && pending.generation === batchGeneration) {
        this.inFlight.delete(text)
        for (const resolve of pending.resolvers) {
          resolve(spans)
        }
      }
      if (text.length <= MAX_CACHEABLE_TEXT_LENGTH) {
        this.setLruEntry(text, spans)
        updatedAny = true
      }
    }

    if (updatedAny) {
      this.notify()
    }
  }

  private setLruEntry(text: string, spans: RedactionSpan[]): void {
    if (this.cache.has(text)) {
      this.cache.delete(text)
    } else if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey)
      }
    }
    this.cache.set(text, spans)
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener()
    }
  }
}

export const knownSecretSpanCache = new KnownSecretSpanCache()
