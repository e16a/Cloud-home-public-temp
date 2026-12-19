/** Geometry adapter for the public repository's existing scene-v7 illustration.
 * It reads the current crop and never includes or changes the original artwork.
 */
export function yetiVillageV7(target) {
  if (!(target instanceof HTMLElement)) throw new TypeError('Provide the existing village hero element.');
  return {
    target, panelAfter: target, layers: { ground: 1, foreground: 3 },
    treePosition: { x: .16, foot: .97, height: .32, width: .3 },
    theme: () => ['night', 'dusk'].includes(document.body.dataset.interiorTime) ? 'dark' : 'light',
    layout({ host, width, height }) {
      const art = host.querySelector('.village-illustration');
      if (!art || !art.naturalWidth) return { surfaces: [], occluders: [] };
      const box = host.getBoundingClientRect(), image = art.getBoundingClientRect(), scale = image.width / 2172;
      const points = values => values.map(([x,y]) => [(image.left-box.left+x*scale)/width,(image.top-box.top+y*scale)/height]);
      const rectangle = (x,y,w,h) => { const [[left,top],[right,bottom]] = points([[x,y],[x+w,y+h]]); return {x:left,y:top,width:right-left,height:bottom-top}; };
      return {
        horizon: points([[0,500]])[0][1],
        groundRows: [570,637,710].map(y => points([[0,y]])[0][1]),
        surfaces: [
          {id:'villa-front',points:points([[1348,378],[1441,298],[1510,373]]),depth:.026},
          {id:'villa-back',points:points([[1441,298],[1491,312],[1556,313],[1556.1,288],[1577,288],[1577.1,313],[1595,313],[1645,369]]),depth:.025},
          {id:'environment-tree',points:points([[1187,420],[1204,390],[1233,356],[1260,342],[1285,342],[1307,357],[1328,389],[1342,421]]),depth:.018},
          {id:'pond-tree',points:points([[1718,450],[1742,403],[1775,365],[1810,347],[1834,355],[1855,385],[1874,415],[1880,457]]),depth:.018},
          {id:'small-roof',points:points([[1945,486],[1991,450],[2024,455],[2113,485]]),depth:.02},
        ],
        occluders:[rectangle(1180,330,164,230),rectangle(1344,280,364,280),
          rectangle(1710,335,174,225),rectangle(1945,427,168,121),rectangle(1600,560,550,150)],
      };
    },
  };
}
