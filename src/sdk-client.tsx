import type { ReactNode } from "react";

// Shim tối thiểu cho các component SDK nội bộ dùng trong giao diện.
export function SafeAreaTopScrim(_props: { backgroundColor?: string }) {
  return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

function Fill({ children, scroll }: { children: ReactNode; scroll?: boolean }) {
  return <div className={scroll ? "min-h-0 flex-1 overflow-y-auto" : "min-h-0 flex-1"}>{children}</div>;
}

export function OneScreen({ children, maxWidth, className }: {
  children: ReactNode; maxWidth?: string; className?: string;
}) {
  return (
    <div className={`mx-auto flex min-h-dvh w-full flex-col ${className ?? ""}`}
      style={maxWidth ? { maxWidth } : undefined}>
      {children}
    </div>
  );
}
OneScreen.Fill = Fill;
