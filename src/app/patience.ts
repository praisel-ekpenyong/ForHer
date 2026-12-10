import { useEffect, useState } from "react";

/** `answer`, or `fallback` if it hasn't settled within `ms`. */
export function withPatience<T>(answer: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([answer, new Promise<T>((resolve) => setTimeout(() => { resolve(fallback); }, ms))]);
}

/** Whether `ms` have passed since the component mounted. */
export function useHasWaited(ms: number): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => { setOver(true); }, ms);
    return () => { clearTimeout(timer); };
  }, [ms]);
  return over;
}
