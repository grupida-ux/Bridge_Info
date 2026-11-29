// Warnausgabe: Sprache, Ton, Vibration
let audioCtx = null;
let idleTimer = null;

/*
 * Wichtig fürs Auto: Ein dauerhaft laufender AudioContext hält auf dem iPhone
 * die Audioausgabe offen. Über Bluetooth/CarPlay ist das als leises Rauschen
 * hörbar und unterbricht immer wieder die Musik einer anderen App. Deshalb
 * läuft der AudioContext nur, solange ein Signalton spielt, und wird danach
 * sofort angehalten.
 *
 * Zusätzlich (Safari 17+): Audio-Sitzung als "ambient" anmelden, d. h. mit
 * anderer Wiedergabe mischen statt sie zu unterbrechen; für den Signalton
 * kurz "transient" (Musik wird nur leiser gestellt, wie bei Navi-Ansagen).
 */
function setSessionType(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* nicht unterstützt */ }
}

function suspendSoon(ms) {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!audioCtx || audioCtx.state !== 'running') { setSessionType('ambient'); return; }
    audioCtx.suspend().catch(() => {}).finally(() => setSessionType('ambient'));
  }, ms);
}

/**
 * Muss aus einer Nutzeraktion heraus aufgerufen werden (Autoplay-Regeln).
 * withTone=false: Signalton ist ausgeschaltet – dann gar keinen AudioContext anlegen.
 */
export function unlockAudio(withTone = true) {
  setSessionType('ambient');
  if (withTone) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      // kurz starten (gibt den Ton für später frei), dann gleich wieder anhalten
      audioCtx.resume().catch(() => {}).finally(() => suspendSoon(300));
    } catch { /* kein Audio verfügbar */ }
  }
  try {
    // iOS: Sprachausgabe einmal mit leerem Text "freischalten"
    if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  } catch { /* ignorieren */ }
}

export async function beep(urgent = false) {
  if (!audioCtx) return;
  clearTimeout(idleTimer);
  setSessionType('transient');
  try { await audioCtx.resume(); } catch { /* ignorieren */ }
  const tones = urgent ? [880, 660, 880, 660] : [740, 990];
  let t = audioCtx.currentTime + 0.02;
  for (const f of tones) {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + 0.2);
    t += 0.22;
  }
  // nach dem letzten Ton wieder anhalten
  suspendSoon(tones.length * 220 + 400);
}

let germanVoice = null;
function pickVoice() {
  const voices = speechSynthesis.getVoices();
  germanVoice = voices.find((v) => v.lang?.toLowerCase().startsWith('de')) || null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

export function speak(text) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'de-DE';
  if (germanVoice) u.voice = germanVoice;
  u.rate = 1.05;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

export function vibrate(urgent = false) {
  try { navigator.vibrate?.(urgent ? [300, 120, 300, 120, 300] : [200, 100, 200]); } catch { /* ignorieren */ }
}
