import winston from 'winston';

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  defaultMeta: { service: 'dsa-multi-agent-swarm' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      ),
    }),
  ],
});

export function logAgentAction({ traceId, agent, tool, input, output, durationMs, status = 'SUCCESS' }) {
  logger.info({
    event: 'agent_tool_execution',
    traceId: traceId || 'N/A',
    agent: agent || 'UnknownAgent',
    tool: tool || 'N/A',
    input: typeof input === 'object' ? JSON.stringify(input) : input,
    output: typeof output === 'object' ? JSON.stringify(output) : output,
    durationMs: durationMs || 0,
    status,
  });
}
