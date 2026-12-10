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
    <section aria-labelledby="breathing-guide" className="panel flex flex-col items-center gap-5">
      <h2 id="breathing-guide" className="h-section self-start">{props.guide.title}</h2>
      <div aria-hidden="true" className="relative grid size-44 place-items-center">
        <span className="absolute inset-0 rounded-full border-[1.5px] border-dashed border-plum-400" />
        <div ref={circle} className="size-40 scale-60 rounded-full bg-plum-100 shadow-[inset_0_0_0_1.5px_var(--color-plum-200)]" />
        <span className="absolute size-3 rounded-full bg-plum-700" />
      </div>
      <div className="flex w-full flex-col gap-1 text-center">
        <p className="font-medium">{t("comfort.breatheIn", { seconds: breatheInSeconds })}</p>
        <p className="text-muted">{t("comfort.breatheOut", { seconds: breatheOutSeconds })}</p>
      </div>
    </section>
  );
}
