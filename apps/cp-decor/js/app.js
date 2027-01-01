// Decor — web port of the Mac video-styling app. Boot: studio model, UI, restore the last project.
import { Studio } from './studio.js';
import { startUI } from './ui.js';
import { ensureLibrary } from './media.js';
import { LIBRARY } from './model.js';

const st = new Studio();
const ui = startUI(st);

(async () => {
  let restored = false;
  try { restored = await st.restore(); } catch (e) { console.error(e); }
  if (/[?&]demo/.test(location.search) && !st.project.clips.length) await st.openDemo();
  // warm the built-in music in the background so "Use" is instant
  setTimeout(async () => { for (const t of LIBRARY) { try { await ensureLibrary(t.id); } catch (e) {} } }, restored ? 2500 : 1200);
})();
