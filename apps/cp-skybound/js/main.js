// Entry point: builds the game, shows build progress, then hands over to the render loop.
import { Game } from './game.js';

const steps = ['terrain', 'forests', 'city', 'towns', 'airports', 'landmarks', 'meshes', 'clouds', 'traffic'];
const labels = { terrain: 'shaping the terrain', forests: 'planting forests', city: 'raising the city', towns: 'building towns', airports: 'paving runways',
  landmarks: 'placing landmarks', meshes: 'merging meshes', clouds: 'forming clouds', traffic: 'launching traffic' };
const bar = document.getElementById('bar'), status = document.getElementById('status');

function showError(e) {
  const el = document.getElementById('err');
  el.style.display = 'block';
  el.textContent = 'Skybound failed to start: ' + (e && (e.stack || e.message) || e);
}

try {
  const game = new Game(document.getElementById('gl'), document.getElementById('hud'));
  window.game = game;
  game.start((label) => {
    const i = steps.indexOf(label);
    if (i >= 0) bar.style.width = Math.round(((i + 1) / steps.length) * 100) + '%';
    status.textContent = (labels[label] || label) + '…';
  }).then(() => {
    const l = document.getElementById('loading');
    l.style.opacity = '0';
    setTimeout(() => l.remove(), 700);
  }).catch(showError);
} catch (e) { showError(e); }
