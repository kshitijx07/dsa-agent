class MetricsService {
  constructor() {
    this.counters = {
      requestsTotal: 0,
      apiErrors: 0,
      retrievalCalls: 0,
      embeddingFailures: 0,
      llmCalls: 0,
      tokensConsumed: 0,
      sandboxExecutions: 0,
      mcpToolCalls: 0,
      semanticCacheHits: 0,
      exactCacheHits: 0,
      visionRequests: 0,
      privateNotesIndexed: 0,
      coachRuns: 0,
      briefRuns: 0,
      lessonsSaved: 0,
      attemptsIndexed: 0,
      revisionPacksBuilt: 0,
      offTopicPassagesDropped: 0,
    };
    this.latenciesMs = {
      retrieval: [],
      graphExecution: [],
      llm: [],
    };
  }

  inc(name, delta = 1) {
    if (Object.prototype.hasOwnProperty.call(this.counters, name)) {
      this.counters[name] += delta;
    }
  }

  observe(bucket, ms) {
    const arr = this.latenciesMs[bucket];
    if (!arr) return;
    arr.push(Number(ms || 0));
    if (arr.length > 200) arr.shift();
  }

  _avg(arr) {
    if (!arr.length) return 0;
    return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
  }

  snapshot() {
    return {
      counters: { ...this.counters },
      avgLatencyMs: {
        retrieval: this._avg(this.latenciesMs.retrieval),
        graphExecution: this._avg(this.latenciesMs.graphExecution),
        llm: this._avg(this.latenciesMs.llm),
      },
      uptimeSeconds: Math.round(process.uptime()),
    };
  }
}

export const metricsService = new MetricsService();
