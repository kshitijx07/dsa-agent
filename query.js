import * as dotenv from 'dotenv';
dotenv.config();
import readlineSync from 'readline-sync';
import { multiAgentSwarmApp } from './multi-agent-graph.js';

let conversationHistory = [];

async function chatting(userQuestion) {
  try {
    const result = await multiAgentSwarmApp.invoke({
      userQuery: userQuestion,
      history: conversationHistory,
    });

    if (result.history) {
      conversationHistory = result.history;
    }

    console.log("\n=======================================================");
    console.log("🤖 Multi-Agent Swarm Response:");
    console.log("=======================================================");
    console.log((result.finalAnswer || "No answer generated.") + "\n");
  } catch (error) {
    console.error("\n❌ Error running Multi-Agent Swarm:", error.message || error);
  }
}

async function main() {
  const userProblem = readlineSync.question("Ask Multi-Agent Swarm anything--> ");
  if (!userProblem || userProblem.trim().toLowerCase() === 'exit') {
    console.log("Exiting chat loop.");
    return;
  }
  await chatting(userProblem);
  main();
}

main();
