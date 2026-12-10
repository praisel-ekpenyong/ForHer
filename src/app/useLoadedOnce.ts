import { useEffect, useState } from "react";

/** The result of `load`, run once when the component mounts; undefined until it settles. */
export function useLoadedOnce<T>(load: () => Promise<T>): T | undefined {
  const [value, setValue] = useState<{ loaded: T }>();
  useEffect(() => {
    let mounted = true;
    void load().then((loaded) => {
      if (mounted) setValue({ loaded });
    });
    return () => {
      mounted = false;
    };
    // Loads once, on open: later changes to `load` are deliberately ignored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return value?.loaded;
}
