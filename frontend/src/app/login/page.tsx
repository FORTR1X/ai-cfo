"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    const apiUrl = process.env.NEXT_PUBLIC_API_URL;

    if (!apiUrl) {
      setError("Не задан адрес API. Проверь файл .env.local.");
      setLoading(false);
      return;
    }

    try {
      const loginResponse = await fetch(`${apiUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const loginData = await loginResponse.json();

      if (!loginResponse.ok) {
        throw new Error(loginData.detail || "Не удалось выполнить вход.");
      }

      if (!loginData.access_token) {
        throw new Error("Сервер не вернул токен авторизации.");
      }

      const meResponse = await fetch(`${apiUrl}/auth/me`, {
        headers: {
          Authorization: `Bearer ${loginData.access_token}`,
        },
      });

      const meData = await meResponse.json();

      if (!meResponse.ok) {
        throw new Error(
          meData.detail || "Не удалось проверить авторизацию."
        );
      }

      sessionStorage.setItem(
        "ai_cfo_access_token",
        loginData.access_token
      );
      setPassword("");

      // Перенаправляем только после успешной проверки токена.
      router.replace("/");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ошибка соединения с сервером."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10 text-white">
      <div className="w-full max-w-md">
        <div className="mb-10 text-center">
          <div className="text-4xl font-bold tracking-tight">
            AI <span className="text-emerald-400">CFO</span>
          </div>
          <p className="mt-3 text-sm text-slate-400">
            Ваш персональный финансовый директор
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl">
          <h1 className="text-2xl font-semibold">Вход в аккаунт</h1>
          <p className="mt-2 text-sm text-slate-400">
            Войдите, чтобы открыть свою финансовую панель.
          </p>

          <form onSubmit={handleLogin} className="mt-8 space-y-5">
            <div>
              <label htmlFor="email" className="mb-2 block text-sm text-slate-300">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none transition focus:border-emerald-400"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-sm text-slate-300">
                Пароль
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none transition focus:border-emerald-400"
                placeholder="Введите пароль"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-900 bg-rose-950/40 p-3 text-sm text-rose-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-400 px-4 py-3 font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Выполняется вход..." : "Войти"}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-slate-600">
          AI CFO · Персональное управление финансами
        </p>
      </div>
    </main>
  );
}
