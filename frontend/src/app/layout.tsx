import type { Metadata, Viewport } from "next";
import "./globals.css";

import { AuthProvider } from "@/context/auth-context";
import { SocketProvider } from "@/context/socket-context";
import { ThemeProvider } from "@/context/theme-context";
import { ToastProvider } from "@/context/toast-context";
import { E2EEProvider } from "@/context/e2ee-context";
import InstallAppPrompt from "@/components/install-app-prompt";

const geistSans = {
  variable: "font-sans",
};

const geistMono = {
  variable: "font-mono",
};

export const metadata: Metadata = {
  title: "DOLSYX - Premium Real-time Messaging",
  description: "Experience premium, modern, real-time messaging with DOLSYX.",
  manifest: "/manifest.json",
  verification: {
    google: "HxtTGDEDTZ2FlIZbCcg1Yj3udICO2VhHhKzkeL7GxPc",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "DOLSYX",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      style={{ height: "100dvh" }}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var p=JSON.parse(localStorage.getItem('dolsyx_appearance_prefs')||'null');if(p){var d=p.themeMode==='dark'||(p.themeMode==='system'&&window.matchMedia('(prefers-color-scheme:dark)').matches);document.documentElement.style.colorScheme=d?'dark':'light';if(d){document.documentElement.style.setProperty('--theme-bg-app','#12171D');document.documentElement.style.setProperty('--theme-text-primary','#F1F5F9');}if(p.fontSize){document.documentElement.classList.add('font-scale-'+(p.fontSize==='medium'?'default':p.fontSize));}}}catch(e){}`,
          }}
        />
      </head>
      <body
        className="flex flex-col bg-[var(--theme-bg-app)] text-[var(--theme-text-primary)] transition-colors duration-300 selection:bg-[var(--theme-accent)] selection:text-[var(--theme-accent-text)] safe-top safe-bottom safe-left safe-right"
        style={{ height: "100dvh", overscrollBehavior: "none" }}
      >
        <ToastProvider>
          <ThemeProvider>
            <AuthProvider>
              <E2EEProvider>
                <SocketProvider>
                  {children}
                  <InstallAppPrompt />
                </SocketProvider>
              </E2EEProvider>
            </AuthProvider>
          </ThemeProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
