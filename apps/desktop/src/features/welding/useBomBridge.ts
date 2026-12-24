import { useLayoutEffect, type RefObject } from "react";
import type { CachedBomSession } from "../../app/tauri";



/** 宿主每秒接受一个 BOM 文档发来的消息数上限（该文档不可信）。 */
const MAX_MESSAGES_PER_SECOND = 8;
const MAX_DESIGNATORS = 512;

export function useBomBridge({
  frameRef,
  session,
  onSelect,
  onDismiss,
}: {
  frameRef: RefObject<HTMLIFrameElement>;
  session: CachedBomSession | null;
  onSelect: (designators: string[]) => void;
  onDismiss: () => void;
}) {
  useLayoutEffect(() => {
    if (!session) return;
    let lastSignature = "";
    let lastAt = 0;
    let stamps: number[] = [];
    const listen = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== "object" || Array.isArray(data)) return;
      if (data.token !== session.token) return;
      if (data.type === "partnest:bom-dismiss") { onDismiss(); return; }
      if (data.type !== "partnest:bom-selection" || !Array.isArray(data.designators)) return;
      const designators = data.designators as unknown[];
      if (!designators.length || designators.length > MAX_DESIGNATORS || designators.some((value) => typeof value !== "string" || !value || value.trim() !== value || value.length > 64)) return;
      // 不可信文档内部的去重不可依赖：被篡改的 BOM 可以来回交替上报选择，
      // 让每条消息都排在数据库锁后面排队执行。
      const signature = designators.join("\u0000");
      const now = Date.now();
      if (signature === lastSignature && now - lastAt < 150) return;
      stamps = stamps.filter((stamp) => now - stamp < 1000);
      if (stamps.length >= MAX_MESSAGES_PER_SECOND) return;
      stamps.push(now);
      lastSignature = signature;
      lastAt = now;
      onSelect(designators as string[]);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [frameRef, onDismiss, onSelect, session]);
}
