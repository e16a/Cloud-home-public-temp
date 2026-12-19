// Keep beside the web/ directory, edit locally, then load with type="module".
import { mountChristmas } from './web/christmas.js';
import { yetiVillageV7 } from './web/yeti-v7.js';

const target = document.querySelector('.pixel-hero');
export const christmas = mountChristmas({
  ...yetiVillageV7(target),
  enabled: false, // Opt in deliberately. Loading this example does not enable it.
  namespace: 'family-home-christmas',
  calendar: { timeZone: 'Asia/Shanghai', start: '12-01', end: '01-06' },
  snow: true, tree: true, gifts: true, wishes: true, archive: true,
  music: null, // See MUSIC.md to use an authorized, local instrumental recording.
});
