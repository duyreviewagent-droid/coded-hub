// ===== WORLD / MAP GENERATION =====
const MAP_W = 52, MAP_H = 52;

function generateMap(areaId, mapTypeId, playerLevel, seed) {
    const area = AREAS[areaId];
    const mapType = MAP_TYPES[mapTypeId];
    const rand = mkRand(seed || Date.now());
    const tiles = [];

    for (let y = 0; y < MAP_H; y++) {
        tiles[y] = [];
        for (let x = 0; x < MAP_W; x++) {
            tiles[y][x] = pickTile(areaId, x, y, rand);
        }
    }

    // Add border walls / boundary
    for (let x = 0; x < MAP_W; x++) { tiles[0][x] = T.WALL; tiles[MAP_H-1][x] = T.WALL; }
    for (let y = 0; y < MAP_H; y++) { tiles[y][0] = T.WALL; tiles[y][MAP_W-1] = T.WALL; }

    // Clear a spawn area for the player (center-bottom region)
    const spawnX = Math.floor(MAP_W / 2), spawnY = MAP_H - 6;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const tx = spawnX + dx, ty = spawnY + dy;
        if (ty > 0 && ty < MAP_H-1 && tx > 0 && tx < MAP_W-1) tiles[ty][tx] = T.PATH;
    }

    // Portal back to home (bottom-center)
    tiles[spawnY + 2][spawnX] = T.PORTAL;

    // Enemy spawn points (scattered, not near player spawn)
    const enemySpawns = [];
    for (let attempt = 0; attempt < 200 && enemySpawns.length < mapType.enemyCount; attempt++) {
        const ex = 2 + Math.floor(rand() * (MAP_W - 4));
        const ey = 2 + Math.floor(rand() * (MAP_H - 8));
        if (TILE_INFO[tiles[ey][ex]].solid) continue;
        const dist = Math.hypot(ex - spawnX, ey - spawnY);
        if (dist < 8) continue;
        enemySpawns.push({ x: ex * TILE_SIZE + TILE_SIZE/2, y: ey * TILE_SIZE + TILE_SIZE/2 });
    }

    return {
        tiles, W: MAP_W, H: MAP_H, areaId, mapTypeId,
        spawnX: spawnX * TILE_SIZE + TILE_SIZE/2,
        spawnY: spawnY * TILE_SIZE + TILE_SIZE/2,
        enemySpawns,
        playerLevel,
    };
}

function pickTile(areaId, x, y, rand) {
    const r = rand();
    switch (areaId) {
        case 'land':
            if (r < 0.62) return T.GRASS;
            if (r < 0.74) return T.DIRT;
            if (r < 0.80) return T.PATH;
            if (r < 0.88) return T.TREE;
            return T.ROCK;
        case 'sea':
            if (r < 0.55) return T.WATER;
            if (r < 0.65) return T.SHALLOW;
            if (r < 0.78) return T.SAND;
            if (r < 0.84) return T.ROCK;
            return T.GRASS;
        case 'air':
            if (r < 0.50) return T.CLOUD;
            if (r < 0.62) return T.VOID;
            if (r < 0.78) return T.STORM;
            if (r < 0.86) return T.CRYSTAL;
            return T.PATH;
        case 'lightning':
            if (r < 0.55) return T.LIGHTNING_FLOOR;
            if (r < 0.65) return T.LAVA;
            if (r < 0.78) return T.VOID;
            if (r < 0.86) return T.CRYSTAL;
            return T.STORM;
        default:
            return T.GRASS;
    }
}

function generateHomeMap() {
    const tiles = [];
    const cx = Math.floor(MAP_W / 2), cy = Math.floor(MAP_H / 2);

    for (let y = 0; y < MAP_H; y++) {
        tiles[y] = [];
        for (let x = 0; x < MAP_W; x++) {
            const r = Math.random();
            if (r < 0.70) tiles[y][x] = T.GRASS;
            else if (r < 0.80) tiles[y][x] = T.DIRT;
            else if (r < 0.88) tiles[y][x] = T.PATH;
            else tiles[y][x] = T.TREE;
        }
    }

    // Border
    for (let x = 0; x < MAP_W; x++) { tiles[0][x] = T.WALL; tiles[MAP_H-1][x] = T.WALL; }
    for (let y = 0; y < MAP_H; y++) { tiles[y][0] = T.WALL; tiles[y][MAP_W-1] = T.WALL; }

    // Cabin footprint (5×4 tiles around center)
    for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) {
        tiles[cy + dy][cx + dx] = T.WALL;
    }
    // Cabin interior
    for (let dy = -1; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) {
        tiles[cy + dy][cx + dx] = T.CABIN_FLOOR;
    }
    // Door
    tiles[cy + 2][cx] = T.DOOR;

    // Path from cabin to portal
    for (let py = cy + 3; py <= cy + 10; py++) tiles[py][cx] = T.PATH;

    // World portal
    tiles[cy + 11][cx] = T.PORTAL;

    // Decor trees around edges
    const rand = mkRand(12345);
    for (let attempt = 0; attempt < 150; attempt++) {
        const x = 1 + Math.floor(rand() * (MAP_W - 2));
        const y = 1 + Math.floor(rand() * (MAP_H - 2));
        const dist = Math.hypot(x - cx, y - cy);
        if (dist > 12 && tiles[y][x] === T.GRASS) tiles[y][x] = T.TREE;
    }

    return {
        tiles, W: MAP_W, H: MAP_H, areaId:'home', mapTypeId:'home',
        spawnX: cx * TILE_SIZE + TILE_SIZE/2,
        spawnY: (cy + 5) * TILE_SIZE + TILE_SIZE/2,
        enemySpawns: [],
        cabinCenter: { x: cx * TILE_SIZE + TILE_SIZE/2, y: cy * TILE_SIZE + TILE_SIZE/2 },
        portalPos: { x: cx * TILE_SIZE + TILE_SIZE/2, y: (cy + 11) * TILE_SIZE + TILE_SIZE/2 },
    };
}

// Tile solid check (world coords → tile coords)
function isSolid(map, wx, wy) {
    const tx = Math.floor(wx / TILE_SIZE), ty = Math.floor(wy / TILE_SIZE);
    if (tx < 0 || ty < 0 || tx >= map.W || ty >= map.H) return true;
    return TILE_INFO[map.tiles[ty][tx]].solid;
}

function isPortal(map, wx, wy) {
    const tx = Math.floor(wx / TILE_SIZE), ty = Math.floor(wy / TILE_SIZE);
    if (tx < 0 || ty < 0 || tx >= map.W || ty >= map.H) return false;
    return map.tiles[ty][tx] === T.PORTAL;
}

function isCabin(map, wx, wy) {
    const tx = Math.floor(wx / TILE_SIZE), ty = Math.floor(wy / TILE_SIZE);
    if (tx < 0 || ty < 0 || tx >= map.W || ty >= map.H) return false;
    return map.tiles[ty][tx] === T.CABIN_FLOOR || map.tiles[ty][tx] === T.DOOR;
}
