import { state } from "./state.js";

const RMS_THRESHOLD = 0.04;
const PEAK_THRESHOLD = 0.65;
const PEAK_MIN_RMS = 0.018;
const RESET_THRESHOLD = 0.015;
const CHECK_MS = 100;
const COOLDOWN_MS = 30000;
const SENSITIVITY_KEY = "cura.sound.sensitivity";
const MULTIPLIERS = { low: 1.25, medium: 1, high: 0.72 };

function loadSensitivity() {
  try {
    const saved = localStorage.getItem(SENSITIVITY_KEY);
    return MULTIPLIERS[saved] ? saved : "medium";
  } catch (error) {
    return "medium";
  }
}

let sensitivity = loadSensitivity();

let active = false;
let context = null;
let stream = null;
let source = null;
let analyser = null;
let data = null;
let useFloat = true;
let frame = 0;
let lastCheck = 0;
let cooldownUntil = 0;
let armed = true;
let alertHandler = null;
let wired = false;

function dispatchMonitor() {
  document.dispatchEvent(new CustomEvent("cura:monitor-changed", { detail: { on: active } }));
}

function dispatchLevel(level, rms, peak) {
  document.dispatchEvent(new CustomEvent("cura:level", { detail: { level, rms, peak } }));
}

function micError(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone access is blocked. Allow it in your browser settings, then try again.";
    case "NotFoundError":
      return "No microphone was found on this device.";
    case "NotReadableError":
      return "The microphone is busy in another app. Close that app and try again.";
    default:
      return "The microphone could not start. Check your browser permissions.";
  }
}

function onVisibility() {
  if (!active || !stream) {
    return;
  }
  const tracks = stream.getAudioTracks();
  if (document.hidden) {
    tracks.forEach((track) => {
      track.enabled = false;
    });
    if (context?.state === "running") {
      context.suspend().catch(() => {});
    }
  } else {
    tracks.forEach((track) => {
      track.enabled = true;
    });
    if (context?.state === "suspended") {
      context.resume().catch(() => {});
    }
    lastCheck = 0;
  }
}

export function initSoundMonitor({ onAlert } = {}) {
  alertHandler = typeof onAlert === "function" ? onAlert : null;
  if (wired) {
    return;
  }
  wired = true;
  document.addEventListener("visibilitychange", onVisibility);
}

export function isMonitoring() {
  return active;
}

export function getSensitivity() {
  return sensitivity;
}

export function setSensitivity(value) {
  if (!MULTIPLIERS[value]) {
    return sensitivity;
  }
  sensitivity = value;
  try {
    localStorage.setItem(SENSITIVITY_KEY, value);
  } catch (error) {
    // Storage is optional.
  }
  return sensitivity;
}

function loop(now) {
  if (!active) {
    return;
  }
  frame = requestAnimationFrame(loop);
  if (now - lastCheck < CHECK_MS || !analyser || !data) {
    return;
  }
  lastCheck = now;

  if (useFloat) {
    analyser.getFloatTimeDomainData(data);
  } else {
    analyser.getByteTimeDomainData(data);
  }

  let sum = 0;
  let peak = 0;
  for (let index = 0; index < data.length; index++) {
    const sample = useFloat ? data[index] : (data[index] - 128) / 128;
    sum += sample * sample;
    const magnitude = Math.abs(sample);
    if (magnitude > peak) {
      peak = magnitude;
    }
  }
  const rms = Math.sqrt(sum / data.length);
  const level = Math.min(1, rms / 0.08);
  dispatchLevel(level, rms, peak);

  const multiplier = MULTIPLIERS[sensitivity] || 1;
  if (rms <= RESET_THRESHOLD * multiplier) {
    armed = true;
  }
  const loud = rms >= RMS_THRESHOLD * multiplier
    || (peak >= PEAK_THRESHOLD * multiplier && rms >= PEAK_MIN_RMS * multiplier);
  if (loud && armed && now >= cooldownUntil) {
    armed = false;
    cooldownUntil = now + COOLDOWN_MS;
    alertHandler?.();
  }
}

function release() {
  if (frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  try {
    source?.disconnect();
  } catch (error) {
    // Already disconnected.
  }
  try {
    stream?.getTracks().forEach((track) => track.stop());
  } catch (error) {
    // The stream is already closed.
  }
  const closing = context;
  context = null;
  if (closing && closing.state !== "closed") {
    closing.close().catch(() => {});
  }
  stream = null;
  source = null;
  analyser = null;
  data = null;
}

export async function startMonitoring() {
  if (active) {
    return { ok: true };
  }
  if (window.isSecureContext === false) {
    return { ok: false, message: "The microphone needs HTTPS or localhost. Open CURA from a secure address." };
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return { ok: false, message: "This browser cannot open the microphone. Use a current browser." };
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) {
    return { ok: false, message: "This browser cannot analyse sound." };
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    });
  } catch (error) {
    return { ok: false, message: micError(error) };
  }

  try {
    context = new AudioCtor();
    source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.25;
    source.connect(analyser);
    useFloat = typeof analyser.getFloatTimeDomainData === "function";
    data = useFloat ? new Float32Array(analyser.fftSize) : new Uint8Array(analyser.fftSize);
    if (context.state === "suspended") {
      await context.resume();
    }
  } catch (error) {
    release();
    return { ok: false, message: "The microphone could not start. Try again." };
  }

  active = true;
  state.monitoring = true;
  armed = false;
  cooldownUntil = performance.now() + 12000;
  lastCheck = 0;
  dispatchMonitor();
  dispatchLevel(0, 0, 0);
  frame = requestAnimationFrame(loop);
  return { ok: true };
}

export function stopMonitoring() {
  if (!active && !context) {
    return;
  }
  active = false;
  state.monitoring = false;
  release();
  dispatchLevel(0, 0, 0);
  dispatchMonitor();
}
