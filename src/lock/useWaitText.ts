import { useTranslation } from "react-i18next";

/** How long she waits before another PIN attempt, in words. */
export function useWaitText(): (seconds: number) => string {
  const { t } = useTranslation();
  return (seconds) => {
    if (seconds < 120) return t("lock.duration.seconds", { count: seconds });
    if (seconds < 2 * 3600) return t("lock.duration.minutes", { count: Math.ceil(seconds / 60) });
    return t("lock.duration.hours", { count: Math.ceil(seconds / 3600) });
  };
}
