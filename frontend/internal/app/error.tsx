"use client";
import { useEffect, useRef } from "react";

export default function ErrorPage() {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    function retry(event: MessageEvent) {
      if (
        event.source === frame.current?.contentWindow &&
        event.origin === location.origin &&
        event.data === "kryadha-retry"
      )
        location.reload();
    }
    window.addEventListener("online", () => location.reload(), {
      once: true,
      signal: controller.signal,
    });
    window.addEventListener("message", retry);
    return () => {
      controller.abort();
      window.removeEventListener("message", retry);
    };
  }, []);
  return (
    <iframe
      title="Connection lost"
      ref={frame}
      src="/offline.html"
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        border: 0,
      }}
    />
  );
}
