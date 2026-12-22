import assert from "node:assert/strict";
import {
  holdCallAudioSession,
  setCallAudioSession,
} from "../packages/conversation-calls/src/engine/packages/client/src/lib/call-audio-session.ts";

// iOS refuses the microphone while the Engine's "ambient" mode is set, so a call must leave it and restore it.
const audioSession = { type: "ambient" };
setCallAudioSession("play-and-record");
assert.equal(audioSession.type, "ambient", "nothing changes outside a call");

const release = holdCallAudioSession({ audioSession });
assert.equal(audioSession.type, "playback", "voices play with the silent switch on");
setCallAudioSession("play-and-record");
assert.equal(audioSession.type, "play-and-record", "the microphone can open");
release();
assert.equal(audioSession.type, "ambient", "the Engine's mode comes back");
setCallAudioSession("playback");
release();
assert.equal(audioSession.type, "ambient", "a late microphone stop changes nothing");

// Browsers without the Audio Session API.
holdCallAudioSession({})();
console.log("Calls audio session regression passed");
