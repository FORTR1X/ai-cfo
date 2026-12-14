"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { label: "Обзор", href: "/" },
  { label: "Операции", href: "/transactions" },
  { label: "Бюджеты", href: "/budgets" },
  { label: "Отчёты", href: "/reports" },
  { label: "AI-советник", href: "/ai" },
];

export default function MobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  function closeMenu() {
    setClosing(true);
    window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 220);
  }

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setClosing(true);
        window.setTimeout(() => {
          setOpen(false);
          setClosing(false);
        }, 220);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function logout() {
    sessionStorage.removeItem("ai_cfo_access_token");
    window.location.href = "/login";
  }

  return (
    <>
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-slate-800/90 bg-slate-950/95 px-5 py-4 backdrop-blur-md lg:hidden">
        <Link href="/" onClick={() => open && closeMenu()} className="text-xl font-bold tracking-tight">
          AI <span className="text-emerald-400">CFO</span>
        </Link>
        <button
          type="button"
          onClick={() => (open ? closeMenu() : setOpen(true))}
          aria-label={open ? "Закрыть меню" : "Открыть меню"}
          aria-expanded={open && !closing}
          aria-controls="mobile-navigation"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200 transition hover:border-emerald-400/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <span className="relative block h-4 w-5">
            <span className={`absolute left-0 top-0 h-0.5 w-5 rounded-full bg-current transition-all duration-200 ${open ? "translate-y-[7px] rotate-45" : ""}`} />
            <span className={`absolute left-0 top-[7px] h-0.5 w-5 rounded-full bg-current transition-all duration-200 ${open ? "opacity-0" : ""}`} />
            <span className={`absolute left-0 top-[14px] h-0.5 w-5 rounded-full bg-current transition-all duration-200 ${open ? "-translate-y-[7px] -rotate-45" : ""}`} />
          </span>
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Закрыть меню"
            onClick={closeMenu}
            className={`absolute inset-0 bg-black/65 backdrop-blur-[2px] ${closing ? "animate-[mobileFadeOut_220ms_ease-in_forwards]" : "animate-[mobileFadeIn_180ms_ease-out]"}`}
          />
          <aside
            id="mobile-navigation"
            aria-label="Основная навигация"
            className={`absolute inset-y-0 left-0 flex w-[min(84vw,320px)] flex-col border-r border-slate-800 bg-slate-950 px-5 pb-6 pt-5 shadow-2xl ${closing ? "animate-[mobileSlideOut_220ms_ease-in_forwards]" : "animate-[mobileSlideIn_220ms_cubic-bezier(0.22,1,0.36,1)]"}`}
          >
            <div className="mb-10 flex items-center justify-between">
              <Link href="/" onClick={closeMenu} className="text-2xl font-bold tracking-tight">
                AI <span className="text-emerald-400">CFO</span>
              </Link>
              <button type="button" onClick={closeMenu} aria-label="Закрыть меню" className="rounded-lg p-2 text-xl text-slate-400 transition hover:bg-slate-800 hover:text-white">×</button>
            </div>

            <nav className="space-y-2 text-sm">
              {ITEMS.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(item.href + "/");
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={closeMenu}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center rounded-xl border px-4 py-3.5 transition-all duration-200 ${item.href === "/ai" ? active ? "border-violet-300/40 bg-gradient-to-r from-violet-500/20 via-fuchsia-500/10 to-transparent font-semibold text-violet-200 shadow-[0_0_22px_rgba(168,85,247,0.12)]" : "border-violet-400/20 bg-violet-400/[0.04] text-violet-300 hover:border-violet-300/40 hover:bg-violet-400/10" : active ? "border-emerald-400/10 bg-emerald-400/10 font-medium text-emerald-400" : "border-transparent text-slate-300 hover:bg-slate-900 hover:text-white"}`}
                  >
                    {item.href === "/ai" && <span className={`mr-2 text-base ${active ? "animate-[aiSpark_2.8s_ease-in-out_infinite] text-violet-200" : "text-violet-300"}`}>✦</span>}
                    {item.label}
                    {item.href === "/ai" && !active && <span className="ml-auto rounded-full border border-violet-300/20 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-violet-300/80">AI</span>}
                    {active && <span className={`ml-auto h-1.5 w-1.5 rounded-full ${item.href === "/ai" ? "animate-[aiPulse_2s_ease-in-out_infinite] bg-violet-300" : "bg-emerald-400"}`} />}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-auto">
              <div className="mb-4 rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
                <p className="text-sm font-medium text-slate-300">AI CFO</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">Ваш персональный финансовый помощник.</p>
              </div>
              <button type="button" onClick={logout} className="w-full rounded-xl border border-slate-800 px-4 py-3 text-left text-sm text-slate-400 transition hover:border-rose-900 hover:bg-rose-950/30 hover:text-rose-300">
                Выйти из аккаунта
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
