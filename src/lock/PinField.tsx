import { PIN_LENGTH } from "./pin.ts";

const field = "rounded-xl border border-ink-700/40 bg-white px-3 py-2 text-lg tracking-widest";

/**
 * A PIN input. The browser is asked not to remember or suggest what is typed,
 * and the value lives only in the form, which is cleared after each try.
 */
export function PinField(props: { name: string; label: string; invalid?: boolean; disabled?: boolean }) {
  return (
    <label className="flex flex-col gap-1">
      {props.label}
      <input
        name={props.name}
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={PIN_LENGTH}
        autoComplete="off"
        required
        disabled={props.disabled}
        aria-invalid={props.invalid}
        className={field}
      />
    </label>
  );
}
