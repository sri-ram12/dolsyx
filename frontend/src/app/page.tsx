"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/auth-context";
import { useRouter } from "next/navigation";
import { Lock, MessageSquare, Video, Smartphone, ArrowRight, ShieldCheck } from "lucide-react";

export default function Home() {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [checkingAuth, setCheckingAuth] = useState(false);

  useEffect(() => {
    const hasToken = typeof window !== "undefined" && !!localStorage.getItem("dolsyx_token");
    if (isAuthenticated || hasToken) {
      setCheckingAuth(true);
      router.replace("/chat");
    }
  }, [isAuthenticated, router]);

  return (
    <main className="min-h-screen w-full overflow-y-auto bg-[#070B12] text-white flex flex-col justify-between">
      {/* Top Navigation */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
            <Lock className="w-5 h-5 text-emerald-400" />
          </div>
          <span className="text-xl font-bold tracking-tight">DOLSYX</span>
        </div>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/privacy" className="text-slate-300 hover:text-white transition-colors">
            Privacy Policy
          </Link>
          <Link href="/terms" className="text-slate-300 hover:text-white transition-colors">
            Terms
          </Link>
          <Link
            href="/login"
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold transition-colors"
          >
            {checkingAuth ? "Opening Chats..." : "Sign In"}
          </Link>
        </nav>
      </header>

      {/* Public App Overview (Visible without login for Google OAuth compliance) */}
      <section className="w-full max-w-5xl mx-auto px-6 py-16 text-center flex flex-col items-center">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/25 text-emerald-300 text-xs font-medium mb-6">
          <ShieldCheck className="w-4 h-4" />
          End-to-End Encrypted Messaging & Calling
        </div>

        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight max-w-3xl leading-tight">
          Private real-time chat, media sharing, and HD calling with DOLSYX.
        </h1>

        <p className="mt-5 text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
          DOLSYX connects your Android phone and web browser with end-to-end encrypted messaging,
          encrypted photo and video sharing, voice and video calls, and instant linked-device access.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold transition-colors"
          >
            Sign In to DOLSYX <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/register"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold transition-colors"
          >
            Create Account
          </Link>
        </div>

        <div className="mt-14 grid grid-cols-1 sm:grid-cols-3 gap-5 w-full text-left">
          <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10">
            <MessageSquare className="w-6 h-6 text-emerald-400 mb-3" />
            <h2 className="font-semibold text-base">Zero-Knowledge E2EE Chat</h2>
            <p className="text-sm text-slate-400 mt-1.5">
              Messages, voice notes, photos, and videos are encrypted client-side before leaving your device.
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10">
            <Video className="w-6 h-6 text-cyan-400 mb-3" />
            <h2 className="font-semibold text-base">Audio & Video Calling</h2>
            <p className="text-sm text-slate-400 mt-1.5">
              Direct WebRTC voice and HD video calls across Android mobile and desktop web browsers.
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10">
            <Smartphone className="w-6 h-6 text-violet-400 mb-3" />
            <h2 className="font-semibold text-base">Linked Devices</h2>
            <p className="text-sm text-slate-400 mt-1.5">
              Pair your web browser securely using biometric QR confirmation and manage active sessions remotely.
            </p>
          </div>
        </div>
      </section>

      {/* Public Compliance Footer */}
      <footer className="w-full border-t border-white/10 py-6 px-6 text-sm text-slate-400">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <span>DOLSYX &mdash; Private Messaging &amp; Calling</span>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-white transition-colors">
              Terms of Service
            </Link>
            <Link href="/delete-account" className="hover:text-white transition-colors">
              Delete Account
            </Link>
            <a href="mailto:chandusonti70@gmail.com" className="hover:text-white transition-colors">
              Support: chandusonti70@gmail.com
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
