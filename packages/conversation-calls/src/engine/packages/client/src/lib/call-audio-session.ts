// The page's audio session (navigator.audioSession), which only WebKit has, so every browser on an iPhone or iPad.
// The Engine sets it to "ambient" when the page loads and at each unlock of its game sounds, and WebKit gives an
// "ambient" page no microphone.

type CallAudioSessionType = "playback" | "play-and-record";
type AudioSessionHost = { audioSession?: { type: string } };

let held: { session: { type: string }; previous: string } | null = null;

/** Set the mode for the running call. Does nothing outside one, so a late microphone stop cannot undo the release. */
export function setCallAudioSession(type: CallAudioSessionType) {
  if (!held) return;
  try {
    held.session.type = type;
  } catch {
    /* the browser keeps its own mode */
  }
}

/** Take the audio session for a call. Returns the release that restores the mode from before it. */
export function holdCallAudioSession(host: AudioSessionHost = navigator as AudioSessionHost): () => void {
  const session = host.audioSession;
  if (!session || held) return () => undefined;
  const own = { session, previous: session.type };
  held = own;
  setCallAudioSession("playback");
  return () => {
    if (held !== own) return;
    held = null;
    try {
      session.type = own.previous;
    } catch {
      /* the browser keeps its own mode */
    }
  };
}

/** Whether the call took the page out of its "ambient" session. */
let left = false;

function switchSession(from: string, to: string): boolean {
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session?.type !== from) return false;
    session.type = to;
    return true;
  } catch {
    // The call goes on with the session it has.
    return false;
  }
}

/**
 * Call it right before every start of the microphone, in the same step: the Engine may have set "ambient" again since
 * the last one. "auto" lets WebKit pick a session that records while the page does.
 */
export function leaveAmbientAudioSession(): void {
  if (switchSession("ambient", "auto")) left = true;
}

/** Gives the page its "ambient" session back, if the call changed it. Call it once the call's microphone is closed. */
export function returnToAmbientAudioSession(): void {
  if (left) switchSession("auto", "ambient");
  left = false;
}
