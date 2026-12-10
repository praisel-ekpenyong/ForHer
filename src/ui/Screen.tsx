import type { ReactNode } from "react";

/** Links that sit at the top of a screen (back, account). */
export const topLink =
  "inline-flex min-h-11 items-center gap-2 rounded-full font-semibold text-ink underline decoration-ink/40 decoration-[1.5px] underline-offset-4 transition-colors hover:decoration-ink";

/**
 * Every screen of ForHer: the way back, the screen's title in the serif and a
 * line about it, then the screen's work below.
 */
export function Screen(props: {
  /** The screen's h1; null for a screen still loading what it is. */
  title: ReactNode;
  intro?: ReactNode;
  /** The way back, top left: a <Link> styled with `topLink`. */
  back?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="pb-2 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <div className="mx-auto w-full max-w-lg px-5">
          <div className="flex min-h-11 items-center">{props.back}</div>
          {props.title !== null && <h1 className="h-display mt-6">{props.title}</h1>}
          {props.intro && <p className="mt-3 max-w-[38ch] text-lg text-ink-soft">{props.intro}</p>}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-6">
        {props.children}
      </main>
    </div>
  );
}

/** A titled section of a screen: heading, optional words under it, then its content. */
export function Section(props: {
  id: string;
  title: ReactNode;
  intro?: ReactNode;
  children?: ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = props.headingLevel === 3 ? "h3" : "h2";
  return (
    <section aria-labelledby={props.id} className={`flex flex-col gap-3 ${props.className ?? ""}`}>
      <Heading id={props.id} className={props.headingLevel === 3 ? "h-sub" : "h-section"}>{props.title}</Heading>
      {props.intro && <p className="text-muted">{props.intro}</p>}
      {props.children}
    </section>
  );
}
