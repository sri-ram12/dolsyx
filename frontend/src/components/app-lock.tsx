"use client";

import React, { useState, useEffect, useRef } from "react";
import { Lock, ArrowRight, ShieldAlert, Fingerprint } from "lucide-react";
import { useTheme } from "@/context/theme-context";
import { useAuth } from "@/context/auth-context";

interface AppLockProps {
  onUnlock: () => void;
}

export default function AppLock({ onUnlock }: AppLockProps) {
  const [pinDigits, setPinDigits] = useState<string[]>(Array(4).fill(""));
  const [error, setError] = useState("");
  const { theme } = useTheme();
  const { user } = useAuth();
  const [bioAvailable, setBioAvailable] = useState(false);
  const inputRefs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
  ];

  const [pinLength, setPinLength] = useState(4);

  useEffect(() => {
    if (user && user.email && typeof window !== "undefined") {
      const bioEnabled = localStorage.getItem(`dolsyx_bio_enabled_${user.email.toLowerCase()}`);
      if (bioEnabled === "true") {
        setBioAvailable(true);
      }
    }
  }, [user]);

  const handleBioUnlock = async () => {
    if (!user || !user.email) return;
    try {
      const credIdBase64 = localStorage.getItem(`dolsyx_bio_cred_id_${user.email.toLowerCase()}`);
      if (!credIdBase64) throw new Error("No credentials found");
      const credId = new Uint8Array(atob(credIdBase64).split("").map(c => c.charCodeAt(0)));
      
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [{ type: "public-key", id: credId }],
          userVerification: "required"
        }
      });
      if (credential) {
        sessionStorage.setItem("dolsyx_unlocked", "true");
        onUnlock();
      }
    } catch (err: any) {
      console.error(err);
      setError("Biometric verification failed.");
    }
  };

  useEffect(() => {
    // Detect PIN configuration length from local storage hash target
    const storedHash = localStorage.getItem("dolsyx_pin_hash");
    if (storedHash) {
      // We will dynamically allow input up to 6 digits. Enter will submit or auto-submit when filled.
      // E.g. Check length if they enter digits
    }
    inputRefs[0].current?.focus();
  }, []);

  const handleDigitChange = (index: number, val: string) => {
    const digit = val.replace(/[^0-9]/g, "").slice(-1);
    const newDigits = [...pinDigits];
    newDigits[index] = digit;
    setPinDigits(newDigits);
    setError("");

    if (digit && index < pinLength - 1) {
      inputRefs[index + 1].current?.focus();
    }

    // Auto verify if all fields filled
    const entered = newDigits.slice(0, pinLength).join("");
    if (entered.length === pinLength && !newDigits.slice(0, pinLength).includes("")) {
      verifyPin(entered);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (!pinDigits[index] && index > 0) {
        const newDigits = [...pinDigits];
        newDigits[index - 1] = "";
        setPinDigits(newDigits);
        inputRefs[index - 1].current?.focus();
      } else {
        const newDigits = [...pinDigits];
        newDigits[index] = "";
        setPinDigits(newDigits);
      }
    }
  };

  const verifyPin = async (enteredPin: string) => {
    const storedHash = localStorage.getItem("dolsyx_pin_hash");
    if (!storedHash) {
      onUnlock();
      return;
    }

    // Hash entered PIN using SHA-256
    const msgBuffer = new TextEncoder().encode(enteredPin);
    const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");

    if (hashHex === storedHash) {
      sessionStorage.setItem("dolsyx_unlocked", "true");
      onUnlock();
    } else {
      setError("Incorrect PIN. Please try again.");
      setPinDigits(Array(pinLength).fill(""));
      inputRefs[0].current?.focus();
    }
  };

  const togglePinLength = () => {
    const nextLen = pinLength === 4 ? 6 : 4;
    setPinLength(nextLen);
    setPinDigits(Array(nextLen).fill(""));
    setError("");
    setTimeout(() => {
      inputRefs[0].current?.focus();
    }, 50);
  };

  return (
    <div className="fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-[var(--theme-bg-main)] px-4">
      <div className="w-full max-w-md space-y-8 rounded-2xl border border-[var(--theme-border-color)] bg-[var(--theme-surface)] p-8 shadow-2xl backdrop-blur-xl text-center">
        <div className="flex flex-col items-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--theme-accent)]/15 text-[var(--theme-accent)] border border-[var(--theme-accent)]/25 shadow-md">
            <Lock className="h-7 w-7" />
          </div>
          <h2 className="mt-6 text-2xl font-black text-[var(--theme-text-primary)]">App Locked</h2>
          <p className="mt-2 text-xs text-[var(--theme-text-secondary)]">Enter your secure PIN to access DOLSYX Messenger</p>
        </div>

        {error && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3.5 text-xs text-red-400">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-center gap-3">
          {Array.from({ length: pinLength }).map((_, idx) => (
            <input
              key={idx}
              ref={inputRefs[idx]}
              type="password"
              pattern="[0-9]*"
              inputMode="numeric"
              maxLength={1}
              value={pinDigits[idx] || ""}
              onChange={(e) => handleDigitChange(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              className="h-12 w-12 text-center text-xl font-bold rounded-xl border border-[var(--theme-border-color)] bg-[var(--theme-bg-sidebar-search)] text-[var(--theme-text-primary)] focus:border-[var(--theme-accent)] focus:outline-none transition-all"
            />
          ))}
        </div>

        <div className="pt-2">
          <button
            onClick={togglePinLength}
            className="text-[10px] font-bold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors cursor-pointer"
          >
            Switch to {pinLength === 4 ? "6" : "4"}-digit PIN entry
          </button>
        </div>

        {/* Biometric Unlock Button */}
        {bioAvailable && (
          <div className="pt-4 mt-4 border-t border-zinc-800">
            <button
              onClick={handleBioUnlock}
              className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] hover:bg-[var(--theme-accent)]/20 transition-all font-bold text-sm cursor-pointer"
            >
              <Fingerprint className="h-5 w-5" />
              Unlock with Fingerprint
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
