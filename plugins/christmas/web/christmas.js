import { calendarAt, createLocalStore } from './store.js';
import { createSnowScene } from './snow.js';
export { calendarAt, createLocalStore, createHttpStore } from './store.js';

const owners = new WeakMap();
let sequence = 0;
const element = value => typeof value === 'string' ? document.querySelector(value) : value;

function safeMedia(value, allowBlob = false) {
  const url = new URL(value, document.baseURI);
  if (!['http:', 'https:', ...(allowBlob ? ['blob:'] : [])].includes(url.protocol) || url.username || url.password) throw new TypeError('Use an HTTP(S) or local media URL without credentials.');
  return url.href;
}

/** Importing this module never activates a decoration. Explicitly enable it. */
export function mountChristmas(options = {}) {
  const target = element(options.target);
  if (!(target instanceof HTMLElement) || ['CANVAS', 'IMG'].includes(target.tagName)) throw new TypeError('Choose the scene container, rather than its image or canvas.');
  if (owners.has(target)) throw new Error('This scene already has a Christmas plugin. Reuse its controller.');
  const namespace = options.namespace || 'home-christmas';
  if (!/^[a-zA-Z0-9._:-]{1,80}$/.test(namespace)) throw new TypeError('Use a short, stable namespace.');
  const now = options.now || (() => new Date());
  calendarAt(now(), options.calendar);
  if (options.music) for (const key of ['src', 'source', 'license']) if (options.music[key]) safeMedia(options.music[key], key === 'src');
  const ownStore = !options.store;
  const store = options.store || createLocalStore({ namespace, calendar: options.calendar });
  if (typeof store.load !== 'function' || typeof store.saveWish !== 'function') throw new TypeError('The wish store must implement load() and saveWish().');
  let live = null, destroyed = false, generation = 0;
  const controller = {
    ready: Promise.resolve(null),
    async setEnabled(value) {
      if (destroyed) throw new Error('This Christmas controller has been destroyed.');
      if (!value) { generation++; live?.destroy(); live = null; return null; }
      if (live) return live.refresh();
      const current = ++generation;
      live = activate({ ...options, target, namespace, store, now }, () => generation === current && !destroyed);
      controller.ready = live.refresh();
      return controller.ready;
    },
    refresh: () => live ? live.refresh() : Promise.resolve(null),
    snapshot: () => live ? live.snapshot() : Promise.reject(new Error('请先开启圣诞布置。')),
    getState: () => live?.getState() || null,
    async destroy() {
      if (destroyed) return;
      await controller.setEnabled(false); destroyed = true; owners.delete(target);
      if (ownStore) await store.close?.();
    },
  };
  owners.set(target, controller);
  if (options.enabled === true) controller.ready = controller.setEnabled(true);
  return controller;
}

function activate(options, stillCurrent) {
  const { target, store, namespace, now } = options;
  const id = `hc-${++sequence}`;
  const abort = new AbortController(), signal = abort.signal;
  const wasHost = target.classList.contains('hc-host'), oldPosition = target.style.position, oldTheme = target.getAttribute('data-hc-theme');
  const hadClass = target.hasAttribute('class'), hadStyle = target.hasAttribute('style');
  if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
  target.classList.add('hc-host');
  const media = matchMedia('(prefers-reduced-motion: reduce)'), dark = matchMedia('(prefers-color-scheme: dark)');
  const theme = () => typeof options.theme === 'function' ? options.theme() : options.theme === 'light' || options.theme === 'dark'
    ? options.theme : document.body.dataset.interiorTime === 'night' || document.body.dataset.interiorTime === 'dusk' || dark.matches ? 'dark' : 'light';
  const owned = [], urls = new Set(), releaseTimers = new Set();
  function node(tag, name, parent) {
    const result = document.createElement(tag); result.className = name; result.dataset.hcOwned = 'true';
    if (parent) parent.append(result); owned.push(result); return result;
  }
  const ui = node('section', 'hc-ui'); ui.setAttribute('aria-label', '圣诞礼物与祝福');
  ui.hidden = true;
  (element(options.panelAfter) || target).after(ui);
  const tools = node('div', 'hc-tools', element(options.controls) || target);
  tools.hidden = true;
  const musicButton = node('button', 'hc-button hc-music', tools); musicButton.type = 'button';
  const captureButton = node('button', 'hc-button', tools); captureButton.type = 'button'; captureButton.textContent = '留影';
  captureButton.hidden = options.archive === false;
  const treeHit = node('button', 'hc-hit', target); treeHit.type = 'button'; treeHit.setAttribute('aria-label', '圣诞树，看看礼物和祝福');
  const readTag = node('button', 'hc-read-tag', target); readTag.type = 'button';
  treeHit.hidden = readTag.hidden = true;
  const hits = [0,1,2].map(slot => {
    const button = node('button', 'hc-hit', target); button.type = 'button';
    button.hidden = true;
    button.setAttribute('aria-label', `第${slot + 1}只圣诞礼物，挂一句祝福`); return button;
  });
  const panel = node('details', 'hc-panel', ui);
  panel.innerHTML = `<summary><span class="hc-heading">圣诞树下</span><span class="hc-peek"></span></summary>
    <p class="hc-caption"></p><form><label for="${id}-words">给礼物挂一句祝福</label>
    <textarea id="${id}-words" maxlength="320" rows="2" required></textarea>
    <label for="${id}-sender">署名（可以留空）</label><input id="${id}-sender" maxlength="40" autocomplete="nickname">
    <button class="hc-button" type="submit">挂在礼物上</button></form><ol class="hc-wishes"></ol>`;
  const status = node('p', 'hc-status', ui); status.setAttribute('role', 'status');
  const archiveLink = node('a', 'hc-archive', ui); archiveLink.hidden = true;
  const credit = node('details', 'hc-credits', ui);
  credit.innerHTML = '<summary>音乐来源</summary>';
  if (options.music?.src) {
    const words = document.createElement('p'); words.textContent = options.music.credit || '请按所选音乐的许可保留作者署名。';
    credit.append(words);
    for (const [label, value] of [['曲目来源', options.music.source], ['音乐许可', options.music.license]]) {
      if (!value) continue;
      const link = document.createElement('a'); link.href = safeMedia(value); link.textContent = label;
      link.target = '_blank'; link.rel = 'noopener noreferrer'; credit.append(link);
    }
  } else credit.hidden = musicButton.hidden = true;
  const card = node('dialog', 'hc-card', document.body);
  card.setAttribute('aria-labelledby', `${id}-title`);
  card.innerHTML = `<form method="dialog" class="hc-card-top"><button class="hc-button hc-close" autofocus>收好</button></form>
    <p class="hc-card-title" id="${id}-title"></p><p class="hc-card-words"></p><p class="hc-card-sender"></p>
    <nav aria-label="翻看祝福"><button type="button" class="hc-button hc-prev">上一张</button><span class="hc-page"></span>
    <button type="button" class="hc-button hc-next">下一张</button></nav><button type="button" class="hc-button hc-write">也挂一句祝福</button>`;
  const form = panel.querySelector('form'), input = panel.querySelector('textarea'), sender = panel.querySelector('input');
  const send = form.querySelector('button');
  let state = null, selected = '', viewing = null, submission = null, reading = [], page = 0;
  let packing = null, attemptedArchive = null, pictureUrl = null, readEpoch = 0;
  const audio = node('audio', 'hc-audio', ui); audio.preload = 'none'; audio.loop = true; audio.muted = true;
  audio.volume = Math.min(1, Math.max(0, options.music?.volume ?? .7));
  let wantsMusic = false, startingMusic = false, musicAttempt = 0, musicFailed = false;
  function renderMusic() {
    const on = wantsMusic && !audio.muted;
    musicButton.textContent = on ? '静音' : musicFailed ? '重试音乐' : '开启音乐';
    musicButton.setAttribute('aria-label', on ? '静音圣诞背景音乐' : '播放圣诞背景音乐');
    musicButton.setAttribute('aria-pressed', String(on));
  }
  function stopMusic() { musicAttempt++; wantsMusic = startingMusic = false; audio.muted = true; audio.pause(); renderMusic(); }
  musicButton.addEventListener('click', async () => {
    if (wantsMusic || startingMusic) { stopMusic(); return; }
    if (!state?.active || !options.music?.src || document.hidden) return;
    const attempt = ++musicAttempt; wantsMusic = startingMusic = true; musicFailed = false; audio.muted = false;
    if (!audio.getAttribute('src')) audio.src = safeMedia(options.music.src, true);
    renderMusic();
    try {
      await audio.play();
      if (attempt !== musicAttempt) { if (!wantsMusic) audio.pause(); return; }
      startingMusic = false;
      if (!stillCurrent() || document.hidden) stopMusic(); else renderMusic();
    } catch { if (attempt === musicAttempt) { stopMusic(); musicFailed = true; renderMusic(); } }
  }, { signal });
  audio.addEventListener('pause', () => { if (!startingMusic) { wantsMusic = false; audio.muted = true; renderMusic(); } }, { signal });
  card.addEventListener('close', () => { if (!card.open) tools.prepend(musicButton); }, { signal });

  function setThemes() { for (const item of [target, ui, card]) item.dataset.hcTheme = theme(); }
  function showComposer() {
    if (!state?.accepting) return;
    if (card.open) card.close(); panel.open = true;
    panel.scrollIntoView({ block: 'nearest', behavior: media.matches ? 'instant' : 'smooth' });
    input.focus({ preventScroll: true });
  }
  function renderCard() {
    const wish = reading[page]; if (!wish) return;
    const day = wish.gift.slice(0,10);
    card.querySelector('.hc-card-title').textContent = `${Number(day.slice(5,7))}月${Number(day.slice(8))}日 · 留给家里的祝福`;
    card.querySelector('.hc-card-words').textContent = wish.body;
    card.querySelector('.hc-card-sender').textContent = wish.sender || '家里的人';
    card.querySelector('.hc-page').textContent = `${page + 1} / ${reading.length}`;
    card.querySelector('.hc-prev').disabled = page === 0;
    card.querySelector('.hc-next').disabled = page === reading.length - 1;
    card.querySelector('.hc-write').hidden = !state.accepting;
  }
  function readCards(wishes) {
    if (!wishes.length) { showComposer(); return; }
    reading = [...wishes].reverse(); page = 0; renderCard();
    card.querySelector('.hc-card-top').prepend(musicButton);
    if (!card.open) card.showModal();
  }
  function giftFor(slot = 0) { return state?.gifts.find(gift => gift.day === state.today && gift.slot === slot) || state?.gifts.slice(-3)[slot]; }
  function openGift(slot = null) {
    selected = giftFor(slot ?? 0)?.id || ''; viewing = slot === null ? null : selected;
    const wishes = viewing ? state.wishes.filter(wish => wish.gift === viewing) : state.wishes;
    if (wishes.length) readCards(wishes); else showComposer();
  }
  treeHit.addEventListener('click', () => openGift(), { signal });
  readTag.addEventListener('click', () => readCards(state.wishes), { signal });
  hits.forEach((button, slot) => button.addEventListener('click', () => openGift(slot), { signal }));
  card.querySelector('.hc-prev').addEventListener('click', () => { if (page > 0) { page--; renderCard(); } }, { signal });
  card.querySelector('.hc-next').addEventListener('click', () => { if (page < reading.length - 1) { page++; renderCard(); } }, { signal });
  card.querySelector('.hc-write').addEventListener('click', () => { selected = giftFor()?.id || ''; viewing = null; showComposer(); }, { signal });
  function listWishes() {
    const list = panel.querySelector('ol'); list.replaceChildren();
    [...state.wishes].reverse().forEach(wish => {
      const row = document.createElement('li'), words = document.createElement('p'), by = document.createElement('small');
      words.textContent = wish.body; by.textContent = wish.sender || '家里的人'; row.append(words, by); list.append(row);
    });
    const count = state.wishes.length;
    panel.querySelector('.hc-heading').textContent = count ? `圣诞树下 · ${count} 张祝福` : '圣诞树下';
    panel.querySelector('.hc-peek').textContent = count ? `“${state.wishes.at(-1).body}”` : '';
    panel.querySelector('.hc-caption').textContent = store.scope === 'household' ? '全家的祝福留在这里。' : '祝福仅保存在当前设备的浏览器里。';
    readTag.textContent = `读祝福 · ${count}`; readTag.setAttribute('aria-label', `读祝福，共 ${count} 张`);
    readTag.hidden = !state.active || !count || options.wishes === false;
  }
  const scene = createSnowScene(target, {
    ...options, theme, reducedMotion: media.matches,
    onFrame(positions) {
      const box = positions.tree;
      Object.assign(treeHit.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` });
      Object.assign(readTag.style, { left: `${Math.max(4, positions.tag.left)}px`, bottom: `${positions.tag.bottom}px` });
      positions.gifts.forEach(item => Object.assign(hits[item.slot].style, { left: `${item.x - 22}px`, top: `${item.y - item.size - 8}px` }));
    },
  });
  function apply(next) {
    if (!stillCurrent()) return;
    if (!next || !Number.isInteger(next.year) || !Array.isArray(next.wishes) || !Array.isArray(next.gifts)
      || !next.wishes.every(wish => ['id', 'gift', 'body', 'sender'].every(key => typeof wish?.[key] === 'string'))
      || !next.gifts.every(gift => typeof gift?.id === 'string' && typeof gift.day === 'string' && Number.isInteger(gift.slot))) throw new Error('祝福服务返回的数据不完整。');
    if (next.archive && !(next.archive.blob instanceof Blob)) {
      const url = new URL(typeof next.archive === 'string' ? next.archive : next.archive.url, document.baseURI);
      if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol)) throw new Error('留影地址需要与家庭站点同源。');
    }
    state = next; setThemes(); scene.setState(state); listWishes();
    ui.hidden = !state.active && !state.archive;
    credit.hidden = !state.active || !options.music?.src;
    panel.hidden = !state.active || options.wishes === false;
    form.hidden = !state.accepting;
    treeHit.hidden = !state.active || options.tree === false || options.wishes === false;
    hits.forEach(button => { button.hidden = !state.active || options.gifts === false || options.wishes === false; });
    tools.hidden = !state.active;
    musicButton.hidden = !options.music?.src;
    if (!state.active) { stopMusic(); if (card.open) card.close(); }
    captureButton.disabled = !state.active;
    captureButton.textContent = state.packing ? '保存留影' : '留影';
    if (pictureUrl) { URL.revokeObjectURL(pictureUrl); urls.delete(pictureUrl); pictureUrl = null; }
    archiveLink.hidden = !state.archive;
    if (state.archive) {
      if (state.archive.blob instanceof Blob) { pictureUrl = URL.createObjectURL(state.archive.blob); urls.add(pictureUrl); archiveLink.href = pictureUrl; }
      else {
        const url = new URL(typeof state.archive === 'string' ? state.archive : state.archive.url, document.baseURI);
        if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol)) throw new Error('留影地址需要与家庭站点同源。');
        archiveLink.href = url.href;
      }
      archiveLink.download = `christmas-${state.year}.png`; archiveLink.textContent = `${state.year} 年的圣诞留影`;
    }
    if (state.packing && options.archive !== false && attemptedArchive !== state.year) {
      attemptedArchive = state.year;
      queueMicrotask(() => { if (stillCurrent()) completeArchive(); });
    }
  }
  async function refresh() {
    const request = ++readEpoch;
    try { const next = await store.load(now()); if (stillCurrent() && request === readEpoch) { apply(next); return state; } }
    catch (error) {
      if (!stillCurrent() || request !== readEpoch) return null;
      const fallback = state?.active ? { ...state, accepting: false } : { ...calendarAt(now(), options.calendar), accepting: false };
      apply(fallback); status.textContent = error.status === 401 ? '登录家庭站点后就可以挂祝福。' : '祝福暂时没接上，稍后再来看看。';
    }
    return state;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (!state?.accepting || send.disabled) return;
    const draft = { gift: selected || giftFor()?.id, body: input.value.trim(), sender: sender.value.trim() };
    if (!draft.body) return;
    if ([...draft.body].length > 160 || [...draft.sender].length > 20) { status.textContent = '祝福最多 160 字，署名最多 20 字。'; return; }
    if (!submission || JSON.stringify(submission.draft) !== JSON.stringify(draft)) submission = { id: crypto.randomUUID(), draft };
    const pending = submission; send.disabled = true; status.textContent = '正在系好小卡片。';
    try {
      const saved = await store.saveWish({ id: pending.id, ...draft }, now());
      if (!stillCurrent()) return;
      readEpoch++; apply(saved); const wish = state.wishes.find(item => item.id === pending.id);
      if (!wish) throw new Error('这次还没有收到保存确认，请再试一次。');
      input.value = ''; submission = null; status.textContent = '祝福已经挂在礼物上了。'; readCards([wish]);
    } catch (error) { if (stillCurrent()) status.textContent = error.message || '祝福没有保存成功，请再试一次。'; }
    finally { if (stillCurrent()) send.disabled = false; }
  }, { signal });

  async function snapshot() {
    if (!state?.active || !stillCurrent()) throw new Error('请先开启圣诞布置。');
    scene.settleGifts(); scene.pause(true);
    try {
      await document.fonts?.ready;
      const box = target.getBoundingClientRect(), scale = Math.min(2, 1440 / Math.max(1, box.width));
      const canvas = document.createElement('canvas'); canvas.width = Math.round(box.width * scale); canvas.height = Math.round((box.height + 180) * scale);
      const brush = canvas.getContext('2d'); brush.scale(scale, scale); brush.imageSmoothingEnabled = false;
      brush.fillStyle = theme() === 'dark' ? '#30271f' : '#f1e7d5'; brush.fillRect(0, 0, box.width, box.height + 180);
      brush.save(); brush.beginPath(); brush.rect(0,0,box.width,box.height); brush.clip();
      if (options.captureBackground) {
        const image = await options.captureBackground({ target, state });
        brush.drawImage(image, 0, 0, box.width, box.height);
      }
      const images = [...target.querySelectorAll('img,canvas')].filter(item => !options.captureBackground || item.dataset.hcOwned);
      const layer = item => {
        let value = 0;
        for (let cursor = item; cursor && cursor !== target; cursor = cursor.parentElement) value += Number.parseInt(getComputedStyle(cursor).zIndex, 10) || 0;
        return value;
      };
      images.sort((a,b) => layer(a) - layer(b));
      for (const image of images) {
        const style = getComputedStyle(image), bounds = image.getBoundingClientRect();
        if (style.display === 'none' || style.visibility === 'hidden' || !bounds.width || !bounds.height) continue;
        if (image instanceof HTMLImageElement) await image.decode();
        brush.filter = style.filter; brush.globalAlpha = Number(style.opacity);
        brush.drawImage(image, bounds.left - box.left, bounds.top - box.top, bounds.width, bounds.height);
      }
      brush.restore(); brush.filter = 'none'; brush.globalAlpha = 1;
      brush.fillStyle = theme() === 'dark' ? '#ead5b6' : '#463526'; brush.font = '20px system-ui';
      brush.fillText(`${state.year} · ${options.title || '我们的圣诞节'}`, 18, box.height + 32);
      brush.font = '16px system-ui';
      let y = box.height + 62;
      for (const wish of state.wishes.slice(-3)) {
        let line = '';
        for (const character of [...wish.body].slice(0,90)) {
          if (brush.measureText(line + character).width > box.width - 36) { brush.fillText(line, 18, y); line = ''; y += 23; }
          if (y > box.height + 158) break;
          line += character;
        }
        if (y <= box.height + 158) brush.fillText(`${line}  ${wish.sender || '家里的人'}`, 18, y);
        y += 28;
      }
      return await new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('留影暂时没能保存。')), 'image/png'));
    } finally { if (stillCurrent()) scene.pause(false); }
  }
  async function completeArchive() {
    if (packing || !state?.packing || !stillCurrent()) return packing;
    if (!store.archive) { status.textContent = '留影尚未保存，圣诞布置先留在这里。'; return null; }
    packing = (async () => {
      try {
        const year = state.year, picture = await snapshot();
        if (!stillCurrent()) return;
        const confirmed = await store.archive(year, picture, { title: options.title || '我们的圣诞节', wishes: state.wishes }, now());
        if (!stillCurrent()) return;
        if (!confirmed.archive) throw new Error('留影尚未收到保存确认。');
        readEpoch++; apply(confirmed); status.textContent = '今年的雪与祝福已经收好了。';
      } catch { if (stillCurrent()) status.textContent = '留影尚未保存，圣诞布置先留在这里。可以点「保存留影」重试。'; }
      finally { packing = null; }
    })();
    return packing;
  }
  captureButton.addEventListener('click', async () => {
    if (state?.packing) { await completeArchive(); return; }
    captureButton.disabled = true;
    try {
      const blob = await snapshot(); if (!stillCurrent()) return;
      const url = URL.createObjectURL(blob); urls.add(url);
      const link = document.createElement('a'); link.href = url; link.download = `christmas-${state.year}.png`; link.click();
      const timer = setTimeout(() => { URL.revokeObjectURL(url); urls.delete(url); releaseTimers.delete(timer); }, 30000); releaseTimers.add(timer);
    } catch { if (stillCurrent()) status.textContent = '留影暂时没能保存，布置会继续留着。'; }
    finally { if (stillCurrent()) captureButton.disabled = false; }
  }, { signal });
  const observer = new IntersectionObserver(entries => scene.setVisible(entries[0].isIntersecting)); observer.observe(target);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { scene.save(); stopMusic(); scene.pause(true); }
    else { scene.pause(false); refresh(); }
  }, { signal });
  window.addEventListener('pagehide', () => { stopMusic(); scene.save(); scene.pause(true); }, { signal });
  window.addEventListener('pageshow', () => { if (stillCurrent()) { scene.pause(false); refresh(); } }, { signal });
  media.addEventListener('change', () => scene.setReducedMotion(media.matches), { signal });
  dark.addEventListener('change', () => { setThemes(); scene.resize(); }, { signal });
  const timer = setInterval(() => { if (!document.hidden) refresh(); }, 60000);
  renderMusic();
  return {
    refresh, snapshot,
    getState: () => state,
    destroy() {
      stopMusic(); abort.abort(); clearInterval(timer); observer.disconnect(); scene.destroy();
      if (card.open) card.close(); audio.removeAttribute('src'); audio.load();
      releaseTimers.forEach(clearTimeout); urls.forEach(url => URL.revokeObjectURL(url));
      owned.forEach(item => item.remove());
      if (!wasHost) target.classList.remove('hc-host');
      if (oldTheme === null) delete target.dataset.hcTheme; else target.setAttribute('data-hc-theme', oldTheme);
      if (target.style.position === 'relative' && oldPosition !== 'relative') target.style.position = oldPosition;
      if (!hadClass && !target.className) target.removeAttribute('class');
      if (!hadStyle && !target.getAttribute('style')) target.removeAttribute('style');
    },
  };
}
