// A shared link can override the reader's preference for this visit.
// Only the language button writes a new preference.
export function initialLanguage() {
  const requested = new URL(location.href).searchParams.get("lang");
  if (requested === "en" || requested === "zh") return requested;
  try {
    for (const key of ["bunla.language", "bandroom.language"]) {
      const saved = localStorage.getItem(key);
      if (saved === "en" || saved === "zh") return saved;
    }
  } catch { /* The room also works with storage disabled. */ }
  return /^zh(?:-|$)/i.test(navigator.language) ? "zh" : "en";
}

export function setLanguage(lang) {
  try { localStorage.setItem("bunla.language", lang); } catch { /* optional */ }
  const url = new URL(location.href);
  url.searchParams.set("lang", lang);
  history.replaceState(null, "", url);
}

// One octave, rendered in Bunla Studio. Each MP3 contains 13 notes two seconds apart.
export const notes = ["C4","C♯4","D4","D♯4","E4","F4","F♯4","G4","G♯4","A4","A♯4","B4","C5"];
export const syllables = ["Do","Do♯","Re","Re♯","Mi","Fa","Fa♯","Sol","Sol♯","La","La♯","Si","Do"];
export const firstBar = [0, 4, null, 7];

const sprites = new Map();
async function fetchSprite(context, tone) {
  const response = await fetch(new URL("./audio/" + tone + ".mp3", import.meta.url));
  if (!response.ok) throw new Error("Unavailable instrument");
  return context.decodeAudioData(await response.arrayBuffer());
}

export function getSprite(context, tone) {
  if (!sprites.has(tone)) {
    const audio = fetchSprite(context, tone).catch(error => {
      sprites.delete(tone);
      throw error;
    });
    sprites.set(tone, audio);
  }
  return sprites.get(tone);
}
