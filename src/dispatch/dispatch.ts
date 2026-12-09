/**
 * Dispatch is the single place ForHer opens outbound links: `sms:`, `tel:`,
 * `wa.me` and map links. Nothing else in the app opens them, so tests can swap
 * in a recorder and check exactly what would have left the phone.
 */
export interface Dispatch {
  open(link: string): void;
}

/** How a link actually leaves the app; the browser and the recorder differ only here. */
type Opener = (link: string) => void;

const MAP_HOSTS = new Set(["www.google.com", "maps.google.com"]);

function isOutboundLink(link: string): boolean {
  if (!URL.canParse(link)) return false;
  const url = new URL(link);
  if (url.protocol === "sms:" || url.protocol === "tel:") return true;
  if (url.protocol !== "https:") return false;
  if (url.hostname === "wa.me") return true;
  return MAP_HOSTS.has(url.hostname) && url.pathname.startsWith("/maps");
}

function createDispatch(opener: Opener): Dispatch {
  return {
    open: (link) => {
      if (!isOutboundLink(link)) {
        // The link is left out: it can carry her message and phone numbers.
        throw new Error("Dispatch refused a link: not an outbound link");
      }
      opener(link);
    },
  };
}

export interface RecordingDispatch {
  dispatch: Dispatch;
  /** Links opened so far, oldest first. */
  opened: readonly string[];
}

export function createRecordingDispatch(): RecordingDispatch {
  const opened: string[] = [];
  return {
    dispatch: createDispatch((link) => opened.push(link)),
    opened,
  };
}

/**
 * The real Dispatch. `sms:` and `tel:` hand over to the phone's own apps in
 * place; web links (WhatsApp, maps) open outside ForHer.
 */
export const browserDispatch: Dispatch = createDispatch((link) => {
  if (link.startsWith("https:")) {
    window.open(link, "_blank", "noopener,noreferrer");
  } else {
    window.location.assign(link);
  }
});
