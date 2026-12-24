import { useEffect, useState } from "react";

import { clockMs, elapsedSeconds, type ActiveCall } from "@/src/calls/store";

/** Secondes écoulées depuis que le son passe, rafraîchies chaque seconde. */
export function useCallSeconds(call: ActiveCall | null) {
  const connectedAt = call?.connectedAt ?? null;
  const ticking =
    connectedAt != null &&
    (call?.phase === "active" || call?.phase === "reconnecting");
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!ticking) return;
    const first = setTimeout(() => setNow(clockMs()), 0);
    const timer = setInterval(() => setNow(clockMs()), 1_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [ticking]);

  if (!ticking || now === 0) return 0;
  return elapsedSeconds(connectedAt, now);
}
