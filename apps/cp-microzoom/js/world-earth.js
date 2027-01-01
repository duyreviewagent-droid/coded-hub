'use strict';
// EARTH: the planet → the Great Plains → a county → a small city → a park → a picnic → a person → a hand.

// coarse coastlines [lon, lat]
const LAND = [
  // North America
  [[-168,66],[-162,70],[-156,71.3],[-141,69.6],[-128,70],[-115,68.5],[-95,69],[-85,70],[-80,66],[-88,64],[-94,60],[-93,57],[-85,55],[-80,52],[-79,55],[-77,60],[-72,62],[-65,60],[-61,56],[-56,52],[-60,47],[-66,45],[-70,43],[-70.5,41.5],[-74,40.5],[-76,38],[-75.5,35.5],[-78,33.8],[-81,31.5],[-80.2,27],[-80.4,25.2],[-82,26.5],[-82.8,28.5],[-84,30],[-89,30.2],[-94,29.5],[-97.3,27.6],[-97.5,24],[-97.5,21.5],[-95,18.7],[-91,18.6],[-90.5,21],[-87,21.5],[-87.6,17],[-88.3,15.7],[-84,15.8],[-83.3,11.5],[-81.5,9],[-79.5,9.5],[-77.5,8],[-79,7.3],[-80.5,7.5],[-82,8.2],[-85.7,10],[-86,12],[-88,13.5],[-91.5,14],[-94.5,16],[-96.5,15.7],[-100,17],[-105.5,20],[-105.6,23],[-109.5,26.5],[-112.5,29.5],[-114.7,31.6],[-114,30],[-112,26.8],[-110,23],[-109.5,23.2],[-112,25],[-115.5,29.6],[-117.2,32.6],[-120.5,34.5],[-122.5,37.5],[-124.2,40.5],[-124,46],[-124.7,48.4],[-127,50.5],[-130.5,54.5],[-135,58],[-140,59.8],[-146,60.8],[-152,59],[-157,57],[-162,55],[-158,58.5],[-162,60],[-165,62.5],[-166,64.5]],
  [[-73,78],[-65,81],[-50,82.5],[-30,83.5],[-20,82],[-18,77],[-20,72],[-22,70],[-32,68],[-40,65],[-43,60],[-48,61],[-52,64.5],[-54,67],[-56,72],[-62,76]],
  [[-78,73.5],[-68,70.5],[-62,66.5],[-65,63],[-73,64],[-79,68],[-89,71]],
  [[-118,73],[-102,73],[-101,69],[-115,68.5],[-118,71]],
  [[-90,76.5],[-75,78],[-62,82],[-80,83],[-95,81]],
  [[-85,21.8],[-81,23.1],[-77,22],[-74.2,20.2],[-77.5,19.8],[-80.5,21.7]],
  [[-74.5,18.4],[-72.5,19.9],[-68.4,18.6],[-71,17.7]],
  // South America
  [[-80,9],[-77,8.5],[-75.5,11],[-71.5,12.4],[-68,10.6],[-62,10.7],[-60,8.5],[-57,6],[-52,4.8],[-50,1.8],[-48.5,-1],[-44,-2.5],[-38.5,-3.7],[-35,-5.5],[-35,-9],[-38.5,-13],[-39,-17.5],[-40.5,-22],[-44,-23],[-48.5,-26],[-48.7,-28.5],[-52,-32],[-54,-34.8],[-58,-34.5],[-57,-38],[-62,-39],[-65,-41],[-64,-42.5],[-65.5,-45],[-67.5,-46.5],[-66,-48],[-69,-51],[-68.5,-52.5],[-70.5,-54],[-74.5,-52],[-75.5,-48],[-74,-44],[-73.5,-38],[-71.5,-30],[-70.3,-18.5],[-75.5,-15],[-77,-12],[-79.8,-7],[-81.2,-5.5],[-80,-2],[-80.3,0.5],[-78.5,2.5],[-77.5,4],[-77.3,7],[-78.5,8.5]],
  // Africa
  [[-17,21],[-13,27.5],[-9.5,31.5],[-6,35.8],[-2,35],[3,36.8],[10,37.3],[11,35],[10.3,33.5],[15,32.3],[20,31],[20,32.5],[25,31.8],[32,31.3],[34.2,31.2],[32.5,29.9],[35,26],[37.3,21],[38.5,18],[41,15],[43.3,12.5],[45,10.6],[51.2,11.8],[51,10.4],[48,4],[42,-1],[40,-3],[39.3,-6],[40.5,-10.5],[40.5,-15],[35,-20],[35.5,-24],[32.9,-26],[32.5,-29],[30,-31.5],[27.5,-33.5],[22,-34.2],[18.5,-34.2],[18,-31.5],[15,-27],[14.5,-22.5],[11.8,-17],[13.5,-12],[13,-9],[12.2,-6],[9.5,-2],[9.3,3.5],[6,4.3],[1,6],[-3,5],[-7.5,4.4],[-11.5,6.8],[-13.5,9.5],[-16.5,12.5],[-17.5,14.7],[-16.2,19]],
  [[44,-25],[47.1,-25],[50.3,-15.5],[49.3,-12],[44.2,-16.5]],
  // Eurasia
  [[-9.3,43],[-8.9,38.7],[-9,37],[-6,36.2],[-2,36.7],[0,38.5],[3,42],[3.2,43.2],[6,43],[9,44.3],[12.3,44.3],[13.5,45.6],[12.5,44],[16,41.5],[18.5,40.2],[16.5,39],[15.7,38],[16.6,38.3],[17,39.3],[18.5,40.5],[19.5,41.8],[19.3,42.5],[22,40],[24,38],[23,36.6],[26,40.5],[29,41],[26.5,39],[27.5,37],[30.5,36.3],[36,36.6],[35.8,35],[35,33],[34.3,31.3],[32.5,29.9],[34.6,28.1],[37,25],[39,21.5],[42.5,16],[43.3,13],[45,12.8],[52,15.5],[55,17.5],[57.5,18.9],[59.8,22.5],[56.4,26.2],[54,24.2],[51.5,24.5],[50,26.5],[48,29.5],[50.5,30],[52.5,27.5],[57,26],[61.5,25.2],[66.5,25.4],[68,23.7],[70.5,21],[72.8,19],[73.5,16],[75,12.5],[77.5,8],[79.8,9.5],[80.3,13.5],[80.2,15.5],[82.3,16.6],[86.5,20],[88,22],[91.8,22.4],[94.3,18],[94.5,16],[97.6,16.5],[98.6,13.2],[98.4,8],[100.3,6.3],[101.3,3],[103.5,1.3],[104.2,1.4],[103,5.5],[100.6,7.2],[99.8,9.5],[99.2,10.5],[100.2,13.5],[102,12.2],[103.5,10.5],[105,8.6],[106.7,10.4],[109.2,11.6],[108.9,15.2],[106.5,17.5],[106,20],[109.8,21.5],[113.5,22.2],[117,23.5],[119.5,25.5],[121.6,28.5],[122,30.8],[121,32.3],[120.5,34.5],[119.2,35],[122.5,37],[121,37.8],[118,38],[117.5,39],[121.2,40.9],[122.2,40.4],[121,39],[124.2,39.9],[126.1,37.7],[126.5,34.4],[129.4,35.4],[129.6,37],[128.4,38.6],[129.7,41],[130.8,42.3],[133,42.8],[135.5,43.9],[138.5,46.6],[140.3,48.5],[141,52],[140.2,53.5],[136.8,54.6],[138.5,57],[142,59],[149,59.3],[155,59.4],[156.7,57],[156.7,51],[162,56],[163.5,59.8],[170,60],[178,62.5],[180,65],[180,69],[170,70],[160,69.6],[150,71.5],[140,72.5],[130,71],[120,73],[113,73.6],[110,76.5],[104,77.7],[95,76],[88,75.5],[80,73],[73,72.5],[68,68.5],[66,69.5],[60,69.8],[55,68.5],[45,68.5],[40.5,67],[41,66],[37,63.8],[33.5,66],[35,66.8],[41,67.5],[38,69],[33,69.5],[28,71],[20,70],[15,68.5],[12.5,65.5],[9.5,63.5],[5,62],[5.5,58.5],[7.5,58],[10.5,59.4],[11,58.5],[12.5,56.3],[11,55.6],[10,57.6],[8.2,56.7],[8.6,54.9],[8.9,53.9],[6.8,53.6],[4.5,52.2],[3.4,51.4],[1.6,50.9],[-1.5,49.6],[-4.6,48.6],[-2.2,47.2],[-1.2,46],[-1.5,44],[-4.5,43.4]],
  [[-180,65],[-172,64.5],[-170,66],[-180,69]],
  [[-5.7,50],[1.4,51.2],[1.7,52.7],[0,53.5],[-1.6,55.5],[-2,57.6],[-3.4,58.6],[-5,58.6],[-6.2,56.5],[-5.6,55],[-3,54],[-4.6,53.3],[-4.2,51.6]],
  [[-10,51.6],[-6,52],[-6,54],[-7.5,55.3],[-10,54.2]],
  [[-24,65.5],[-22,66.4],[-16,66.5],[-13.6,65],[-18.7,63.4],[-22.7,63.8]],
  [[130,31],[131.5,31.4],[132,33.8],[135,33.5],[140,35],[141,38],[141.5,41.4],[140,40.5],[139.8,38],[137,37],[133,35.6],[130.8,34.2]],
  [[140,41.5],[143.5,42],[145.5,43.3],[141.8,45.4],[140,43]],
  [[95.3,5.6],[98,4],[104,-2],[106,-5.8],[102,-4],[97,1.5]],
  [[105.3,-6.8],[114.5,-7.8],[114.6,-8.7],[106,-7.6]],
  [[109,1.5],[110,-1.5],[114,-4],[116.2,-3.6],[118.5,1],[119,5],[117,7],[115.5,5],[111,1.8]],
  [[131,-1.5],[138,-1.6],[145,-4.5],[147.5,-6.2],[150,-10.4],[146,-8.8],[143,-9.2],[138.5,-8.3],[136,-4.5],[132,-4]],
  [[120,18.5],[122.2,18.5],[121.5,14],[124,12.5],[125.5,9.5],[126,7],[122,7.2],[123,10],[120.5,14.5]],
  [[79.8,9.8],[81.8,7.5],[80.6,5.9],[79.8,7]],
  // Australia & NZ
  [[113.5,-22],[114,-26.5],[115,-34.3],[118,-35],[123.5,-33.9],[126,-32.3],[131,-31.5],[134,-32.8],[137.5,-35.5],[138.2,-34.4],[140,-38],[144,-38.2],[146.3,-39],[150,-37.5],[153.5,-28],[153,-25],[150.8,-22.5],[148.5,-20],[146,-18.5],[145.3,-15],[143.5,-14],[142.5,-10.7],[141.5,-13.5],[141.6,-17],[139.5,-17.5],[136,-15.5],[136.8,-12.2],[132.5,-11.5],[130.5,-12.5],[129,-15],[126,-14],[122.2,-17.3],[121,-19.5],[117,-20.6]],
  [[145,-40.8],[148.3,-41],[147.8,-43.2],[146,-43.5]],
  [[172.7,-34.5],[178.5,-37.7],[177,-39.3],[175,-41.5],[173,-39.5],[174.5,-37]],
  [[172.7,-40.5],[174.3,-41.7],[171,-44.5],[169,-46.6],[166.5,-46],[168.2,-44]],
  // Antarctica
  [[-180,-78],[-160,-77],[-150,-76],[-130,-74],[-110,-74],[-100,-73],[-80,-73],[-75,-70],[-68,-67],[-58,-63.5],[-60,-65],[-62,-67],[-62,-70],[-60,-74],[-45,-78],[-30,-77],[-20,-73],[-10,-71],[0,-70],[20,-70],[40,-69],[55,-66.5],[70,-68],[80,-67],[90,-66],[100,-66],[110,-66.5],[120,-67],[135,-66],[150,-68.5],[160,-70],[170,-72],[180,-78],[180,-90],[-180,-90]],
];
const LAKES = [
  [[28,41.2],[29,41],[33,42],[36,41.5],[41.5,41.5],[41.7,42],[39.5,44],[37.5,45],[35,45],[33.5,44.5],[32.5,45.4],[30.5,46.5],[29.7,45.5],[28.6,44]],
  [[47,45],[49.2,46.5],[53,46.8],[53,44.5],[51,44.5],[52.8,42],[54,40.5],[53.5,37.3],[50.3,37.3],[49,38.5],[49.5,40.3],[47.5,42.5]],
  [[-92,46.8],[-84.5,46.5],[-82.5,43],[-79,43.4],[-76.5,44],[-79.5,42.6],[-83,41.6],[-84.5,45.5],[-87.5,41.7],[-88,45]],
];
const HOME = { lon: -96.576, lat: 39.182 }; // City Park, Manhattan, Kansas

function earthTexture() {
  if (earthTexture.d) return earthTexture.d;
  const w = 2048, h = 1024;
  const paintMask = (g, ww, hh) => { g.fillStyle = '#000'; g.fillRect(0, 0, ww, hh); g.fillStyle = '#fff'; for (const p of LAND) polyLonLat(g, ww, hh, p); g.fillStyle = '#000'; for (const p of LAKES) polyLonLat(g, ww, hh, p); };
  const mask = equirect(w, h, paintMask);
  // blurry copy (draw small, scale up) gives shallow coastal water
  const small = document.createElement('canvas'); small.width = 256; small.height = 128;
  paintMask(small.getContext('2d'), 256, 128);
  const blur = equirect(w, h, g => { g.imageSmoothingEnabled = true; g.drawImage(small, 0, 0, w, h); });
  const out = new ImageData(w, h), d = out.data, m = mask.data, b = blur.data;
  for (let j = 0; j < h; j++) {
    const lat = 90 - (j + 0.5) / h * 180, al = Math.abs(lat);
    for (let i = 0; i < w; i++) {
      const lon = (i + 0.5) / w * 360 - 180, idx = (j * w + i) * 4;
      // wobble the coastline lookup so the coarse outlines turn fractal
      const wi = clamp(Math.round(i + (fbm(lon / 2.5, lat / 2.5, 3) - 0.5) * 22), 0, w - 1), wj = clamp(Math.round(j + (fbm(lon / 2.5 + 9, lat / 2.5, 3) - 0.5) * 22), 0, h - 1);
      const land = m[(wj * w + wi) * 4] / 255;
      const n1 = fbm(lon / 14 + 7, lat / 14, 4), n2 = fbm(lon / 4 + 40, lat / 4, 3);
      let col;
      // land colours
      let lc = mix([52, 92, 40], [104, 128, 62], n2);
      if (al < 12) lc = mix([22, 70, 28], [40, 90, 35], n2);
      const desert = clamp(1 - Math.abs(al - 23) / 11, 0, 1) * clamp((n1 - 0.32) * 4, 0, 1);
      const dry = 0.7 * Math.exp(-Math.pow((lon + 111) / 9, 2) - Math.pow((lat - 34) / 7, 2));
      lc = mix(lc, mix([205, 170, 115], [180, 130, 80], n2), Math.max(desert, dry * clamp(n1 * 1.5, 0, 1)));
      if (lat > 50) lc = mix(lc, [100, 105, 80], clamp((lat - 50) / 12, 0, 1) * 0.8);
      if (n2 > 0.72) lc = mix(lc, [120, 100, 80], (n2 - 0.72) * 3);
      if (al > 64 || (lat > 60 && lon > -75 && lon < -10)) lc = mix(lc, [238, 242, 248], clamp((al - 62) / 6, 0, 1) + ((lat > 60 && lon > -60 && lon < -15) ? 1 : 0));
      if (lat < -62) lc = [240, 244, 250];
      // ocean
      const shallow = b[idx] / 255;
      let oc = mix([10, 34, 86], [24, 80, 140], shallow * 0.9);
      oc = mix(oc, [8, 26, 70], (fbm(lon / 30, lat / 30, 2) - 0.5) * 0.6);
      if (al > 72) oc = mix(oc, [225, 235, 245], clamp((al - 72) / 6, 0, 1));
      col = mix(oc, lc, land);
      // clouds
      const band = 0.08 * Math.exp(-lat * lat / 40) + 0.07 * Math.exp(-Math.pow(al - 55, 2) / 90) - 0.06 * Math.exp(-Math.pow(al - 25, 2) / 60);
      const swirl = fbm(lon / 7 + Math.sin(lat / 9) * 1.2 + 3, lat / 5 + Math.cos(lon / 13) * 0.8, 5) * 0.75 + fbm(lon / 1.6, lat / 1.6, 3) * 0.25;
      let cl = clamp((swirl + band - 0.56) / 0.16, 0, 1);
      const dh = Math.hypot(lon - HOME.lon, (lat - HOME.lat) * 1.3);
      if (dh < 14) cl *= clamp((dh - 6) / 8, 0, 1);
      col = mix(col, [250, 252, 255], cl * 0.92);
      d[idx] = col[0]; d[idx + 1] = col[1]; d[idx + 2] = col[2]; d[idx + 3] = 255;
    }
  }
  earthTexture.d = { tex: out, mask };
  return earthTexture.d;
}
function earthGlobe(n, px) {
  const { tex, mask } = earthTexture();
  const s = sampler(tex);
  return globeSprite(n, 'g' + px, px, (lon, lat) => s(lon, lat), {
    lon0: -85, lat0: 25, amb: 0.04, gamma: 0.8, air: [110, 170, 255, 0.85]
  });
}

N('earth', 'earthMoon', 0, 0, {
  name: 'Earth', kind: 'Our home planet', size: 1.2742e7, marker: true, ext: 1.15, fit: 0.38, labelK: 1.08,
  where: 'The 3rd planet from the Sun.', aka: ['planet', 'world', 'home'],
  facts: ['The only place in the universe where we know life exists.', 'About 71% of its surface is covered in water.', 'It spins at about 1,670 km/h at the equator, and races around the Sun at 107,000 km/h — and you don\'t feel a thing.', 'The thin blue glow at the edge is the atmosphere. If Earth were an apple, the air would be thinner than its skin.', 'About 8 billion people live here.'],
  draw(c, r, t, n) {
    c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, r * 1.1, [80, 150, 255], 0.35); c.globalCompositeOperation = 'source-over';
    blit(c, earthGlobe(n, r > 380 ? 2048 : 1024), r);
  }
});
N('iss', 'earth', 0.75, 0.75, {
  name: 'International Space Station', kind: 'Space station', size: 109, marker: true, ext: 1.3,
  where: 'Orbiting 400 km above Earth.', aka: ['iss', 'space station', 'astronauts'],
  facts: ['As big as a football field, and the most expensive thing ever built.', 'It circles Earth every 90 minutes, so the crew sees 16 sunrises a day.', 'People have lived on it non-stop since November 2000.', 'You can often see it from the ground as a bright dot gliding across the sky.'],
  draw(c, r) { drawISS(c, r); }
});

N('plains', 'earth', -0.1556, -0.2516, {
  name: 'Kansas, USA', kind: 'Region of the Great Plains', size: 1.2e6, bg: '#6b6a40', zone: 'earth', fit: 0.42,
  where: 'The middle of North America. (Real satellite imagery from the U.S. Geological Survey.)', aka: ['america', 'usa', 'kansas', 'great plains', 'farmland'],
  facts: ['A huge, flat grassland stretching from Canada to Texas.', 'It used to be home to tens of millions of bison.', 'Today much of it is farmland — it grows a big share of the world\'s wheat and corn.', 'From space you can see the land is cut into a grid of 1-mile squares.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'p', 2048, (g, R) => {
      const img = g.createImageData(2 * R, 2 * R), d = img.data, cell = 2.4;
      for (let j = 0; j < 2 * R; j++) for (let i = 0; i < 2 * R; i++) {
        const x = i / R - 1, y = j / R - 1; if (x * x + y * y > 1) continue;
        const fx = Math.floor(i / cell), fy = Math.floor(j / cell), hsh = (Math.imul(fx, 73856093) ^ Math.imul(fy, 19349663)) >>> 0;
        const reg = fbm(x * 3 + 5, y * 3, 4), hv = (hsh % 1000) / 1000;
        let col = hv < 0.4 ? [110, 140, 60] : hv < 0.7 ? [170, 160, 100] : hv < 0.85 ? [80, 115, 50] : [140, 120, 80];
        col = mix(col, mix([75, 108, 52], [160, 148, 96], smooth(clamp((reg - 0.35) / 0.3, 0, 1))), 0.5);
        if ((i % cell) < 0.5 || (j % cell) < 0.5) col = mix(col, [180, 175, 160], 0.4);
        const idx = (j * 2 * R + i) * 4; d[idx] = col[0]; d[idx + 1] = col[1]; d[idx + 2] = col[2]; d[idx + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      const Rn = rng(55);
      // rivers with tree-lined banks
      for (let k = 0; k < 3; k++) {
        let x = -R, y = (k - 1) * R * 0.55 - R * 0.2, base = 0.35 + k * 0.12, a = base;
        g.strokeStyle = 'rgba(60,85,45,0.9)'; g.lineWidth = 7; g.beginPath(); g.moveTo(x, y);
        const pts = [[x, y]];
        while (x < R && y < R) { a += (Rn() - 0.5) * 0.9; a = base + (a - base) * 0.85; x += Math.cos(a) * 9; y += Math.sin(a) * 9; pts.push([x, y]); g.lineTo(x, y); }
        g.stroke(); g.strokeStyle = 'rgb(70,100,130)'; g.lineWidth = k === 0 ? 3 : 1.8; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke();
      }
      // highways and towns
      g.strokeStyle = 'rgba(120,115,110,0.8)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-R, 0); g.lineTo(R, 0); g.moveTo(0, -R); g.lineTo(0, R); g.moveTo(-R, -R * 0.5); g.lineTo(R, R * 0.4); g.stroke();
      for (let k = 0; k < 40; k++) { const a = Rn() * TAU, dd = Math.sqrt(Rn()) * R * 0.9, s2 = 2 + Rn() * 8; g.fillStyle = 'rgba(140,135,130,0.85)'; g.beginPath(); g.arc(Math.cos(a) * dd, Math.sin(a) * dd, s2, 0, TAU); g.fill(); }
      g.fillStyle = 'rgba(150,145,140,0.9)'; g.beginPath(); g.arc(0, 0, 10, 0, TAU); g.fill();
      // cumulus clouds with shadows
      for (let k = 0; k < 40; k++) {
        const a = Rn() * TAU, dd = R * (0.25 + Math.sqrt(Rn()) * 0.75), x = Math.cos(a) * dd, y = Math.sin(a) * dd, s2 = 10 + Rn() * 26;
        g.fillStyle = 'rgba(20,30,15,0.18)'; g.beginPath(); g.arc(x + s2 * 0.7, y + s2 * 0.7, s2 * 0.9, 0, TAU); g.fill();
        for (let q = 0; q < 7; q++) glow(g, x + (Rn() - 0.5) * s2 * 1.4, y + (Rn() - 0.5) * s2, s2 * (0.5 + Rn() * 0.5), [255, 255, 255], 0.55);
      }
    });
    blit(c, s, r);
  }
});
N('county', 'plains', 0, 0, {
  name: 'The Flint Hills', kind: 'Countryside around Manhattan, Kansas', size: 1.2e5, bg: '#5f7a42', fit: 0.42,
  where: 'A 120 km patch of north-east Kansas. (Real aerial imagery, USGS.)', aka: ['farm', 'fields', 'flint hills', 'tuttle creek', 'milford lake', 'countryside', 'tallgrass prairie'],
  facts: ['The Flint Hills hold the largest area of untouched tallgrass prairie left in North America.', 'The long lake at the top is Tuttle Creek Lake, and the dark one on the left is Milford Lake — the biggest lake in Kansas. Both are reservoirs made by dams.', 'Roads in Kansas follow a grid of 1-mile (1.6 km) squares, laid out in the 1800s.', 'The branching dark lines are creeks lined with trees — trees grow where there\'s more water.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'c', 2048, (g, R) => {
      const Rn = rng(66), cell = 2 * R / 75;
      g.fillStyle = '#a49a62'; g.fillRect(-R, -R, 2 * R, 2 * R);
      for (let fy = -38; fy < 38; fy++) for (let fx = -38; fx < 38; fx++) {
        const x = fx * cell, y = fy * cell, v = Rn();
        const cols = [[180, 165, 110], [150, 150, 85], [120, 140, 70], [195, 180, 130], [140, 115, 80]];
        g.fillStyle = rgba(cols[(v * cols.length) | 0]); g.fillRect(x, y, cell, cell);
        if (Rn() < 0.12) { g.fillStyle = rgba(cols[(Rn() * cols.length) | 0]); g.fillRect(x, y, cell / 2, cell); }
        if (Rn() < 0.45) { g.fillStyle = Rn() < 0.7 ? 'rgb(70,120,50)' : 'rgb(110,140,60)'; g.beginPath(); g.arc(x + cell / 2, y + cell / 2, cell * 0.48, 0, TAU); g.fill(); }
        if (Rn() < 0.05) { g.fillStyle = 'rgb(200,195,185)'; g.fillRect(x + cell * 0.05, y + cell * 0.05, 2, 2); }
      }
      g.strokeStyle = 'rgba(205,195,170,0.9)'; g.lineWidth = 1;
      for (let k = -38; k <= 38; k++) { g.beginPath(); g.moveTo(k * cell, -R); g.lineTo(k * cell, R); g.moveTo(-R, k * cell); g.lineTo(R, k * cell); g.stroke(); }
      g.strokeStyle = 'rgba(90,90,90,1)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-R, cell * 2); g.lineTo(R, cell * 2); g.stroke();
      let x = -R, y = -R * 0.3, a = 0.3; const pts = [];
      while (x < R) { a += (Rn() - 0.5) * 0.7; a = clamp(a, -0.9, 0.9) * 0.95; x += Math.cos(a) * 8; y += Math.sin(a) * 8 + (0 - y) * 0.004; pts.push([x, y]); }
      g.strokeStyle = 'rgb(55,85,40)'; g.lineWidth = 26; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke();
      g.strokeStyle = 'rgb(75,105,125)'; g.lineWidth = 7; g.stroke();
      // town in the middle
      g.fillStyle = 'rgba(150,150,145,1)'; g.beginPath(); g.arc(0, 0, R * 0.065, 0, TAU); g.fill();
      for (let k = 0; k < 200; k++) { const aa = Rn() * TAU, dd = Math.sqrt(Rn()) * R * 0.07; g.fillStyle = Rn() < 0.5 ? 'rgb(70,110,55)' : 'rgb(120,120,120)'; g.fillRect(Math.cos(aa) * dd, Math.sin(aa) * dd, 3, 3); }
    });
    blit(c, s, r);
  }
});
N('city', 'county', 0, 0, {
  name: 'Manhattan, Kansas', kind: 'City', size: 1.2e4, bg: '#6f7560', fit: 0.42,
  where: 'Where the Big Blue River meets the Kansas River. (Real aerial imagery, USGS.)', aka: ['town', 'city', 'streets', 'houses', 'downtown', 'manhattan', 'little apple', 'kansas state'],
  facts: ['About 54,000 people live here. Its nickname is "The Little Apple" (New York\'s Manhattan is the Big Apple).', 'It\'s home to Kansas State University.', 'The wide brown river curving across the bottom is the Kansas River.', 'More than half the people on Earth now live in towns and cities.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'ci', 2048, (g, R) => {
      const Rn = rng(77);
      g.fillStyle = '#93a061'; g.fillRect(-R, -R, 2 * R, 2 * R);
      // farm edge
      for (let k = 0; k < 120; k++) { const a = Rn() * TAU, d = R * (0.75 + Rn() * 0.3); g.fillStyle = rgba(mix([150, 160, 90], [190, 175, 120], Rn())); g.fillRect(Math.cos(a) * d - 40, Math.sin(a) * d - 40, 80, 80); }
      const blk = 34, half = 23;
      for (let by = -half; by < half; by++) for (let bx = -half; bx < half; bx++) {
        const x = bx * blk, y = by * blk, dist = Math.hypot(x, y) / R;
        if (dist > 0.72 + Rn() * 0.08) continue;
        const down = dist < 0.16;
        g.fillStyle = down ? 'rgb(150,148,145)' : 'rgb(118,140,90)'; g.fillRect(x + 3, y + 3, blk - 6, blk - 6);
        if (down) {
          for (let q = 0; q < 4; q++) { const w = 6 + Rn() * 8, h = 6 + Rn() * 8, px2 = x + 4 + Rn() * (blk - 8 - w), py = y + 4 + Rn() * (blk - 8 - h); g.fillStyle = 'rgba(40,40,45,0.5)'; g.fillRect(px2 + 3, py + 3, w, h); g.fillStyle = rgba(mix([170, 175, 185], [110, 115, 125], Rn())); g.fillRect(px2, py, w, h); }
        } else {
          for (let q = 0; q < 10; q++) { const px2 = x + 4 + (q % 5) * 5.5, py = y + 5 + (q / 5 | 0) * 14; g.fillStyle = rgba(mix([150, 90, 70], [120, 120, 130], Rn())); g.fillRect(px2, py, 4, 4); }
          for (let q = 0; q < 6; q++) { g.fillStyle = 'rgba(50,95,45,0.85)'; g.beginPath(); g.arc(x + 4 + Rn() * (blk - 8), y + 4 + Rn() * (blk - 8), 2 + Rn() * 2.5, 0, TAU); g.fill(); }
        }
      }
      // park
      const pk = [0.12 * R, -0.08 * R], ps = 0.0333 * R;
      g.fillStyle = 'rgb(80,140,60)'; g.fillRect(pk[0] - ps, pk[1] - ps, ps * 2, ps * 2);
      g.fillStyle = 'rgb(70,110,140)'; g.beginPath(); g.ellipse(pk[0] - ps * 0.3, pk[1] + ps * 0.1, ps * 0.12, ps * 0.09, 0, 0, TAU); g.fill();
      for (let q = 0; q < 40; q++) { g.fillStyle = 'rgb(45,90,40)'; g.beginPath(); g.arc(pk[0] + (Rn() - 0.5) * ps * 1.8, pk[1] + (Rn() - 0.5) * ps * 1.8, 1.5 + Rn() * 2, 0, TAU); g.fill(); }
      // river + main roads
      let x = -R, y = R * 0.35, a = -0.2; const pts = [];
      while (x < R) { a += (Rn() - 0.5) * 0.4; a = clamp(a, -0.6, 0.6); x += Math.cos(a) * 10; y += Math.sin(a) * 10 + (R * 0.3 - y) * 0.01; pts.push([x, y]); }
      g.lineJoin = 'round'; g.strokeStyle = 'rgb(60,95,50)'; g.lineWidth = 34; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke();
      g.strokeStyle = 'rgb(70,105,130)'; g.lineWidth = 18; g.stroke();
      g.strokeStyle = 'rgb(95,95,95)'; g.lineWidth = 7;
      g.beginPath(); g.moveTo(-R, 2); g.lineTo(R, 2); g.moveTo(2, -R); g.lineTo(2, R); g.stroke();
      g.strokeStyle = 'rgba(230,200,80,0.8)'; g.lineWidth = 0.8; g.setLineDash([4, 4]); g.stroke(); g.setLineDash([]);
      g.strokeStyle = 'rgb(130,130,128)'; g.lineWidth = 2.2;
      for (let k = -half; k <= half; k++) { const e = R * 0.8; g.beginPath(); g.moveTo(k * blk + 1.5, -e); g.lineTo(k * blk + 1.5, e); g.moveTo(-e, k * blk + 1.5); g.lineTo(e, k * blk + 1.5); g.stroke(); }
    });
    blit(c, s, r);
    // a few cars crawling along the main roads
    if (r > 600) {
      const R2 = rng(3);
      for (let i = 0; i < 30; i++) {
        const along = ((R2() + t * 0.0015 * (i % 2 ? 1 : -1)) % 1 + 1) % 1 * 1.6 - 0.8, hor = i % 3 > 0;
        const x = hor ? along * r : (i % 2 ? 0.006 : -0.002) * r + 2 / 1024 * r, y = hor ? (i % 2 ? 0.006 : -0.002) * r + 2 / 1024 * r : along * r;
        c.fillStyle = ['#c33', '#eee', '#334', '#36c', '#dd4'][i % 5]; c.fillRect(x - r * 0.0006, y - r * 0.0006, r * 0.0012, r * 0.0012);
      }
    }
  }
});
N('park', 'city', 0.12, -0.08, {
  name: 'City Park', kind: 'Park in Manhattan, Kansas', size: 400, bg: '#5e8040', fit: 0.42,
  where: 'In the middle of Manhattan, Kansas. (Real aerial imagery, USGS.)', aka: ['park', 'grass', 'playground', 'pool', 'baseball'],
  facts: ['400 m across — about 4 football fields long.', 'You can spot baseball diamonds, tennis courts and a big outdoor swimming pool.', 'A single big tree can give off enough oxygen in a year for two people.', 'City parks can be several degrees cooler than the streets around them on hot days.', 'Look closely — someone is having a picnic on the big lawn!'],
  draw(c, r, t, n) {
    const s = sprite(n, 'pk', 2048, (g, R) => {
      const Rn = rng(88);
      g.fillStyle = '#5f9444'; g.fillRect(-R, -R, 2 * R, 2 * R);
      for (let i = 0; i < 14000; i++) { const x = (Rn() - 0.5) * 2 * R, y = (Rn() - 0.5) * 2 * R; g.fillStyle = rgba(mix([80, 135, 55], [110, 160, 70], Rn()), 0.5); g.fillRect(x, y, 6, 6); }
      for (let i = -R; i < R; i += 40) { g.fillStyle = 'rgba(255,255,255,0.035)'; g.fillRect(i, -R, 20, 2 * R); }
      // paths
      g.strokeStyle = 'rgb(205,190,160)'; g.lineWidth = 16; g.lineCap = 'round';
      g.beginPath(); g.ellipse(0, 0, R * 0.62, R * 0.55, 0.2, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(-R, -R * 0.2); g.bezierCurveTo(-R * 0.3, -R * 0.3, R * 0.2, R * 0.4, R, R * 0.25); g.stroke();
      g.beginPath(); g.moveTo(-R * 0.15, -R); g.quadraticCurveTo(0, -R * 0.2, R * 0.6, -R * 0.4); g.stroke();
      // playground
      g.fillStyle = 'rgb(200,160,110)'; g.fillRect(R * 0.45, R * 0.42, R * 0.2, R * 0.14);
      g.fillStyle = '#d33'; g.fillRect(R * 0.48, R * 0.45, 20, 12); g.fillStyle = '#36c'; g.fillRect(R * 0.56, R * 0.48, 30, 6); g.fillStyle = '#fc3'; g.beginPath(); g.arc(R * 0.6, R * 0.52, 8, 0, TAU); g.fill();
      // trees
      for (let i = 0; i < 160; i++) {
        const a = Rn() * TAU, d = R * (0.3 + Rn() * 0.7), x = Math.cos(a) * d, y = Math.sin(a) * d;
        if (Math.hypot(x - R * 0.15, y - R * 0.2) < R * 0.12 || Math.hypot(x + R * 0.3, y - R * 0.1) < R * 0.14) continue;
        const s2 = 14 + Rn() * 22;
        g.fillStyle = 'rgba(20,40,15,0.4)'; g.beginPath(); g.arc(x + s2 * 0.4, y + s2 * 0.4, s2, 0, TAU); g.fill();
        treeTop(g, x, y, s2, Rn);
      }
      // benches + people dots along the path
      for (let i = 0; i < 30; i++) { const a = Rn() * TAU, x = Math.cos(a) * R * 0.62 * 1.04, y = Math.sin(a) * R * 0.55 * 1.04; g.fillStyle = 'rgb(110,80,50)'; g.fillRect(x, y, 8, 3); }
      for (let i = 0; i < 25; i++) { const a = Rn() * TAU; g.fillStyle = ['#e44', '#46e', '#fd4', '#fff'][i % 4]; g.beginPath(); g.arc(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.55, 2.5, 0, TAU); g.fill(); }
    });
    blit(c, s, r);
  }
});
function treeTop(g, x, y, s, Rn) {
  for (let k = 0; k < 7; k++) {
    const a = Rn() * TAU, d = Rn() * s * 0.45, ss = s * (0.45 + Rn() * 0.3);
    const gr = g.createRadialGradient(x + Math.cos(a) * d - ss * 0.3, y + Math.sin(a) * d - ss * 0.3, ss * 0.1, x + Math.cos(a) * d, y + Math.sin(a) * d, ss);
    gr.addColorStop(0, 'rgb(110,165,70)'); gr.addColorStop(1, 'rgb(35,80,30)');
    g.fillStyle = gr; g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, ss, 0, TAU); g.fill();
  }
}
N('tree', 'park', -0.3, 0.1, {
  name: 'Oak tree', kind: 'Tree', size: 16, ext: 1.2, fit: 0.42,
  where: 'In the park.', aka: ['oak', 'tree', 'acorn'],
  facts: ['An oak tree can live for over 1,000 years.', 'A big oak has around 200,000 leaves.', 'It can drink over 150 litres of water on a hot day, pulling it all the way up from its roots.', 'One oak can be home to over 2,000 kinds of insects, birds, fungi and other living things.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'tr', 1024, (g, R) => {
      const Rn = rng(5);
      g.fillStyle = 'rgba(15,35,10,0.45)'; g.beginPath(); g.arc(R * 0.12, R * 0.12, R * 0.92, 0, TAU); g.fill();
      for (let i = 0; i < 90; i++) {
        const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.7, x = Math.cos(a) * d, y = Math.sin(a) * d, s2 = R * (0.12 + Rn() * 0.14);
        const gr = g.createRadialGradient(x - s2 * 0.35, y - s2 * 0.35, s2 * 0.05, x, y, s2);
        gr.addColorStop(0, 'rgb(130,180,80)'); gr.addColorStop(0.6, 'rgb(60,115,40)'); gr.addColorStop(1, 'rgb(25,60,20)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, s2, 0, TAU); g.fill();
      }
      for (let i = 0; i < 3000; i++) { const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.85; g.fillStyle = rgba(mix([60, 120, 40], [150, 200, 90], Rn()), 0.7); g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); g.rotate(Rn() * 6); g.beginPath(); g.ellipse(0, 0, 5, 2.5, 0, 0, TAU); g.fill(); g.restore(); }
    });
    c.save(); c.rotate(Math.sin(t * 0.7) * 0.01); blit(c, s, r); c.restore();
  }
});
N('leaf', 'tree', 0.25, -0.2, {
  name: 'Oak leaf', kind: 'Leaf', size: 0.1, ext: 1.1, fit: 0.42,
  where: 'On a branch of the oak tree.', aka: ['leaf', 'photosynthesis'],
  facts: ['Leaves are little solar-powered factories: they use sunlight to turn water and carbon dioxide into sugar. That\'s called photosynthesis.', 'The oxygen you breathe was made by plants and tiny ocean algae.', 'The veins carry water in and sugar out, like pipes.', 'In autumn the green fades and hidden yellow and orange colours show through.'],
  draw(c, r, t, n) { leafShape(c, r); }
});
function leafShape(c, r) {
  c.save(); c.rotate(-0.6);
  const lobes = 5, pts = [];
  for (let i = 0; i <= 60; i++) {
    const u = i / 60, y = lerp(-0.95, 0.85, u) * r, w = Math.sin(u * Math.PI) * r * 0.42 * (0.75 + 0.25 * Math.abs(Math.sin(u * lobes * Math.PI)));
    pts.push([w, y]);
  }
  c.beginPath(); c.moveTo(0, -0.95 * r); pts.forEach(p => c.lineTo(p[0], p[1])); for (let i = pts.length - 1; i >= 0; i--) c.lineTo(-pts[i][0], pts[i][1]); c.closePath();
  const g = c.createLinearGradient(-r * 0.4, 0, r * 0.4, 0); g.addColorStop(0, '#3f8a2c'); g.addColorStop(0.5, '#5aa83c'); g.addColorStop(1, '#357a25');
  c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(200,235,150,0.7)'; c.lineWidth = Math.max(1, r * 0.02);
  c.beginPath(); c.moveTo(0, -0.95 * r); c.lineTo(0, 1.0 * r); c.stroke();
  c.lineWidth = Math.max(0.6, r * 0.008);
  for (let i = 1; i < 10; i++) { const y = lerp(-0.8, 0.7, i / 10) * r, w = Math.sin(i / 10 * Math.PI) * r * 0.38; c.beginPath(); c.moveTo(0, y); c.quadraticCurveTo(w * 0.5, y - r * 0.05, w, y - r * 0.12); c.moveTo(0, y); c.quadraticCurveTo(-w * 0.5, y - r * 0.05, -w, y - r * 0.12); c.stroke(); }
  c.restore();
}
N('pond', 'park', 0.15, 0.2, {
  name: 'Duck pond', kind: 'Pond', size: 40, bg: '#2f5f6e', ext: 1.15, fit: 0.42,
  where: 'In the park.', aka: ['pond', 'water', 'lake', 'duck'],
  facts: ['A single drop of pond water can hold thousands of tiny living things.', 'Ponds are one of the best habitats for wildlife — frogs, dragonflies, snails, ducks.', 'The green floating things are lily pads.', 'Dip in and look at a drop of the water!'],
  draw(c, r, t, n) {
    const s = sprite(n, 'po', 1024, (g, R) => {
      const Rn = rng(12);
      const sh = wobblyCircle(R * 0.9, 40, 0.12, Rn);
      g.fillStyle = 'rgb(105,140,70)'; g.fillRect(-R, -R, 2 * R, 2 * R);
      g.fillStyle = 'rgb(120,105,70)'; blob(g, sh.map(p => [p[0] * 1.05, p[1] * 1.05])); g.fill();
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.9); gr.addColorStop(0, 'rgb(30,70,90)'); gr.addColorStop(1, 'rgb(60,110,100)');
      g.fillStyle = gr; blob(g, sh); g.fill();
      for (let i = 0; i < 26; i++) { const a = Rn() * TAU, d = R * (0.4 + Rn() * 0.4), s2 = R * (0.03 + Rn() * 0.04), x = Math.cos(a) * d, y = Math.sin(a) * d; g.fillStyle = 'rgb(70,140,60)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, s2, Rn() * 6, Rn() * 6 + 5.6); g.fill(); if (Rn() < 0.3) disc(g, x, y, s2 * 0.3, '#f6c'); }
      for (let i = 0; i < 300; i++) { const a = Rn() * TAU, d = R * (0.88 + Rn() * 0.08); g.strokeStyle = 'rgb(80,120,50)'; g.lineWidth = 2; g.beginPath(); g.moveTo(Math.cos(a) * d, Math.sin(a) * d); g.lineTo(Math.cos(a) * d * 0.97 + (Rn() - 0.5) * 8, Math.sin(a) * d * 0.97 - 10); g.stroke(); }
    });
    blit(c, s, r);
    c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = Math.max(1, r * 0.004);
    for (let i = 0; i < 4; i++) { const k = ((t * 0.15 + i / 4) % 1); c.beginPath(); c.arc(-r * 0.2, -r * 0.1, r * k * 0.3, 0, TAU); c.globalAlpha = 1 - k; c.stroke(); }
    c.globalAlpha = 1;
    // a duck
    const dx = Math.cos(t * 0.1) * r * 0.4, dy = Math.sin(t * 0.1) * r * 0.3;
    c.save(); c.translate(dx, dy); c.rotate(t * 0.1 + Math.PI); ball(c, 0, 0, r * 0.025, [140, 110, 70], [200, 170, 120], [70, 50, 30]); ball(c, r * 0.022, 0, r * 0.012, [30, 100, 50], [80, 160, 90], [10, 50, 20]); disc(c, r * 0.034, 0, r * 0.004, '#f90'); c.restore();
  }
});

N('lawn', 'park', 0.15 + 0.28, 0.2 - 0.1, {
  name: 'Picnic on the lawn', kind: 'Picnic spot', size: 12, maxR: 1e9, bg: '#4f8a35', fit: 0.42,
  where: 'On the grass in the park.', aka: ['picnic', 'blanket', 'lawn'],
  facts: ['A lawn has about 7 to 9 grass plants in every square centimetre — millions in this little patch.', 'Grass grows from the bottom, not the tip, which is why it survives being mowed.', 'This view is a nod to "Powers of Ten", a famous 1977 film that zoomed out from a picnic to the edge of the universe.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'lw', 1600, (g, R) => {
      const Rn = rng(31);
      g.fillStyle = '#4d8a34'; g.fillRect(-R, -R, 2 * R, 2 * R);
      for (let i = 0; i < 26000; i++) {
        const x = (Rn() - 0.5) * 2 * R, y = (Rn() - 0.5) * 2 * R, a = Rn() * TAU, l = 4 + Rn() * 7;
        g.strokeStyle = rgba(mix([50, 110, 35], [140, 190, 80], Rn()), 0.8); g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
      for (let i = 0; i < 40; i++) { const x = (Rn() - 0.5) * 2 * R, y = (Rn() - 0.5) * 2 * R; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; disc(g, x + Math.cos(a) * 3, y + Math.sin(a) * 3, 2, '#fff'); } disc(g, x, y, 2, '#fc2'); }
    });
    blit(c, s, r);
    drawPicnic(c, r / 6);
  }
});
// blanket, basket and snacks, drawn as shapes so they stay sharp when you zoom in. S = pixels per metre.
function drawPicnic(c, S) {
  c.save(); c.rotate(0.06);
  const bw = 0.85 * S, bh = 1.15 * S, nx = 8, ny = 10;
  c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(-bw + S * 0.04, -bh + S * 0.05, bw * 2, bh * 2);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { c.fillStyle = (i + j) % 2 ? '#ebe5da' : '#c8302c'; c.fillRect(-bw + i * bw * 2 / nx, -bh + j * bh * 2 / ny, bw * 2 / nx + 0.5, bh * 2 / ny + 0.5); }
  c.strokeStyle = 'rgba(120,20,20,0.35)'; c.lineWidth = Math.max(0.5, S * 0.004);
  for (let i = 0; i <= nx * 4; i++) { const x = -bw + i * bw * 2 / (nx * 4); c.beginPath(); c.moveTo(x, -bh); c.lineTo(x, bh); c.stroke(); }
  c.restore();
  c.save(); c.translate(1.3 * S, -1.05 * S); c.rotate(0.3);
  c.fillStyle = 'rgb(160,110,60)'; c.fillRect(-0.28 * S, -0.2 * S, 0.56 * S, 0.4 * S);
  c.strokeStyle = 'rgb(110,70,35)'; c.lineWidth = Math.max(1, S * 0.012); for (let k = -0.24; k <= 0.25; k += 0.06) { c.beginPath(); c.moveTo(k * S, -0.2 * S); c.lineTo(k * S, 0.2 * S); c.stroke(); }
  c.strokeStyle = 'rgb(90,55,25)'; c.lineWidth = Math.max(1, S * 0.03); c.beginPath(); c.arc(0, 0, 0.22 * S, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
  c.restore();
  disc(c, 0.55 * S, 0.55 * S, 0.13 * S, '#fafafa'); disc(c, 0.55 * S, 0.55 * S, 0.09 * S, '#e9d6a0');
  ball(c, 0.62 * S, 0.3 * S, 0.045 * S, [200, 30, 30], [255, 120, 110], [110, 10, 10]);
  ball(c, -0.6 * S, 0.85 * S, 0.04 * S, [120, 190, 50], [200, 240, 120], [50, 100, 20]);
}
N('person', 'lawn', -0.05, -0.02, {
  name: 'A person', kind: 'Human being', size: 1.8, ext: 1.1, fit: 0.4, hitK: 0.6,
  where: 'Lying on a picnic blanket, enjoying the sun.', aka: ['human', 'man', 'body', 'you'],
  facts: ['Your body is made of about 30 trillion cells.', 'You also carry about 38 trillion bacteria — more bacteria than your own cells!', 'If you stretched out all the DNA in your body, it would reach the Sun and back over 300 times.', 'Your body has about 7 billion billion billion (7 × 10²⁷) atoms.', 'You are about halfway between the size of an atom and the size of a star... on a log scale.'],
  draw(c, r, t) { drawPerson(c, r, t); }
});
function drawPerson(c, r, t) {
  // lying face up, head at the top
  const S = r / 0.9; // pixels per metre
  const breath = 1 + Math.sin(t * 1.6) * 0.012;
  c.save();
  const skin = '#e0ac84', skinD = '#b98463';
  // legs (jeans) + shoes
  for (const sx of [-1, 1]) {
    c.fillStyle = '#3c5a8a'; c.beginPath(); c.roundRect(sx * S * 0.04 - (sx < 0 ? S * 0.085 : 0), S * 0.1, S * 0.085, S * 0.72, S * 0.04); c.fill();
    c.fillStyle = '#ddd'; c.beginPath(); c.ellipse(sx * S * 0.085, S * 0.85, S * 0.05, S * 0.06, 0, 0, TAU); c.fill();
  }
  // arms
  for (const sx of [-1, 1]) {
    c.strokeStyle = skin; c.lineCap = 'round'; c.lineWidth = S * 0.075;
    c.beginPath(); c.moveTo(sx * S * 0.19, -S * 0.42); c.quadraticCurveTo(sx * S * 0.29, -S * 0.18, sx * S * 0.33, S * 0.05); c.stroke();
    c.strokeStyle = '#2e9a6a'; c.lineWidth = S * 0.09; c.beginPath(); c.moveTo(sx * S * 0.19, -S * 0.43); c.lineTo(sx * S * 0.235, -S * 0.3); c.stroke();
  }
  // body (t-shirt)
  c.save(); c.scale(breath, 1);
  const g = c.createLinearGradient(-S * 0.2, 0, S * 0.2, 0); g.addColorStop(0, '#26805a'); g.addColorStop(0.5, '#33a874'); g.addColorStop(1, '#22744f');
  c.fillStyle = g; c.beginPath(); c.roundRect(-S * 0.2, -S * 0.47, S * 0.4, S * 0.6, S * 0.07); c.fill();
  c.restore();
  c.fillStyle = '#6b4a2a'; c.fillRect(-S * 0.19, S * 0.09, S * 0.38, S * 0.04);
  // neck + head
  c.fillStyle = skinD; c.fillRect(-S * 0.04, -S * 0.53, S * 0.08, S * 0.08);
  ball(c, 0, -S * 0.64, S * 0.11, [224, 172, 132], [245, 200, 165], [170, 120, 90]);
  c.fillStyle = '#3a2716'; c.beginPath(); c.arc(0, -S * 0.67, S * 0.115, Math.PI * 1.05, Math.PI * 1.95); c.fill();
  c.beginPath(); c.ellipse(0, -S * 0.72, S * 0.1, S * 0.05, 0, 0, TAU); c.fill();
  // closed eyes, smile
  c.strokeStyle = '#4a2e1c'; c.lineWidth = Math.max(1, S * 0.006);
  for (const sx of [-1, 1]) { c.beginPath(); c.arc(sx * S * 0.04, -S * 0.645, S * 0.018, 0.2, Math.PI - 0.2); c.stroke(); }
  c.beginPath(); c.arc(0, -S * 0.6, S * 0.03, 0.4, Math.PI - 0.4); c.stroke();
  c.restore();
}
N('dog', 'lawn', 0.42, 0.22, {
  name: 'Golden retriever', kind: 'Dog', size: 1.0, ext: 1.1, fit: 0.42, hitK: 0.6,
  where: 'Napping next to the picnic.', aka: ['dog', 'puppy', 'pet'],
  facts: ['Dogs can smell 10,000 to 100,000 times better than people.', 'Dogs were the first animals people tamed, over 15,000 years ago.', 'A dog\'s nose print is unique, like a human fingerprint.', 'Golden retrievers were first bred in Scotland in the 1800s to fetch birds from water.'],
  draw(c, r, t) {
    const S = r / 0.5, gold = [214, 160, 80], hi = [240, 200, 130], lo = [150, 100, 45];
    c.save(); c.rotate(-0.5);
    c.fillStyle = 'rgba(0,0,0,0.2)'; c.beginPath(); c.ellipse(S * 0.03, S * 0.04, S * 0.4, S * 0.17, 0, 0, TAU); c.fill();
    c.strokeStyle = rgba(gold); c.lineWidth = S * 0.05; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-S * 0.3, 0); c.quadraticCurveTo(-S * 0.45, S * 0.1 + Math.sin(t * 6) * S * 0.05, -S * 0.48, S * 0.2); c.stroke();
    c.save(); c.scale(1, 0.45); ball(c, -S * 0.05, 0, S * 0.32, gold, hi, lo); c.restore();
    c.lineWidth = S * 0.055; for (const [x, y] of [[S * 0.12, S * 0.12], [S * 0.18, S * 0.1], [-S * 0.2, S * 0.12]]) { c.beginPath(); c.moveTo(x, y * 0.4); c.lineTo(x + S * 0.12, y + S * 0.04); c.stroke(); }
    ball(c, S * 0.3, -S * 0.02, S * 0.12, gold, hi, lo);
    c.fillStyle = rgba(lo); c.beginPath(); c.ellipse(S * 0.27, -S * 0.12, S * 0.05, S * 0.08, 0.5, 0, TAU); c.fill(); c.beginPath(); c.ellipse(S * 0.27, S * 0.09, S * 0.05, S * 0.08, -0.5, 0, TAU); c.fill();
    c.save(); c.translate(S * 0.42, -S * 0.02); c.scale(1, 0.75); ball(c, 0, 0, S * 0.06, gold, hi, lo); c.restore();
    disc(c, S * 0.48, -S * 0.02, S * 0.02, '#222');
    c.restore();
  }
});
N('flea', 'dog', 0.1, -0.05, {
  name: 'Flea', kind: 'Insect', size: 2.5e-3, marker: true, ext: 1.2, fit: 0.42,
  where: 'Hiding in the dog\'s fur.', aka: ['flea', 'insect'],
  facts: ['A flea can jump about 100 times its own body length — like a person jumping over a skyscraper.', 'It\'s flat side-to-side so it can slip easily between hairs.', 'Fleas can live for months without eating.', 'Their jumps use a springy protein called resilin that stores energy like a catapult.'],
  draw(c, r) {
    c.save(); c.rotate(0.3);
    c.strokeStyle = '#4a2a14'; c.lineWidth = r * 0.05; c.lineCap = 'round';
    for (const k of [-0.3, 0, 0.35]) { c.beginPath(); c.moveTo(k * r, r * 0.2); c.lineTo(k * r - r * 0.15, r * 0.55); c.lineTo(k * r - r * (k > 0.3 ? 0.7 : 0.25), r * (k > 0.3 ? 0.9 : 0.75)); c.stroke(); }
    c.save(); c.scale(1, 0.7); ball(c, 0, 0, r * 0.6, [120, 60, 25], [200, 130, 70], [50, 20, 5]); c.restore();
    ball(c, -r * 0.6, -r * 0.1, r * 0.22, [110, 55, 20], [190, 120, 60], [50, 20, 5]);
    c.strokeStyle = 'rgba(40,20,5,0.5)'; c.lineWidth = r * 0.02; for (let i = 1; i < 6; i++) { c.beginPath(); c.arc(-r * 0.6 + i * r * 0.2, 0, r * 0.4, -1, 1); c.stroke(); }
    c.restore();
  }
});
N('ant', 'lawn', -0.18, 0.14, {
  name: 'Ant', kind: 'Insect', size: 5e-3, marker: true, ext: 1.3, fit: 0.42,
  where: 'Crawling across the picnic blanket.', aka: ['ant', 'insect', 'bug'],
  facts: ['Ants can carry 10 to 50 times their own weight.', 'There are about 20 quadrillion ants on Earth — around 2.5 million for every person.', 'They talk to each other using smells called pheromones.', 'Ants have been around for over 100 million years, since the time of the dinosaurs.'],
  draw(c, r, t) {
    c.save(); c.rotate(0.8 + Math.sin(t * 0.8) * 0.15);
    const k = r / 0.5;
    c.strokeStyle = '#1a0d08'; c.lineWidth = Math.max(1, k * 0.012); c.lineCap = 'round';
    for (let i = -1; i <= 1; i++) for (const sx of [-1, 1]) { const ph = Math.sin(t * 10 + i * 2 + (sx > 0 ? Math.PI : 0)) * 0.05; c.beginPath(); c.moveTo(i * k * 0.07, 0); c.lineTo(i * k * 0.1 + ph * k, sx * k * 0.16); c.lineTo(i * k * 0.18 + ph * k, sx * k * 0.27); c.stroke(); }
    c.beginPath(); c.moveTo(k * 0.27, -k * 0.03); c.quadraticCurveTo(k * 0.35, -k * 0.12, k * 0.4, -k * 0.1); c.moveTo(k * 0.27, k * 0.03); c.quadraticCurveTo(k * 0.35, k * 0.12, k * 0.4, k * 0.1); c.stroke();
    c.save(); c.scale(1, 0.75); ball(c, -k * 0.25, 0, k * 0.15, [60, 25, 15], [150, 80, 50], [15, 5, 2]); c.restore();
    ball(c, 0, 0, k * 0.07, [60, 25, 15], [150, 80, 50], [15, 5, 2]);
    ball(c, k * 0.2, 0, k * 0.085, [60, 25, 15], [150, 80, 50], [15, 5, 2]);
    c.restore();
  }
});
N('flower', 'lawn', -0.42, -0.32, {
  name: 'Daisy', kind: 'Flower', size: 0.06, ext: 1.15, fit: 0.42,
  where: 'In the grass by the blanket.', aka: ['flower', 'daisy'],
  facts: ['A daisy is actually hundreds of tiny flowers packed together: the yellow middle is made of little "disc florets".', 'The name comes from "day\'s eye" — it opens in the morning and closes at night.', 'Flowers make sweet nectar to get insects to visit and carry their pollen to other flowers.'],
  draw(c, r, t) {
    c.save(); c.rotate(Math.sin(t * 0.9) * 0.05);
    for (let i = 0; i < 24; i++) { c.save(); c.rotate(i / 24 * TAU); const g = c.createLinearGradient(0, 0, r, 0); g.addColorStop(0, '#f2eee0'); g.addColorStop(1, '#ffffff'); c.fillStyle = g; c.beginPath(); c.ellipse(r * 0.55, 0, r * 0.42, r * 0.075, 0, 0, TAU); c.fill(); c.strokeStyle = 'rgba(180,170,150,0.4)'; c.lineWidth = Math.max(0.5, r * 0.005); c.stroke(); c.restore(); }
    ball(c, 0, 0, r * 0.26, [235, 180, 30], [255, 225, 100], [170, 110, 10]);
    if (r > 40) for (let i = 0; i < 150; i++) { const a = i * 2.39996, d = Math.sqrt(i / 150) * r * 0.24; disc(c, Math.cos(a) * d, Math.sin(a) * d, r * 0.012, 'rgba(160,100,10,0.6)'); }
    c.restore();
  }
});
N('bee', 'flower', 0.45, -0.2, {
  name: 'Honey bee', kind: 'Insect', size: 0.015, ext: 1.4, fit: 0.42,
  where: 'Visiting the daisy for nectar.', aka: ['bee', 'honey', 'insect'],
  facts: ['To make 1 kg of honey, bees visit about 4 million flowers.', 'Bees "dance" to tell each other where the best flowers are.', 'A bee\'s wings beat about 230 times every second — that\'s the buzz.', 'About a third of the food we eat depends on bees and other pollinators.'],
  draw(c, r, t) {
    const k = r / 0.5;
    c.save(); c.rotate(-0.7);
    c.globalAlpha *= 0.55;
    for (const sx of [-1, 1]) { c.save(); c.rotate(sx * (0.3 + Math.sin(t * 60) * 0.25)); c.fillStyle = 'rgba(220,235,255,0.7)'; c.beginPath(); c.ellipse(-k * 0.02, sx * k * 0.2, k * 0.12, k * 0.2, sx * 0.4, 0, TAU); c.fill(); c.restore(); }
    c.globalAlpha /= 0.55;
    c.save(); c.scale(1, 0.62); ball(c, -k * 0.22, 0, k * 0.24, [230, 170, 30], [255, 220, 100], [130, 80, 10]);
    c.fillStyle = 'rgba(30,20,10,0.85)'; for (const x of [-0.3, -0.16]) { c.fillRect(x * k, -k * 0.24, k * 0.06, k * 0.48); }
    c.restore();
    ball(c, k * 0.06, 0, k * 0.12, [120, 90, 40], [190, 150, 90], [50, 35, 10]);
    ball(c, k * 0.22, 0, k * 0.08, [40, 30, 20], [110, 90, 70], [10, 5, 0]);
    c.strokeStyle = '#211'; c.lineWidth = Math.max(1, k * 0.012); c.beginPath(); c.moveTo(k * 0.28, -k * 0.03); c.lineTo(k * 0.38, -k * 0.09); c.moveTo(k * 0.28, k * 0.03); c.lineTo(k * 0.38, k * 0.09); c.stroke();
    c.restore();
  }
});

N('hand', 'person', -0.37, 0.11, {
  name: 'Hand', kind: 'Body part', size: 0.19, ext: 1.1, fit: 0.42,
  where: 'The person\'s right hand, resting on the blanket.', aka: ['hand', 'fingers', 'fingerprint'],
  facts: ['Each hand has 27 bones — together your hands hold about a quarter of all the bones in your body.', 'Your fingertips can feel bumps as small as 13 nanometres.', 'No two people have the same fingerprints — not even identical twins.', 'There are no muscles in your fingers! Muscles in your palm and forearm pull them with tendons, like puppet strings.'],
  draw(c, r) { drawHand(c, r); }
});
function drawHand(c, r) {
  const k = r / 0.5, skin = [224, 172, 132], hi = [244, 204, 170], lo = [180, 128, 95];
  c.save(); c.rotate(0.1); c.translate(0, -0.05 * k);
  // fingers point down (towards the feet); pinky on the left, thumb on the right
  const fingers = [[-0.145, 0.06, 0.27, 0.042], [-0.052, 0.09, 0.36, 0.047], [0.04, 0.09, 0.39, 0.048], [0.125, 0.07, 0.33, 0.045]];
  for (const [x, y, l, w] of fingers) {
    c.strokeStyle = rgba(skin); c.lineCap = 'round'; c.lineWidth = w * 2 * k;
    c.beginPath(); c.moveTo(x * k, y * k - k * 0.05); c.lineTo(x * k * 1.15, (y + l) * k); c.stroke();
    c.fillStyle = 'rgba(250,215,200,0.9)'; c.beginPath(); c.ellipse(x * k * 1.15, (y + l - 0.035) * k, w * 0.62 * k, w * 0.95 * k, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(150,100,75,0.45)'; c.lineWidth = Math.max(0.7, k * 0.004);
    for (const f of [0.35, 0.68]) { const yy = (y + l * f) * k, xx = lerp(x * k, x * k * 1.15, f); c.beginPath(); c.moveTo(xx - w * 0.6 * k, yy); c.lineTo(xx + w * 0.6 * k, yy); c.stroke(); }
  }
  // thumb
  c.strokeStyle = rgba(skin); c.lineWidth = 0.1 * k; c.beginPath(); c.moveTo(0.12 * k, -0.25 * k); c.quadraticCurveTo(0.27 * k, -0.08 * k, 0.29 * k, 0.1 * k); c.stroke();
  c.fillStyle = 'rgba(250,215,200,0.9)'; c.beginPath(); c.ellipse(0.29 * k, 0.08 * k, 0.03 * k, 0.042 * k, -0.2, 0, TAU); c.fill();
  // palm / back of hand
  const g = c.createRadialGradient(-0.05 * k, -0.15 * k, 0.02 * k, 0, -0.08 * k, 0.26 * k);
  g.addColorStop(0, rgba(hi)); g.addColorStop(0.6, rgba(skin)); g.addColorStop(1, rgba(lo));
  c.fillStyle = g; c.beginPath(); c.moveTo(-0.13 * k, -0.42 * k); c.lineTo(0.13 * k, -0.42 * k); c.quadraticCurveTo(0.2 * k, -0.1 * k, 0.17 * k, 0.1 * k); c.quadraticCurveTo(0, 0.15 * k, -0.19 * k, 0.08 * k); c.quadraticCurveTo(-0.2 * k, -0.15 * k, -0.13 * k, -0.42 * k); c.fill();
  c.strokeStyle = 'rgba(160,110,85,0.4)'; c.lineWidth = Math.max(1, k * 0.006);
  for (const [x] of fingers) { c.beginPath(); c.arc(x * k * 1.05, 0.085 * k, 0.03 * k, 0.3, Math.PI - 0.3); c.stroke(); }
  c.strokeStyle = 'rgba(150,170,200,0.35)'; c.lineWidth = Math.max(1, k * 0.008);
  for (const x of [-0.08, 0.0, 0.07]) { c.beginPath(); c.moveTo(x * k, -0.35 * k); c.quadraticCurveTo(x * k + 0.02 * k, -0.15 * k, x * k * 1.4, 0.05 * k); c.stroke(); }
  c.restore();
}
N('ring', 'hand', -0.1, 0.22, {
  name: 'Gold ring', kind: 'Jewellery', size: 0.021, ext: 1.1, fit: 0.42,
  where: 'On the ring finger.', aka: ['gold', 'ring', 'jewelry'],
  facts: ['Pure gold is so soft you can dent it with a fingernail, so rings are mixed with other metals.', 'All the gold ever mined would fit in a cube about 22 m on each side.', 'Gold was made in space, when neutron stars crashed into each other billions of years ago.', 'Gold never rusts, which is why ancient gold treasure still shines.'],
  draw(c, r, t) {
    const g = c.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, '#fff3b0'); g.addColorStop(0.3, '#e8b830'); g.addColorStop(0.55, '#a06a10'); g.addColorStop(0.8, '#f5d060'); g.addColorStop(1, '#8a5a08');
    // a band seen from above, wrapped round the finger
    c.save(); c.rotate(0.1);
    c.fillStyle = g; c.beginPath(); c.roundRect(-r * 0.62, -r * 0.2, r * 1.24, r * 0.4, r * 0.2); c.fill();
    c.strokeStyle = 'rgba(120,70,0,0.7)'; c.lineWidth = Math.max(1, r * 0.03); c.stroke();
    c.fillStyle = 'rgba(255,255,235,0.85)'; c.beginPath(); c.roundRect(-r * 0.5, -r * 0.13, r * 1.0, r * 0.08, r * 0.04); c.fill();
    c.restore();
  }
});
