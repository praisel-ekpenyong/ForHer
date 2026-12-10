import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { BreathingGuide as BreathingGuideContent } from "../content/comfort.ts";

/** A circle that grows as she breathes in and shrinks as she breathes out. */
export function BreathingGuide(props: { guide: BreathingGuideContent }) {
  const { t } = useTranslation();
  const { breatheInSeconds, breatheOutSeconds } = props.guide;
  const circle = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = circle.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const total = breatheInSeconds + breatheOutSeconds;
    const animation = element.animate(
      [
        { transform: "scale(0.6)" },
        { transform: "scale(1)", offset: breatheInSeconds / total },
        { transform: "scale(0.6)" },
      ],
      { duration: total * 1000, iterations: Infinity, easing: "ease-in-out" },
    );
    return () => { animation.cancel(); };
  }, [breatheInSeconds, breatheOutSeconds]);

  return (
    <section aria-labelledby="breathing-guide" className="flex flex-col items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 id="breathing-guide" className="self-start text-xl font-semibold">{props.guide.title}</h2>
      <div ref={circle} aria-hidden="true" className="size-32 scale-60 rounded-full bg-berry-700/30" />
      <p>{t("comfort.breatheIn", { seconds: breatheInSeconds })}</p>
      <p>{t("comfort.breatheOut", { seconds: breatheOutSeconds })}</p>
    </section>
  );
}
