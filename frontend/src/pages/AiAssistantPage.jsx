import { useEffect, useState } from 'react';
import { Bot, Send, Plus, Trash2, Sparkles, ShieldAlert } from 'lucide-react';
import { useMonth } from '../context/MonthContext';
import { useToast } from '../context/ToastContext';
import { aiService } from '../services/workforceApi';
import { extractErrorMessage } from '../services/api';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';

const SUGGESTED_QUESTIONS = [
  'Show me employees with the highest workload.',
  'Which brands have insufficient coverage next Sunday?',
  'Why was this roster flagged?',
  'Find backup employees for employee EMP005.',
  'Which employees have the most weekly offs?',
  'Summarize next month\'s coverage risks.',
  'Explain what happens if employee EMP016 is unavailable.',
  'Compare the current roster with the previous version.',
  'Which processes have the highest staffing risk?',
  'Suggest ways to distribute weekly offs more fairly.',
];

export default function AiAssistantPage() {
  const { year, month, monthLabel } = useMonth();
  const toast = useToast();

  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [modelName, setModelName] = useState('gemini-3.8-flash');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const loadConversations = async () => {
    try {
      const res = await aiService.listConversations();
      setGeminiConfigured(Boolean(res.data?.geminiConfigured));
      if (res.data?.model) setModelName(res.data.model);
      const convs = res.data?.conversations || [];
      setConversations(convs);
      if (convs[0] && !activeConvId) {
        setActiveConvId(convs[0].id);
        setMessages(convs[0].messages || []);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  const selectConversation = (conv) => {
    setActiveConvId(conv.id);
    setMessages(conv.messages || []);
  };

  const startNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
  };

  const deleteConv = async (id) => {
    try {
      await aiService.deleteConversation(id);
      if (activeConvId === id) {
        setActiveConvId(null);
        setMessages([]);
      }
      loadConversations();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const sendQuestion = async (qText = null) => {
    const question = (qText ?? input).trim();
    if (!question || sending) return;

    const optimisticUser = {
      id: `tmp-${Date.now()}`,
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    if (!qText) setInput('');
    setSending(true);

    try {
      const res = await aiService.chat({
        question,
        conversationId: activeConvId,
        year,
        month,
      });
      const { conversationId, message } = res.data;
      setActiveConvId(conversationId);
      setMessages((prev) => [...prev.filter((m) => m.id !== optimisticUser.id), optimisticUser, message]);
      loadConversations();
    } catch (err) {
      toast.error(extractErrorMessage(err));
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="DataStraw AI Workforce Assistant"
        description={`Grounded operational analytics & deterministic backup recommendations for ${monthLabel}`}
        breadcrumbs={[{ label: 'AI Workforce Assistant' }]}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge
              status={geminiConfigured ? 'ACTIVE' : 'PROBATION'}
              label={geminiConfigured ? `Gemini Live (${modelName})` : 'Grounded Local Engine Mode'}
            />
          </div>
        }
      />

      {/* Safety Notice */}
      <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 text-[#2563EB] shrink-0" />
        <span>
          <strong>AI Safety Guardrail:</strong> Responses are strictly grounded in live PostgreSQL workforce data and
          deterministic scheduling scores. AI outputs are recommendations only and never bypass hard constraints or directly publish rosters.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 min-h-[620px]">
        {/* Conversation History Sidebar */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card p-4 flex flex-col">
          <button
            onClick={startNewChat}
            className="w-full py-2 px-3 rounded-xl bg-[#2563EB] text-white text-xs font-semibold flex items-center justify-center gap-1.5 mb-3"
          >
            <Plus className="w-4 h-4" /> New Conversation
          </button>

          <p className="text-[11px] font-semibold uppercase text-[#64748B] mb-2">History</p>
          <div className="flex-1 space-y-1.5 overflow-y-auto max-h-[500px]">
            {conversations.length === 0 && (
              <p className="text-xs text-[#64748B] py-4 text-center">No saved chats yet</p>
            )}
            {conversations.map((c) => (
              <div
                key={c.id}
                className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs cursor-pointer ${
                  activeConvId === c.id
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] font-semibold'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
                onClick={() => selectConversation(c)}
              >
                <span className="truncate flex-1">{c.title}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteConv(c.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-[#DC2626]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Chat Area */}
        <div className="lg:col-span-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-card flex flex-col overflow-hidden">
          <div className="flex-1 p-5 overflow-y-auto space-y-4 max-h-[520px]">
            {messages.length === 0 ? (
              <div className="py-6 space-y-5">
                <div className="text-center max-w-lg mx-auto">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#06B6D4] text-white flex items-center justify-center mx-auto mb-3">
                    <Bot className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold">Ask DataStraw AI Workforce Assistant</h3>
                  <p className="text-xs text-[#64748B] mt-1">
                    Query live workloads, coverage risks, Sunday gaps, roster version diffs, or backup candidates.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      onClick={() => sendQuestion(q)}
                      className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[#2563EB] hover:bg-blue-50/40 dark:hover:bg-blue-950/20 text-xs font-medium flex items-start gap-2 transition"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#06B6D4] shrink-0 mt-0.5" />
                      <span>{q}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl p-4 text-sm ${
                      m.role === 'user'
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-[#F8FAFC] dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {m.role === 'assistant' && (
                      <div className="flex items-center gap-2 mb-2 text-[11px]">
                        <span className="font-bold text-[#2563EB] dark:text-[#06B6D4] flex items-center gap-1">
                          <Bot className="w-3.5 h-3.5" /> Recommendation
                        </span>
                        {m.metadata?.mode && (
                          <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px]">
                            {m.metadata.mode === 'gemini' ? `Gemini (${m.metadata.model})` : 'Deterministic DB Engine'}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">{m.content}</div>

                    {m.metadata?.cards?.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
                        {m.metadata.cards.map((card, i) => (
                          <div key={i} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs">
                            <p className="font-semibold mb-1">{card.title}</p>
                            <pre className="text-[11px] font-mono overflow-x-auto text-[#64748B] dark:text-slate-300">
                              {JSON.stringify(card.items?.slice(0, 4), null, 2)}
                            </pre>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="flex justify-start">
                <div className="px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs animate-pulse">
                  Querying PostgreSQL metrics &amp; generating recommendation...
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion();
            }}
            className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about coverage risks, workload, or backup recommendations (e.g. EMP005)..."
              className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#2563EB] text-white font-semibold text-sm flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-4 h-4" /> Ask
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
