// Warnausgabe: Sprache, Ton, Vibration
/*
 * Signalton ohne Web Audio:
 * Ein AudioContext hält – auch angehalten – in vielen Browsern (vor allem auf
 * dem iPhone) die Audioausgabe offen. Das ist als leises Rauschen hörbar und
 * stört Musik anderer Apps (über Bluetooth/CarPlay). Deshalb wird der Ton als
 * kurze, im Speicher erzeugte WAV-Datei über ein normales <audio>-Element
 * abgespielt; danach gibt der Browser die Ausgabe von selbst wieder frei.
 */
const players = {};      // 'normal' | 'urgent' -> HTMLAudioElement
let unlocked = false;

function setSessionType(type) {
  // Safari 17+: mit Musik mischen statt sie zu unterbrechen
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* nicht unterstützt */ }
}

/** Tonfolge als WAV (16 Bit, mono) erzeugen */
function makeWav(freqs, toneSec = 0.18, gapSec = 0.04, rate = 22050) {
  const toneN = Math.round(toneSec * rate), gapN = Math.round(gapSec * rate);
  const n = freqs.length * (toneN + gapN);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  let o = 44;
  for (const f of freqs) {
    for (let i = 0; i < toneN; i++) {
      // weiche Hüllkurve gegen Knacken
      const env = Math.min(1, i / (0.02 * rate), (toneN - i) / (0.06 * rate));
      v.setInt16(o, Math.round(Math.sin((2 * Math.PI * f * i) / rate) * env * 0.35 * 32767), true);
      o += 2;
    }
    for (let i = 0; i < gapN; i++) { v.setInt16(o, 0, true); o += 2; }
  }
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

function player(kind) {
  if (!players[kind]) {
    const a = new Audio(makeWav(kind === 'urgent' ? [880, 660, 880, 660] : [740, 990]));
    a.preload = 'auto';
    players[kind] = a;
  }
  return players[kind];
}

/**
 * Muss aus einer Nutzeraktion heraus aufgerufen werden (Autoplay-Regeln):
 * spielt die Töne einmal stumm an, damit sie später ohne Tippen abspielbar sind.
 * withTone=false: Signalton ist ausgeschaltet – dann nichts vorbereiten.
 */
export function unlockAudio(withTone = true) {
  setSessionType('ambient');
  if (withTone && !unlocked) {
    for (const kind of ['normal', 'urgent']) {
      try {
        const a = player(kind);
        a.muted = true;
        const done = () => { a.pause(); a.currentTime = 0; a.muted = false; };
        const pr = a.play();
        if (pr) pr.then(done, done); else done();
      } catch { /* kein Audio verfügbar */ }
    }
    unlocked = true;
  }
  try {
    // iOS: Sprachausgabe einmal mit leerem Text "freischalten"
    if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  } catch { /* ignorieren */ }
}

export function beep(urgent = false) {
  if (!unlocked) return;
  try {
    const a = player(urgent ? 'urgent' : 'normal');
    a.muted = false;
    a.currentTime = 0;
    a.play().catch(() => {});
  } catch { /* ignorieren */ }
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
