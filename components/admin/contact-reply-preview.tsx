"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

// How a contact-page auto-reply looks to the person who gets it: the email in
// a sandboxed frame (no scripts, links open in a new tab) and the text as a
// phone bubble. Used by Settings -> Contact replies and the submission sheets.

export function EmailFrame({ html, subject, className, title = "Email preview" }: { html: string; subject?: string; className?: string; title?: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(640);
  // Links in the preview open in a new tab instead of inside the frame.
  const doc = html.replace("<head>", '<head><base target="_blank">');

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    const fit = () => {
      const body = frame.contentDocument?.body;
      if (body) setHeight(Math.min(Math.max(body.scrollHeight + 8, 320), 1600));
    };
    frame.addEventListener("load", fit);
    return () => frame.removeEventListener("load", fit);
  }, [doc]);

  return (
    <div className={cn("overflow-hidden rounded-xl border bg-white", className)}>
      {subject !== undefined && (
        <div className="border-b bg-muted/40 px-4 py-2.5 text-sm">
          <span className="text-muted-foreground">Subject: </span>
          <span className="font-medium text-foreground">{subject || "(no subject)"}</span>
        </div>
      )}
      {/* allow-same-origin only so the frame can be measured; no scripts run. */}
      <iframe ref={ref} title={title} srcDoc={doc} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" className="block w-full border-0" style={{ height }} />
    </div>
  );
}

export function SmsBubble({ body, from = "Ctrl+P", className }: { body: string; from?: string; className?: string }) {
  return (
    <div className={cn("mx-auto w-full max-w-[320px] rounded-[28px] border-[6px] border-zinc-900 bg-zinc-50 p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900", className)}>
      <p className="mb-3 text-center text-[11px] font-medium text-zinc-500">{from}</p>
      <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-zinc-200 px-3.5 py-2.5 text-[14px] leading-snug text-zinc-900 dark:bg-zinc-700 dark:text-zinc-50">
        {body || <span className="text-zinc-500">(empty)</span>}
      </div>
    </div>
  );
}
