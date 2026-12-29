export const THEME_KEY = "cedicheck_theme";

// Runs in <head> before the first paint, so a saved light mode never flashes dark.
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="auto")document.documentElement.dataset.theme=t}catch(e){}`;
