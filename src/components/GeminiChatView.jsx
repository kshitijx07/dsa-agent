import React, { useState, useRef, useEffect } from 'react';
import { 
  Sparkles, 
  Send, 
  User, 
  RefreshCw, 
  Database, 
  Code2, 
  Copy, 
  Check
} from 'lucide-react';

const SUGGESTED_PROMPTS = [
  {
    icon: '🌳',
    title: 'Binary Search Tree',
    subtitle: 'Insertion, deletion & worst-case time complexity',
    prompt: 'Explain Binary Search Tree operations, insertion algorithm, and time complexity.',
    tag: 'O(log N)',
  },
  {
    icon: '⚡',
    title: 'QuickSort vs MergeSort',
    subtitle: 'In-place partitioning vs auxiliary memory',
    prompt: 'Compare QuickSort and MergeSort in terms of time and space complexity.',
    tag: 'SORTING',
  },
  {
    icon: '🕸️',
    title: 'Graph BFS Shortest Path',
    subtitle: 'Unweighted shortest paths & queue traversal',
    prompt: 'How does Breadth-First Search (BFS) calculate shortest paths in unweighted graphs?',
    tag: 'GRAPHS',
  },
  {
    icon: '📊',
    title: 'Dynamic Programming Matrix',
    subtitle: '0/1 Knapsack memoization table breakdown',
    prompt: 'Explain the 0/1 Knapsack problem using Dynamic Programming and table transitions.',
    tag: 'DP MATRIX',
  },
];

export default function GeminiChatView() {
  const [messages, setMessages] = useState([]);
  const [inputQuery, setInputQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSendMessage = async (customPrompt) => {
    const textToSend = customPrompt || inputQuery;
    if (!textToSend.trim() || isLoading) return;

    if (!customPrompt) setInputQuery('');
    
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: textToSend }
    ]);
    setIsLoading(true);

    try {
      const historyForApi = messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.content }],
        }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: textToSend, history: historyForApi }),
      });

      const data = await res.json();

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.answer || 'Could not generate response.',
          route: data.nextRoute || 'BOTH',
          context: data.retrievedContext,
          codeAnalysis: data.codeAnalysis,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: '❌ Error: Failed to connect to Multi-Agent Swarm backend.',
          route: 'ERROR',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (text, idx) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <div className="relative min-h-[calc(100vh-4.5rem)] flex flex-col justify-between max-w-5xl mx-auto px-4 sm:px-6 z-10 text-white">
      
      {/* Messages / Gemini Hero Screen */}
      <div className="flex-1 pt-8 pb-40 space-y-8">
        {messages.length === 0 ? (
          /* Gemini Style Centered Main Screen */
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center max-w-2xl mx-auto space-y-6">
            
            {/* Top Pill Badge */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-blue-950/60 border border-blue-600/30 text-xs font-mono font-bold text-blue-400">
              <Sparkles className="w-3.5 h-3.5 text-blue-400 fill-current" />
              <span>Gemini 2.5 Flash • LangGraph Multi-Agent Swarm</span>
            </div>

            {/* Main Greeting */}
            <div>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight font-sans">
                Hello, <span className="bg-gradient-to-r from-blue-400 via-blue-500 to-indigo-400 bg-clip-text text-transparent">Kshitij</span>
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 font-normal mt-2">
                What Data Structure or Algorithm would you like to explore today?
              </p>
            </div>

            {/* 4 Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 w-full text-left pt-3">
              {SUGGESTED_PROMPTS.map((item, index) => (
                <button
                  key={index}
                  onClick={() => handleSendMessage(item.prompt)}
                  className="group p-4 rounded-2xl bg-[#0e1017]/90 hover:bg-[#131622] border border-zinc-800 hover:border-blue-500/50 transition-all duration-300 shadow-md flex items-start gap-3.5 backdrop-blur-md"
                >
                  <span className="text-2xl p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white">
                    {item.icon}
                  </span>
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <h3 className="text-xs font-bold text-white group-hover:text-blue-400 transition-colors">
                        {item.title}
                      </h3>
                      <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 font-bold border border-blue-500/20">
                        {item.tag}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1 line-clamp-1">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              ))}
            </div>

          </div>
        ) : (
          /* Conversational Messages Feed */
          messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-lg shadow-blue-600/30">
                  <Sparkles className="w-4.5 h-4.5 fill-current text-white" />
                </div>
              )}

              <div className={`max-w-[90%] sm:max-w-[82%] space-y-3 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                
                {/* Agent Reasoning Pills */}
                {msg.role === 'assistant' && msg.route && (
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                    <span className="px-2.5 py-0.5 rounded-xl bg-blue-600 text-white font-bold shadow-sm">
                      Route: {msg.route}
                    </span>
                    {msg.context && (
                      <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-xl bg-zinc-900 border border-zinc-800 text-blue-400 font-medium">
                        <Database className="w-3 h-3 text-blue-400" />
                        <span>RAG Context Retrieved</span>
                      </span>
                    )}
                    {msg.codeAnalysis && (
                      <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-xl bg-zinc-900 border border-zinc-800 text-emerald-400 font-medium">
                        <Code2 className="w-3 h-3 text-emerald-400" />
                        <span>Big-O Analyzed</span>
                      </span>
                    )}
                  </div>
                )}

                {/* Message Box */}
                <div
                  className={`rounded-2xl p-5 text-xs sm:text-sm leading-relaxed shadow-lg ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white font-medium'
                      : 'bg-[#0e1017]/95 text-zinc-200 border border-zinc-800 backdrop-blur-md'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{msg.content}</div>

                  {msg.role === 'assistant' && (
                    <div className="mt-4 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-[11px]">
                      <button
                        onClick={() => handleCopy(msg.content, idx)}
                        className="flex items-center gap-1 text-zinc-400 hover:text-white transition-colors"
                      >
                        {copiedIndex === idx ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-blue-400" />
                            <span className="text-blue-400 font-mono font-bold">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span className="font-mono">Copy answer</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

              </div>

              {msg.role === 'user' && (
                <div className="w-9 h-9 rounded-xl bg-zinc-800 text-zinc-300 flex items-center justify-center font-bold text-xs shrink-0 shadow-md">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))
        )}

        {/* Loading Indicator */}
        {isLoading && (
          <div className="flex items-center gap-3 p-4 rounded-2xl bg-[#0e1017] border border-blue-600/30 max-w-md shadow-xl backdrop-blur-md">
            <div className="p-2 rounded-xl bg-blue-600 text-white">
              <RefreshCw className="w-4 h-4 animate-spin" />
            </div>
            <div className="text-xs font-mono text-zinc-400">
              <span className="font-bold text-blue-400">Supervisor Agent</span> routing graph...
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Floating Bottom Input Bar */}
      <div className="fixed bottom-6 left-0 right-0 max-w-4xl mx-auto px-4 z-20">
        
        {/* Quick Suggestion Pills */}
        <div className="flex gap-2 overflow-x-auto pb-2.5 justify-center no-scrollbar text-[11px] font-mono font-medium">
          <button
            onClick={() => handleSendMessage('Explain Binary Search Tree insertion & balancing')}
            className="px-3.5 py-1.5 rounded-xl bg-[#0e1017]/95 hover:border-blue-500 border border-zinc-800 text-zinc-300 whitespace-nowrap transition-colors backdrop-blur-md shadow-lg"
          >
            🌳 BST Insertion
          </button>
          <button
            onClick={() => handleSendMessage('QuickSort vs MergeSort space complexity comparison')}
            className="px-3.5 py-1.5 rounded-xl bg-[#0e1017]/95 hover:border-blue-500 border border-zinc-800 text-zinc-300 whitespace-nowrap transition-colors backdrop-blur-md shadow-lg"
          >
            ⚡ Sorting Complexity
          </button>
          <button
            onClick={() => handleSendMessage('Graph BFS vs DFS algorithm comparison')}
            className="px-3.5 py-1.5 rounded-xl bg-[#0e1017]/95 hover:border-blue-500 border border-zinc-800 text-zinc-300 whitespace-nowrap transition-colors backdrop-blur-md shadow-lg"
          >
            🕸️ BFS vs DFS
          </button>
        </div>

        {/* Floating Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="relative bg-[#0e1017]/95 backdrop-blur-2xl border border-zinc-800 hover:border-blue-500/60 rounded-2xl shadow-2xl transition-all p-2 flex items-center gap-2"
        >
          <input
            type="text"
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            placeholder="Ask Multi-Agent Swarm anything about Data Structures & Algorithms..."
            className="flex-1 px-4 py-2.5 text-xs sm:text-sm bg-transparent text-white placeholder-zinc-500 focus:outline-none font-sans"
          />

          <button
            type="submit"
            disabled={!inputQuery.trim() || isLoading}
            className="p-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-500 transition-all disabled:opacity-30 shrink-0 shadow-lg shadow-blue-600/30"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

    </div>
  );
}
