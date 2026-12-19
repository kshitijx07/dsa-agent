function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

class MetricsService {
  constructor() {
    this.counters = {
      requestsTotal: 0,
      apiErrors: 0,
      http2xx: 0,
      http4xx: 0,
      http5xx: 0,
      retrievalCalls: 0,
      embeddingFailures: 0,
      llmCalls: 0,
      tokensConsumed: 0,
      aiCostUsdMicros: 0,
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
      quotaRefunds: 0,
      outboxProcessed: 0,
      outboxDeadLetter: 0,
      webhookDlq: 0,
      featureFlagBlocks: 0,
      refreshTokenReuseDetected: 0,
    };
    this.latenciesMs = {
      http: [],
      retrieval: [],
      graphExecution: [],
      llm: [],
      sandbox: [],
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
    const val = Number(ms || 0);
    if (!Number.isFinite(val) || val < 0) return;
    arr.push(val);
    if (arr.length > 500) arr.shift();
  }

  _stats(arr) {
    if (!arr.length) return { avg: 0, p50: 0, p95: 0, p99: 0, samples: 0 };
    const sorted = [...arr].sort((a, b) => a - b);
    const avg = Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length);
    return {
      avg,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
      samples: sorted.length,
    };
  }

  snapshot() {
    const percentiles = {};
    const avgLatencyMs = {};
    for (const [k, arr] of Object.entries(this.latenciesMs)) {
      const s = this._stats(arr);
      percentiles[k] = s;
      avgLatencyMs[k] = s.avg;
    }
    return {
      counters: { ...this.counters },
      avgLatencyMs,
      latencyPercentilesMs: percentiles,
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssBytes: process.memoryUsage().rss,
    };
  }

  /**
   * Standard Prometheus text exposition format (0.0.4) for Grafana / Cloud Monitoring scrapers.
   */
  toPrometheusText({ poolStats = null } = {}) {
    const lines = [
      '# HELP dsa_uptime_seconds Process uptime in seconds.',
      '# TYPE dsa_uptime_seconds gauge',
      `dsa_uptime_seconds ${Math.round(process.uptime())}`,
      '# HELP dsa_memory_rss_bytes Resident set memory usage in bytes.',
      '# TYPE dsa_memory_rss_bytes gauge',
      `dsa_memory_rss_bytes ${process.memoryUsage().rss}`,
    ];

    for (const [name, value] of Object.entries(this.counters)) {
      const metricName = `dsa_${name.replace(/([A-Z])/g, '_$1').toLowerCase()}`;
      lines.push(`# TYPE ${metricName} counter`);
      lines.push(`${metricName} ${Number(value || 0)}`);
    }

    for (const [bucket, arr] of Object.entries(this.latenciesMs)) {
      const s = this._stats(arr);
      const safe = bucket.replace(/([A-Z])/g, '_$1').toLowerCase();
      lines.push(`# TYPE dsa_latency_${safe}_ms summary`);
      lines.push(`dsa_latency_${safe}_ms{quantile="0.5"} ${s.p50}`);
      lines.push(`dsa_latency_${safe}_ms{quantile="0.95"} ${s.p95}`);
      lines.push(`dsa_latency_${safe}_ms{quantile="0.99"} ${s.p99}`);
    }

    if (poolStats) {
      lines.push('# TYPE dsa_pg_pool_connections gauge');
      lines.push(`dsa_pg_pool_connections{state="total"} ${poolStats.totalCount || 0}`);
      lines.push(`dsa_pg_pool_connections{state="idle"} ${poolStats.idleCount || 0}`);
      lines.push(`dsa_pg_pool_connections{state="waiting"} ${poolStats.waitingCount || 0}`);
    }

    return `${lines.join('\n')}\n`;
  }
}

export const metricsService = new MetricsService();
