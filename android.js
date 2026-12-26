'use strict';
// Android only: the Back button and gesture, the Install card, and the starter exercises button.
// Loads last. It uses Athena's own actions to move around, so nothing here changes how data is saved.
const Android = (() => {
  // ---------- Back ----------
  // Android's Back would close the app from any screen. So each screen you go into adds one history entry, and Back takes
  // one off and does what that screen's own Back button does. From the Workouts tab there's nothing left, so it closes the app.
  const BACK = { exinfo:'pageback', sessionview:'pageback', session:'back', edit:'back', planedit:'planback', addexsess:'backsession', libraryedit:'libraryback', picktemplate:'backedit', editsess:'canceleditsess' };
  const foodRoot = f => !f.from && !f.host && (f.t === 'today' || f.t === 'foods');

  // How many Backs it takes to reach the Workouts tab
  function depth(v) {
    switch (v.t) {
      case 'workouts': return 0;
      case 'exinfo': case 'sessionview': return 1 + depth(v.back || { t:'workouts' });
      case 'addexsess': case 'picktemplate': case 'editsess': return 2;
      case 'libraryedit': return 1 + depth({ t:v.returnTo || 'library' });
      case 'food': return food() ? foodDepth(food().view) : 1;
      default: return 1;
    }
  }
  function foodDepth(f) { return f.from ? 1 + foodDepth(f.from) : f.host ? 1 + depth(f.host) : foodRoot(f) ? 1 : 2; }

  const sheets = () => document.querySelectorAll('.scrim');
  let at = history.state?.athena || 0, moving = 0;

  // Matches the number of history entries to the screen that's showing
  function sync() {
    if (moving) return;
    const want = depth(view) + sheets().length;
    while (at < want) history.pushState({ athena:++at }, '');
    if (at > want) {
      history.go(want - at); at = want;
      moving = setTimeout(() => { moving = 0; sync(); }, 700);  // in case the browser never answers
    }
  }

  function goBack() {
    const open = sheets();
    if (open.length) return open[open.length - 1].click();  // same as tapping outside it, which cancels
    if (view.t === 'food' && food()) return foodRoot(food().view) ? act('go', { go:'workouts' }) : food().tap('back', {});
    // A swipe is easy to do by accident, so check before dropping edits to a past workout
    if (view.t === 'editsess' && db.editingSession) {
      const was = db.sessions.find(s => s.id === db.editingSession.id);
      if (JSON.stringify(was) !== JSON.stringify(db.editingSession)) return ask('Leave without saving your changes to this workout?', () => act('canceleditsess', {}), 'Leave');
    }
    act(BACK[view.t] || 'go', { go:'workouts' });
  }

  addEventListener('popstate', () => {
    const now = history.state?.athena || 0;
    if (moving) { clearTimeout(moving); moving = 0; at = now; return sync(); }
    const steps = at - now; at = now;
    for (let i = 0; i < steps; i++) goBack();
    sync();
  });
  history.scrollRestoration = 'manual';  // Athena remembers scroll positions itself

  // Every screen change replaces what's in #app, and every sheet is added to the body
  const watch = new MutationObserver(sync);
  watch.observe(document.querySelector('#app'), { childList:true });
  watch.observe(document.body, { childList:true });

  // ---------- Install and first run ----------
  const installed = () => matchMedia('(display-mode: standalone)').matches;
  let offer = null, justInstalled = false;
  const refresh = () => { if (view.t === 'workouts' && !document.activeElement?.matches('input, textarea, select')) render(); };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; refresh(); });
  addEventListener('appinstalled', () => { offer = null; justInstalled = true; refresh(); });

  function installCard() {
    if (installed() || !(offer || justInstalled || /Android/i.test(navigator.userAgent))) return '';
    if (justInstalled) return '<div class="card"><h2>Athena is installed</h2><p class="mute">Close this page and open Athena from your home screen or app list.</p></div>';
    const how = /SamsungBrowser/i.test(navigator.userAgent)
      ? 'Open this page in Chrome to install it. Anything you log here in Samsung Internet won\'t show up in the installed app.'
      : offer ? 'Puts Athena on your phone like any other app, and it works with no signal.' : 'Tap the ⋮ menu at the top of Chrome, then Add to Home screen, then Install.';
    return `<div class="card active-banner"><h2>Install Athena</h2><p class="mute">${how}</p>${offer ? '<div class="inline-actions"><button class="btn sm" data-an="install">Install</button></div>' : ''}</div>`;
  }
  const starterCard = () => db.exercises.length ? '' : '<div class="card"><h2>Start with the exercise list</h2><p class="mute">Adds 106 common exercises to your library. Skip this if you have a backup file. Import that in Settings instead.</p><div class="inline-actions"><button class="btn sm" data-an="starter">Add exercises</button></div></div>';

  async function addStarter() {
    try {
      const r = await fetch('./builtin-exercises.json'); if (!r.ok) throw new Error('HTTP ' + r.status);
      const list = normalize(await r.json()).exercises;
      if (db.exercises.length) return;  // never touches a library that already has something in it
      db.exercises = list; save(); render(); toast(`Added ${list.length} exercises`);
    } catch (e) { console.error(e); toast('The exercise list didn\'t load. Connect to the internet and try again.'); }
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-an]'); if (!b) return;
    if (b.dataset.an === 'starter') return addStarter();
    if (b.dataset.an === 'install' && offer) { const o = offer; offer = null; await o.prompt(); await o.userChoice; refresh(); }
  });

  setTimeout(() => { refresh(); sync(); });
  return { card:() => installCard() + starterCard(), depth:() => depth(view) + sheets().length };
})();
