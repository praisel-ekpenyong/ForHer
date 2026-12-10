import type { ReactNode } from "react";

/**
 * ForHer's icon set: drawn for ForHer, one 24-unit grid, one 1.75 stroke,
 * rounded ends like moulded plaster. Inline, so they ship in the precached
 * bundle and work offline. Decorative by default: the words beside an icon
 * carry its meaning. Pass `hidden={false}` only where a test or container
 * counts aria-hidden elements (the relief cards keep exactly one: their
 * illustration).
 */
type IconProps = { className?: string; hidden?: boolean };

function Icon(props: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...(props.hidden === false ? {} : { "aria-hidden": true })}
      className={props.className ?? "size-5 shrink-0"}
    >
      {props.children}
    </svg>
  );
}

export const ArrowLeftIcon = (p: IconProps) => (
  <Icon {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></Icon>
);

export const ChevronRightIcon = (p: IconProps) => (
  <Icon {...p}><path d="m9 5 7 7-7 7" /></Icon>
);

export const PhoneIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.6 3.5h2.2l1.6 4.1-2 1.3a11 11 0 0 0 6.7 6.7l1.3-2 4.1 1.6v2.2a2 2 0 0 1-2.1 2A16.5 16.5 0 0 1 4.6 5.6a2 2 0 0 1 2-2.1Z" />
  </Icon>
);

export const CheckIcon = (p: IconProps) => (
  <Icon {...p}><path d="m5 12.5 4.2 4.2L19 7" /></Icon>
);

export const CalendarIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none" />
  </Icon>
);

/** Three people, close together: the Support Circle. */
export const CircleIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="8" r="3" />
    <path d="M6.5 19.5a5.5 5.5 0 0 1 11 0" />
    <circle cx="5" cy="10" r="2.2" />
    <circle cx="19" cy="10" r="2.2" />
    <path d="M2 18a3.6 3.6 0 0 1 3.4-3.3M22 18a3.6 3.6 0 0 0-3.4-3.3" />
  </Icon>
);

/** A covered bowl: food and essentials. */
export const BowlIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0Z" />
    <path d="M9 7.5c-.8-1 .8-1.6 0-3M13 7.5c-.8-1 .8-1.6 0-3" />
    <path d="M8 20.5h8" />
  </Icon>
);

/** A basket packed and ready: Period Prep. */
export const BasketIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3.5 10h17l-1.6 8.4a2 2 0 0 1-2 1.6H7.1a2 2 0 0 1-2-1.6Z" />
    <path d="M8 10l3-6M16 10l-3-6M9.5 14v2.5M14.5 14v2.5" />
  </Icon>
);

/** An arched doorway: Comfort Mode and its setup. */
export const DoorwayIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 21V11a6 6 0 0 1 12 0v10" />
    <path d="M3.5 21h17" />
    <path d="M10 21v-6a2 2 0 0 1 4 0v6" />
  </Icon>
);

export const SlidersIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </Icon>
);

/** A four-point star: ForHer Plus. */
export const StarIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3.5c.6 4.4 2.1 5.9 6.5 6.5-4.4.6-5.9 2.1-6.5 6.5-.6-4.4-2.1-5.9-6.5-6.5 4.4-.6 5.9-2.1 6.5-6.5Z" />
    <path d="M18.5 16v4M16.5 18h4" />
  </Icon>
);

export const PersonIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20a7 7 0 0 1 14 0" />
  </Icon>
);

export const PinIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </Icon>
);

export const DropIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3.5s6 6.4 6 10.6a6 6 0 0 1-12 0c0-4.2 6-10.6 6-10.6Z" />
    <path d="M9.2 14.6a2.9 2.9 0 0 0 2.4 2.6" />
  </Icon>
);

export const LockIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    <path d="M12 14.5v2" />
  </Icon>
);

export const MessageIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V17h0A1.5 1.5 0 0 1 4 15.5Z" />
  </Icon>
);

export const AlertIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5v5.5" />
    <circle cx="12" cy="16.25" r=".6" fill="currentColor" />
  </Icon>
);

export const OfflineReadyIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z" />
    <path d="m8.5 12.2 2.4 2.4 4.6-4.9" />
  </Icon>
);

export const PlusIcon = (p: IconProps) => (
  <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>
);

export const DocumentIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.5 3.5h7l4 4v11a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z" />
    <path d="M13.5 3.5v4h4M8.5 12.5h7M8.5 16h5" />
  </Icon>
);
