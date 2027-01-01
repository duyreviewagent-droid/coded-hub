// ===== GAME ENGINE: Canvas, Camera, Input, Loop, Rendering =====

const canvas = document.getElementById('gameCanvas');
const ctx    = canvas.getContext('2d');

// ===== CAMERA =====
const cam = { x:0, y:0, offsetX:0, offsetY:0, targetOffX:0, targetOffY:0 };
const CAM_SPEED = 4;
const isMobile = () => window.matchMedia('(hover:none)').matches;

function updateCamera(player) {
    // Smooth offset (WASD camera pan, desktop only)
    cam.offsetX += (cam.targetOffX - cam.offsetX) * 0.12;
    cam.offsetY += (cam.targetOffY - cam.offsetY) * 0.12;
    // Follow player
    cam.x = player.x - canvas.width / 2  + cam.offsetX;
    cam.y = player.y - canvas.height / 2 + cam.offsetY;
}

// ===== INPUT =====
const keys = {};
const Input = {
    clickX: null, clickY: null,  // world coords of latest click
    clicked: false,
    init() {
        window.addEventListener('keydown', e => { keys[e.key.toLowerCase()] = true; });
        window.addEventListener('keyup',   e => { keys[e.key.toLowerCase()] = false; });

        canvas.addEventListener('pointerdown', e => {
            e.preventDefault();
            const rect = canvas.getBoundingClientRect();
            const scaleX = canvas.width / rect.width, scaleY = canvas.height / rect.height;
            const cx2 = (e.clientX - rect.left) * scaleX;
            const cy2 = (e.clientY - rect.top)  * scaleY;
            Input.clickX = cx2 + cam.x;
            Input.clickY = cy2 + cam.y;
            Input.clicked = true;

            // On mobile, camera pans to follow click target
            if (isMobile()) { cam.targetOffX = 0; cam.targetOffY = 0; }
        }, { passive: false });

        // Ability hotkeys Q W E R T
        window.addEventListener('keydown', e => {
            const idx = ['q','w','e','r','t'].indexOf(e.key.toLowerCase());
            if (idx >= 0 && G.inGame) G.triggerAbility(idx);
        });
    },
    consumeClick() { const c = this.clicked; this.clicked = false; return c; }
};

// ===== RESIZE =====
function resizeCanvas() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// ===== MAP RENDERING =====
function renderMap(map) {
    // Only render visible tiles
    const startTX = Math.max(0, Math.floor(cam.x / TILE_SIZE) - 1);
    const startTY = Math.max(0, Math.floor(cam.y / TILE_SIZE) - 1);
    const endTX   = Math.min(map.W - 1, Math.ceil((cam.x + canvas.width)  / TILE_SIZE) + 1);
    const endTY   = Math.min(map.H - 1, Math.ceil((cam.y + canvas.height) / TILE_SIZE) + 1);

    for (let ty = startTY; ty <= endTY; ty++) {
        for (let tx = startTX; tx <= endTX; tx++) {
            const tileId = map.tiles[ty][tx];
            const info   = TILE_INFO[tileId];
            const sx = tx * TILE_SIZE - cam.x;
            const sy = ty * TILE_SIZE - cam.y;

            ctx.fillStyle = info.c;
            ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);

            // Grid lines (subtle)
            ctx.strokeStyle = 'rgba(0,0,0,0.08)';
            ctx.lineWidth = 0.5;
            ctx.strokeRect(sx, sy, TILE_SIZE, TILE_SIZE);

            // Decorations
            if (info.deco) {
                ctx.font = `${TILE_SIZE * 0.6}px sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(info.deco, sx + TILE_SIZE/2, sy + TILE_SIZE/2);
            }

            // Portal glow animation
            if (tileId === T.PORTAL) {
                const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.003);
                ctx.save();
                ctx.beginPath();
                ctx.arc(sx + TILE_SIZE/2, sy + TILE_SIZE/2, TILE_SIZE/2 * pulse, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(120,40,240,${0.3 + pulse * 0.3})`;
                ctx.fill();
                ctx.font = `${TILE_SIZE * 0.7}px sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('🌀', sx + TILE_SIZE/2, sy + TILE_SIZE/2);
                ctx.restore();
            }
        }
    }
}

// ===== AREA BACKGROUND =====
function renderBackground(areaId) {
    const a = AREAS[areaId] || AREAS.land;
    ctx.fillStyle = a.bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// ===== AOE EFFECT =====
class AOEEffect {
    constructor(x, y, radius, color, duration) {
        this.x = x; this.y = y;
        this.maxR = radius * TILE_SIZE;
        this.color = color;
        this.age = 0; this.dur = duration || 500;
    }
    update(dt) { this.age += dt; }
    get alive() { return this.age < this.dur; }
    render(ctx, camX, camY) {
        const t = this.age / this.dur;
        const r = this.maxR * t;
        ctx.save();
        ctx.globalAlpha = 1 - t;
        ctx.beginPath();
        ctx.arc(this.x - camX, this.y - camY, r, 0, Math.PI * 2);
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = this.color + '33';
        ctx.fill();
        ctx.restore();
    }
}

// ===== MAIN GAME LOOP =====
let lastTime = 0;
function gameLoop(ts) {
    const dt = Math.min(ts - lastTime, 50); // cap dt at 50ms
    lastTime = ts;
    if (G && G.inGame) G.tick(dt);
    requestAnimationFrame(gameLoop);
}

// WASD camera pan (desktop)
function handleWASD() {
    const spd = CAM_SPEED * 4;
    if (keys['w'] || keys['arrowup'])    cam.targetOffY -= spd;
    if (keys['s'] || keys['arrowdown'])  cam.targetOffY += spd;
    if (keys['a'] || keys['arrowleft'])  cam.targetOffX -= spd;
    if (keys['d'] || keys['arrowright']) cam.targetOffX += spd;
    // Dampen target offset (it naturally returns to 0 if no keys pressed)
    if (!keys['w'] && !keys['arrowup']   && !keys['s'] && !keys['arrowdown'])
        cam.targetOffY *= 0.85;
    if (!keys['a'] && !keys['arrowleft'] && !keys['d'] && !keys['arrowright'])
        cam.targetOffX *= 0.85;
    // Clamp
    const MAX_OFF = 400;
    cam.targetOffX = Math.max(-MAX_OFF, Math.min(MAX_OFF, cam.targetOffX));
    cam.targetOffY = Math.max(-MAX_OFF, Math.min(MAX_OFF, cam.targetOffY));
}
