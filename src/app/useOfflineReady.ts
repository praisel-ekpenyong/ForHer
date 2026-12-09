import { useEffect, useState } from "react";

/**
 * True once the service worker is active, which happens only after it has
 * saved every app file. Until then, closing ForHer and reopening it with no
 * internet would fail, even though the open page still works.
 */
export function useOfflineReady(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let mounted = true;
    void navigator.serviceWorker.ready.then(() => {
      if (mounted) setReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return ready;
}
