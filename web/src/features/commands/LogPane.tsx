import { useEffect, useRef, useState } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import { wsUrl } from "@/lib/token";

const THEME = {
  background: "#19191a",
  foreground: "#dcdcdc",
  cursor: "#19191a", // read-only: hide the cursor by blending it away
  selectionBackground: "#ff4b3a40",
  black: "#2b2b2c",
  brightBlack: "#8a8a8a",
  red: "#ff5b5b",
  green: "#4cd18c",
  yellow: "#ffc22e",
  blue: "#5ea2ff",
  magenta: "#d88cff",
  cyan: "#4fd1c5",
  white: "#ffffff",
};

/**
 * Live build output in a real (read-only) terminal: ANSI colours render
 * instead of leaking escape codes, and URLs are clickable via the web-links
 * addon — handy for `next dev`'s http://localhost:3000.
 */
export function LogPane({ runId }: { runId: string }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [exitCode, setExitCode] = useState<number | null | undefined>(undefined);

  // Callers mount this with key={runId}, so everything starts fresh per run.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const term = new XTerm({
      // "… Variable" is the family @fontsource declares; the bare name matches no
      // @font-face and quietly falls through to the system mono.
      fontFamily: '"JetBrains Mono Variable", "SF Mono", ui-monospace, Menlo, monospace',
      fontSize: 12,
      lineHeight: 1.3,
      disableStdin: true,
      cursorBlink: false,
      convertEol: true, // build logs use bare \n
      allowProposedApi: true,
      theme: THEME,
      scrollback: 20_000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon((event, uri) => window.open(uri, "_blank")));
    term.open(host);
    try {
      term.loadAddon(new WebglAddon()); // falls back to canvas/DOM if unsupported
    } catch {
      /* renderer fallback */
    }
    fit.fit();
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(host);

    const socket = new WebSocket(wsUrl(`/ws/command/${runId}`));
    socket.binaryType = "arraybuffer";
    socket.onmessage = (event) => {
      if (typeof event.data === "string") {
        try {
          const msg = JSON.parse(event.data) as { t: string; code?: number | null };
          if (msg.t === "exit") setExitCode(msg.code ?? null);
        } catch {
          term.write(event.data);
        }
        return;
      }
      term.write(new Uint8Array(event.data as ArrayBuffer));
    };

    return () => {
      socket.close();
      observer.disconnect();
      term.dispose();
    };
  }, [runId]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={hostRef} className="min-h-0 flex-1 bg-[#19191a] px-2 py-1.5" />
      {exitCode !== undefined && (
        <div
          className={`border-t border-hairline px-3.5 py-2 font-mono m3-label-sm ${
            exitCode === 0 ? "text-ok" : "text-err"
          }`}
        >
          exit {exitCode ?? "signal"}
        </div>
      )}
    </div>
  );
}
