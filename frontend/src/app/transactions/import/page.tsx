"use client";

import { useEffect } from "react";
import Link from "next/link";
import MobileNav from "@/components/mobile-nav";
import { useRouter } from "next/navigation";
import DocumentImportPanel from "@/components/document-import-panel";
import { useCurrency } from "@/lib/currency";

export default function TransactionImportPage() {
  const router = useRouter();
  const { currency } = useCurrency();

  useEffect(() => {
    if (!sessionStorage.getItem("ai_cfo_access_token")) {
      router.replace("/login");
    }
  }, [router]);

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <MobileNav />
      <div className="px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/transactions"
          className="mb-5 inline-flex text-sm text-slate-400 transition hover:text-white"
        >
          ← Назад к операциям
        </Link>
        <header className="mb-7">
          <h1 className="text-3xl font-semibold tracking-tight">Импорт операций</h1>
          <p className="mt-2 text-sm text-slate-400">
            Распознавание расходов и доходов из банковских документов.
          </p>
        </header>
        <DocumentImportPanel currency={currency} />
      </div>
      </div>
    </main>
  );
}
