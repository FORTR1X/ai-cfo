"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import MobileNav from "@/components/mobile-nav";
import { apiFetch } from "@/lib/api";
import { useCurrency, CURRENCIES } from "@/lib/currency";
import AiResponse from "@/components/ai-response";

type Message = { role: "user" | "assistant"; content: string; id: string; created_at?: string };

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}
function shiftMonth(value: string, offset: number) {
  const [year, month] = value.split("-").map(Number);
  const d = new Date(year, month - 1 + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

function formatMessageDate(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function AIAdvisorPage() {
  const router = useRouter();
  const { currency, setCurrency } = useCurrency();
  const [month, setMonth] = useState("");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setMonth(currentMonth());
    if (!sessionStorage.getItem("ai_cfo_access_token")) router.replace("/login");
  }, [router]);

  useEffect(() => {
    if (!month) return;
    let active = true;
    setMessages([]);
    setError("");
    setHistoryLoading(true);

    apiFetch<{ messages: Message[] }>(`/ai/financial-review/history?month=${month}`)
      .then((result) => {
        if (active) setMessages(result.messages);
      })
      .catch((err) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : "Не удалось загрузить историю диалога.";
        if (message === "AUTH_REQUIRED") router.replace("/login");
        else setError(message);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [month, router]);

  const [year, monthNumber] = month ? month.split("-").map(Number) : [0, 1];
  const monthLabel = month ? `${MONTHS[monthNumber - 1]} ${year}` : "Загрузка...";

  function logout() {
    sessionStorage.removeItem("ai_cfo_access_token");
    router.replace("/login");
  }

  async function sendMessage(text = input, retryMessageId?: string) {
    const question = text.trim();
    if (!question || loading || historyLoading || !month) return;

    const existingMessage = retryMessageId
      ? messages.find((item) => item.id === retryMessageId)
      : undefined;
    const userMessage: Message = existingMessage ?? {
      role: "user",
      content: question,
      id: String(Date.now()),
      created_at: new Date().toISOString(),
    };

    if (!retryMessageId) setMessages((items) => [...items, userMessage]);
    setInput("");
    setError("");
    setLoading(true);
    try {
      const result = await apiFetch<{ month: string; answer: string; messages: Message[] }>("/ai/financial-review", {
        method: "POST",
        body: JSON.stringify({
          month,
          currency,
          message: question,
        }),
      });
      setMessages((items) => [
        ...items.filter((item) => item.id !== userMessage.id),
        ...result.messages,
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось получить ответ AI.";
      if (message === "AUTH_REQUIRED") router.replace("/login");
      else setError(message);
    } finally {
      setLoading(false);
    }
  }

  async function clearDialog() {
    if (!month || loading || historyLoading || messages.length === 0) return;
    setError("");
    try {
      await apiFetch(`/ai/financial-review/history?month=${month}`, {
        method: "DELETE",
      });
      setMessages([]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось очистить историю.";
      if (message === "AUTH_REQUIRED") router.replace("/login");
      else setError(message);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage();
  }

  const suggestions = [
    "Проанализируй мои расходы и найди основные статьи трат.",
    "Где я могу сократить расходы без сильного влияния на качество жизни?",
    "Оцени мои бюджеты и укажи, какие категории требуют внимания.",
    "Дай краткий финансовый итог месяца и три практических рекомендации.",
  ];

  return (
    <main className="min-h-screen bg-slate-950 text-white lg:flex">
      <MobileNav />
      <aside className="hidden w-64 shrink-0 border-b border-slate-800 p-6 lg:block lg:min-h-screen lg:border-b-0 lg:border-r">
        <div className="mb-10 text-2xl font-bold tracking-tight">AI <span className="text-emerald-400">CFO</span></div>
        <nav className="space-y-2 text-sm">
          {[
            { label: "Обзор", href: "/" },
            { label: "Операции", href: "/transactions" },
            { label: "Бюджеты", href: "/budgets" },
            { label: "Отчёты", href: "/reports" },
            { label: "AI-советник", href: "/ai", active: true },
          ].map((item) => <Link key={item.href} href={item.href} className={`flex items-center rounded-xl border px-4 py-3 transition-all duration-200 ${item.href === "/ai" ? item.active ? "border-violet-300/40 bg-gradient-to-r from-violet-500/20 via-fuchsia-500/10 to-transparent font-semibold text-violet-200 shadow-[0_0_22px_rgba(168,85,247,0.12)]" : "border-violet-400/20 bg-violet-400/[0.04] text-violet-300 hover:border-violet-300/40 hover:bg-violet-400/10" : item.active ? "border-emerald-400/10 bg-emerald-400/10 text-emerald-400" : "border-transparent text-slate-400 hover:bg-slate-900 hover:text-white"}`}>{item.href === "/ai" && <span className={`mr-2 text-base ${item.active ? "animate-[aiSpark_2.8s_ease-in-out_infinite] text-violet-200" : "text-violet-300"}`}>✦</span>}{item.label}{item.href === "/ai" && !item.active && <span className="ml-auto rounded-full border border-violet-300/20 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-violet-300/80">AI</span>}{item.href === "/ai" && item.active && <span className="ml-auto h-1.5 w-1.5 animate-[aiPulse_2s_ease-in-out_infinite] rounded-full bg-violet-300" />}</Link>)}
        </nav>
        <div className="mt-12 rounded-2xl border border-slate-800 p-4"><p className="text-sm text-slate-400">AI CFO</p><p className="mt-2 text-sm">Ваш персональный финансовый помощник.</p></div>
        <button type="button" onClick={logout} className="mt-6 w-full rounded-xl border border-slate-800 px-4 py-3 text-left text-sm text-slate-400 hover:bg-slate-900">Выйти из аккаунта</button>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col p-3 sm:p-6 md:p-10">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-sm text-slate-400">Персональный финансовый анализ</p><h1 className="mt-1 text-3xl font-bold">AI-советник</h1><p className="mt-2 text-sm text-slate-500">Задавайте вопросы о доходах, расходах и бюджетах.</p></div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-slate-400"><span>Валюта</span><select value={currency} onChange={(e) => setCurrency(e.target.value as "RUB" | "EUR" | "USD")} className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-3 text-white">{CURRENCIES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 p-1"><button type="button" disabled={!month || loading} onClick={() => setMonth((v) => shiftMonth(v, -1))} className="rounded-lg px-3 py-2 text-slate-300 hover:bg-slate-800 disabled:opacity-40">←</button><span className="min-w-32 text-center text-sm font-medium capitalize">{monthLabel}</span><button type="button" disabled={!month || loading} onClick={() => setMonth((v) => shiftMonth(v, 1))} className="rounded-lg px-3 py-2 text-slate-300 hover:bg-slate-800 disabled:opacity-40">→</button></div>
          </div>
        </header>

        <div className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-900/70 bg-emerald-950/20 p-4 text-sm leading-6 text-slate-300">
          <span className="text-lg text-emerald-400">✦</span>
          <p>Советник анализирует реальные операции и бюджеты за выбранный месяц. Он не видит данные других месяцев и не заменяет профессиональную финансовую консультацию.</p>
        </div>

        <div className="flex min-h-[420px] flex-1 flex-col rounded-2xl border border-slate-800 bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4"><div><h2 className="font-semibold">Диалог с AI CFO</h2><p className="mt-1 text-xs text-slate-500">Контекст: {monthLabel}</p></div><button type="button" onClick={() => void clearDialog()} disabled={loading || historyLoading || messages.length === 0} className="text-xs text-slate-400 hover:text-white disabled:opacity-40">Очистить диалог</button></div>
          <div className="flex-1 space-y-4 p-5">
            {historyLoading ? <p className="py-8 text-center text-sm text-slate-500">Загружаем историю диалога...</p> : messages.length === 0 ? <div className="mx-auto max-w-2xl py-8 text-center"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-400/10 text-2xl text-emerald-400">✦</div><h3 className="mt-4 text-lg font-semibold">Чем могу помочь с финансами?</h3><p className="mt-2 text-sm text-slate-500">Выберите вопрос или напишите свой. Я использую финансовые данные за {monthLabel.toLowerCase()}.</p><div className="mt-6 grid gap-2 sm:grid-cols-2">{suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => void sendMessage(suggestion)} disabled={loading || historyLoading || !month} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-left text-sm text-slate-300 transition hover:border-emerald-500/50 hover:bg-slate-800 disabled:opacity-50">{suggestion}</button>)}</div></div> : messages.map((message) => <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}><div className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-7 md:max-w-[80%] ${message.role === "user" ? "bg-indigo-500/15 text-indigo-100" : "border border-slate-800 bg-slate-950/70 text-slate-200"}`}><div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"><span className="font-semibold text-slate-400">{message.role === "user" ? "Вы" : "AI CFO"}</span>{message.created_at && <time dateTime={message.created_at} className="text-slate-500" title={new Date(message.created_at).toLocaleString("ru-RU")}>{formatMessageDate(message.created_at)}</time>}</div>{message.role === "assistant" ? <AiResponse content={message.content} /> : message.content}</div></div>)}
            {loading && <div className="flex justify-start"><div className="rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-sm text-slate-400">AI анализирует данные и готовит ответ...</div></div>}
            {error && <div role="alert" className="rounded-xl border border-rose-900 bg-rose-950/30 p-4 text-sm text-rose-300">{error}<button type="button" onClick={() => { const last = messages[messages.length - 1]; if (last?.role === "user") void sendMessage(last.content, last.id); }} className="ml-3 underline">Повторить</button></div>}
          </div>
          <form onSubmit={handleSubmit} className="border-t border-slate-800 p-3 sm:p-4">
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end sm:gap-3"><textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} maxLength={4000} placeholder="Например: почему в этом месяце расходы выросли?" disabled={loading || historyLoading || !month} className="min-h-24 w-full min-w-0 flex-1 resize-y rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-emerald-400 disabled:opacity-50 sm:min-h-12" /><button type="submit" disabled={loading || historyLoading || !input.trim() || !month} className="w-full shrink-0 rounded-xl bg-emerald-400 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto">Отправить</button></div>
            <p className="mt-2 text-xs text-slate-600">Не отправляйте пароли, банковские реквизиты и другие секретные данные.</p>
          </form>
        </div>
      </section>
    </main>
  );
}
