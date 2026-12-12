import readlineSync from 'readline-sync';
import { dsaService } from '../services/dsaService.js';
import { closePool } from '../db/pool.js';

const THREAD_ID = `cli-${Date.now()}`;
let conversationHistory = [];

async function chatting(userQuestion) {
  try {
    const result = await dsaService.chatOrSolve({
      question: userQuestion,
      history: conversationHistory,
      threadId: THREAD_ID,
    });

    conversationHistory = result.history || [];
    console.log('\n=======================================================');
    console.log(`🤖 DSA Swarm [${result.intent}] (${result.durationMs}ms, ${result.cumulativeTokens} tokens)`);
    console.log('=======================================================');
    console.log((result.answer || 'No answer generated.') + '\n');
  } catch (error) {
    console.error('\n❌ Error running Multi-Agent Swarm:', error.message || error);
  }
}

async function main() {
  const userProblem = readlineSync.question('Ask DSA Intelligence Swarm anything (or "exit") --> ');
  if (!userProblem || userProblem.trim().toLowerCase() === 'exit') {
    console.log('Exiting chat loop.');
    await closePool();
    return;
  }
  await chatting(userProblem);
  await main();
}

main();
