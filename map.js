// map.js — Tile map definition for Ashworth Mansion
// 
// Tile types:
// 0 = floor (walkable)
// 1 = wall
// 2 = door (walkable, visual marker)
// 3 = furniture (not walkable, decorative)
// 4 = body (the crime scene, not walkable)
// 5 = garden floor (walkable, outdoor)
// 6 = garden plant (not walkable)
// 7 = hallway floor (walkable)
//
// Map is 60 x 45 tiles

const TILE_SIZE = 16;
const MAP_WIDTH = 60;
const MAP_HEIGHT = 45;

// Room boundaries (for labeling and agent placement)
const ROOM_BOUNDS = {
  entrance:       { x: 25, y: 0,  w: 10, h: 6 },
  hallway_north:  { x: 10, y: 6,  w: 40, h: 3 },
  kitchen:        { x: 0,  y: 6,  w: 10, h: 10 },
  dining_room:    { x: 10, y: 9,  w: 12, h: 10 },
  grand_hall:     { x: 22, y: 9,  w: 16, h: 12 },
  study:          { x: 38, y: 9,  w: 12, h: 10 },
  library:        { x: 50, y: 6,  w: 10, h: 10 },
  hallway_south:  { x: 10, y: 21, w: 40, h: 3 },
  gallery:        { x: 0,  y: 21, w: 10, h: 12 },
  conservatory:   { x: 10, y: 24, w: 12, h: 10 },
  garden:         { x: 38, y: 24, w: 22, h: 12 },
};

// Agent positions (tile coordinates)
const AGENT_POSITIONS = {
  blackwood:     { x: 5,  y: 11, facing: 'down' },   // Kitchen
  graves:        { x: 16, y: 14, facing: 'down' },   // Dining Room
  lady_ashworth: { x: 44, y: 14, facing: 'left' },   // Study
  hartley:       { x: 55, y: 11, facing: 'down' },   // Library
  victoria:      { x: 5,  y: 27, facing: 'right' },  // Gallery
  finch:         { x: 16, y: 29, facing: 'down' },   // Conservatory
};

// Player spawn area (entrance hall)
const SPAWN_AREA = { x: 27, y: 2, w: 6, h: 3 };

// Generate the map array procedurally
function generateMap() {
  // Start with all walls
  const map = Array.from({ length: MAP_HEIGHT }, () => Array(MAP_WIDTH).fill(1));

  // Carve out rooms
  function carveRoom(rx, ry, rw, rh, tileType = 0) {
    for (let y = ry + 1; y < ry + rh - 1; y++) {
      for (let x = rx + 1; x < rx + rw - 1; x++) {
        if (y >= 0 && y < MAP_HEIGHT && x >= 0 && x < MAP_WIDTH) {
          map[y][x] = tileType;
        }
      }
    }
  }

  // Carve all rooms
  carveRoom(25, 0, 10, 6);       // Entrance
  carveRoom(22, 9, 16, 12);      // Grand Hall (large)
  carveRoom(0, 6, 10, 10);       // Kitchen
  carveRoom(10, 9, 12, 10);      // Dining Room
  carveRoom(38, 9, 12, 10);      // Study
  carveRoom(50, 6, 10, 10);      // Library
  carveRoom(0, 21, 10, 12);      // Gallery
  carveRoom(10, 24, 12, 10);     // Conservatory
  carveRoom(38, 24, 22, 12, 5);  // Garden (outdoor tiles)

  // Carve hallways
  // North hallway connecting kitchen, dining, grand hall, study, library
  for (let x = 1; x < 59; x++) {
    for (let y = 7; y < 9; y++) {
      if (x >= 0 && x < MAP_WIDTH) map[y][x] = 7;
    }
  }

  // South hallway
  for (let x = 1; x < 59; x++) {
    for (let y = 22; y < 24; y++) {
      if (x >= 0 && x < MAP_WIDTH) map[y][x] = 7;
    }
  }

  // Vertical connectors
  // Entrance to north hallway
  for (let y = 5; y < 8; y++) { map[y][29] = 7; map[y][30] = 7; }

  // North hallway to rooms (doors)
  // Kitchen door
  map[8][5] = 2; map[9][5] = 0;
  // Dining room door
  map[9][15] = 2; map[8][15] = 7;
  // Grand hall north doors
  map[9][28] = 2; map[9][31] = 2;
  // Study door
  map[9][43] = 2; map[8][43] = 7;
  // Library door
  map[8][55] = 2; map[9][55] = 0;

  // Grand hall to south hallway
  map[20][28] = 2; map[21][28] = 7; map[20][31] = 2; map[21][31] = 7;

  // South hallway to rooms
  // Gallery door
  map[22][5] = 2; map[21][5] = 7;
  // Conservatory door
  map[24][15] = 2; map[23][15] = 7;
  // Garden entrance
  map[24][45] = 2; map[23][45] = 7;
  map[24][50] = 2; map[23][50] = 7;

  // Add some connecting paths
  // Kitchen to north hallway
  for (let y = 7; y <= 9; y++) map[y][5] = map[y][5] === 1 ? 7 : map[y][5];
  // Library to north hallway  
  for (let y = 7; y <= 9; y++) map[y][55] = map[y][55] === 1 ? 7 : map[y][55];

  // Add body marker in center of grand hall
  map[15][29] = 4;
  map[15][30] = 4;

  // Add some furniture (decorative, non-walkable)
  // Dining table
  for (let x = 13; x <= 18; x++) { map[12][x] = 3; map[13][x] = 3; }
  // Study desk
  map[13][42] = 3; map[13][43] = 3;
  // Kitchen counter
  for (let x = 2; x <= 7; x++) map[9][x] = 3;
  // Library shelves
  map[9][52] = 3; map[9][53] = 3; map[9][57] = 3; map[9][58] = 3;
  // Gallery easel
  map[25][3] = 3;
  // Garden plants
  map[28][42] = 6; map[28][45] = 6; map[28][48] = 6; map[28][52] = 6; map[28][55] = 6;
  map[31][43] = 6; map[31][47] = 6; map[31][50] = 6; map[31][54] = 6;
  map[33][42] = 6; map[33][46] = 6; map[33][49] = 6; map[33][53] = 6;

  return map;
}

// Get room name at a given tile position
function getRoomAt(x, y) {
  for (const [roomId, bounds] of Object.entries(ROOM_BOUNDS)) {
    if (x >= bounds.x && x < bounds.x + bounds.w && y >= bounds.y && y < bounds.y + bounds.h) {
      return roomId;
    }
  }
  return null;
}

module.exports = {
  TILE_SIZE,
  MAP_WIDTH,
  MAP_HEIGHT,
  ROOM_BOUNDS,
  AGENT_POSITIONS,
  SPAWN_AREA,
  generateMap,
  getRoomAt,
};