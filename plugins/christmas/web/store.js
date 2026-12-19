/* Optional Christmas season. Code: MIT; no household data is shipped. */
export const DEFAULT_CALENDAR = Object.freeze({ timeZone: 'Asia/Shanghai', start: '12-01', end: '01-06' });

export function calendarAt(now = new Date(), input = {}) {
  const config = { ...DEFAULT_CALENDAR, ...input };
  for (const key of ['start', 'end']) {
    if (!/^\d{2}-\d{2}$/.test(config[key])) throw new TypeError('Season dates use MM-DD.');
    const date = new Date(`2001-${config[key]}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(5, 10) !== config[key]) throw new TypeError('Invalid season date.');
  }
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: config.timeZone }).format(now);
  const md = today.slice(5), crossYear = config.start > config.end;
  const year = Number(today.slice(0, 4)) - Number(md < config.start);
  const first = `${year}-${config.start}`, last = `${year + Number(crossYear)}-${config.end}`;
  const active = crossYear ? md >= config.start || md <= config.end : md >= config.start && md <= config.end;
  const count = Math.max(0, Math.floor((Date.parse(`${today < last ? today : last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86400000) + 1);
  if (count > 366) throw new TypeError('A season cannot exceed a year.');
  const gifts = Array.from({ length: count }, (_, day) => {
    const label = new Date(Date.parse(`${first}T00:00:00Z`) + day * 86400000).toISOString().slice(0, 10);
    return [0, 1, 2].map(slot => ({ id: `${label}-${slot}`, day: label, slot }));
  }).flat();
  return { year, today, first, last, active, accepting: active, packing: false, gifts, wishes: [], archive: null };
}

export function validateWish(value, state) {
  if (!state.accepting) throw new Error('今年的祝福已经收好了。');
  if (!value || typeof value !== 'object' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value.id || '')) throw new Error('请重新打开卡片再试。');
  if (!state.gifts.some(gift => gift.id === value.gift)) throw new Error('这只礼物还没有落下来。');
  if (typeof value.body !== 'string' || typeof value.sender !== 'string') throw new Error('请写一张祝福卡片。');
  const body = value.body.trim(), sender = value.sender.trim();
  if (!body || [...body].length > 160 || [...sender].length > 20) throw new Error('祝福最多 160 字，署名最多 20 字。');
  return { id: value.id, gift: value.gift, sender, body };
}

function safeNamespace(value) {
  if (!/^[a-zA-Z0-9._:-]{1,80}$/.test(value)) throw new TypeError('Use a short, stable storage namespace.');
  return value;
}

export function createLocalStore({ namespace = 'home-christmas', calendar = {} } = {}) {
  safeNamespace(namespace);
  let connection;
  function open() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) { reject(new Error('当前浏览器不能保存祝福。')); return; }
      const request = indexedDB.open('home-christmas-v1', 1);
      request.onupgradeneeded = () => {
        for (const name of ['seasons', 'archives']) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('祝福存储暂时无法打开。'));
      request.onblocked = () => reject(new Error('请关闭另一个旧版页面后再试。'));
    });
    return connection;
  }
  async function change(year, write, action) {
    const db = await open(), key = `${namespace}/${year}`;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['seasons', 'archives'], write ? 'readwrite' : 'readonly');
      const seasons = tx.objectStore('seasons'), archives = tx.objectStore('archives');
      let output, failure;
      const record = seasons.get(key);
      record.onsuccess = () => {
        const picture = archives.get(key);
        picture.onsuccess = () => {
          try {
            const value = record.result || { wishes: [], opened: false };
            output = action(value, picture.result || null, blob => archives.put(blob, key));
            if (write) seasons.put(value, key);
          } catch (error) { failure = error; tx.abort(); }
        };
      };
      tx.oncomplete = () => resolve(output);
      tx.onerror = tx.onabort = () => reject(failure || new Error('这次没有保存成功，请稍后再试。'));
    });
  }
  function stateFor(date, record, picture) {
    const state = calendarAt(date, calendar);
    const packing = !state.active && state.today > state.last && record.opened && !picture;
    return { ...state, active: state.active || packing, packing, wishes: record.wishes,
      archive: picture ? { year: state.year, blob: picture.blob, metadata: picture.metadata } : null };
  }
  return {
    scope: 'device',
    async load(date = new Date()) {
      const current = calendarAt(date, calendar);
      return change(current.year, current.active, (record, picture) => {
        if (current.active) record.opened = true;
        return stateFor(date, record, picture);
      });
    },
    async saveWish(value, date = new Date()) {
      const current = calendarAt(date, calendar), wish = validateWish(value, current);
      return change(current.year, true, (record, picture) => {
        const old = record.wishes.find(item => item.id === wish.id);
        if (old && ['body', 'sender', 'gift'].some(key => old[key] !== wish[key])) throw new Error('这张卡片已经保存过了。');
        if (!old) record.wishes.push({ ...wish, created: date.toISOString() });
        record.opened = true;
        return stateFor(date, record, picture);
      });
    },
    async archive(year, blob, metadata, date = new Date()) {
      const current = calendarAt(date, calendar);
      if (current.active || current.year !== year || current.today <= current.last) throw new Error('圣诞季结束后才会收好留影。');
      if (!(blob instanceof Blob) || blob.type !== 'image/png' || blob.size < 100) throw new Error('留影没有生成有效图片。');
      return change(year, true, (record, picture, put) => {
        if (!record.opened) throw new Error('这一季还没有打开过。');
        const saved = picture || { blob, metadata: { ...metadata, wishes: record.wishes }, saved: date.toISOString() };
        if (!picture) put(saved);
        return stateFor(date, record, saved);
      });
    },
    async close() { if (connection) { try { (await connection).close(); } catch {} connection = null; } },
  };
}

export function createHttpStore({ url, fetch: fetcher = globalThis.fetch } = {}) {
  if (!url) throw new TypeError('Provide your own authenticated Christmas API URL.');
  const base = new URL(url, globalThis.location?.href);
  if (!['http:', 'https:'].includes(base.protocol) || base.origin !== globalThis.location?.origin || base.search || base.hash || base.username || base.password) throw new TypeError('Shared wishes require a plain same-origin API URL.');
  const endpoint = base.href.replace(/\/$/, '');
  async function request(path, init = {}) {
    const response = await fetcher(endpoint + path, { credentials: 'same-origin', cache: 'no-store', ...init });
    let data;
    try { data = await response.json(); } catch { throw new Error('祝福服务暂时没有返回有效数据。'); }
    if (!response.ok) { const error = new Error(data.error || '祝福没有保存成功。'); error.status = response.status; throw error; }
    return data;
  }
  return {
    scope: 'household',
    load: () => request(''),
    saveWish: value => request('/wishes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Home-Christmas': '1' }, body: JSON.stringify(value) }),
    archive: (year, blob) => request(`/archive/${year}`, { method: 'POST', headers: { 'Content-Type': 'image/png', 'X-Home-Christmas': '1' }, body: blob }),
  };
}
