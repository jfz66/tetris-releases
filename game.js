// Cascade Koubi : version JavaScript, identique à la version Python (python/cascade_koubi.py).
//
// Ce fichier contient deux parties :
//  1. la logique du jeu (classe Game), sans aucun dessin, testable avec Node ;
//  2. l'affichage sur un <canvas> et le clavier, lancés seulement dans un navigateur.
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Réglages (mêmes valeurs que dans la version Python)
  // ---------------------------------------------------------------------------

  const COLS = 10, ROWS = 20;     // taille du plateau, en cases
  const CELL = 32;                // taille d'une case, en pixels
  const BOARD_PAD = 4;            // marge autour du plateau (pour la bordure)
  const AREA = ROWS * CELL + 48;  // zone carrée où le plateau peut tourner
  const PANEL_W = 190;            // largeur du panneau de droite
  const WIDTH = AREA + PANEL_W;
  const HEIGHT = AREA;

  // À chaque pièce posée, le plateau tourne de ce nombre de degrés.
  const ROTATION_PER_PIECE = 45;
  const ROTATION_SPEED = 240;     // vitesse de l'animation, en degrés par seconde

  // Répétition des touches gauche/droite/bas quand on les garde appuyées.
  const DAS_DELAY = 170;          // ms avant que la répétition commence
  const DAS_REPEAT = 50;          // ms entre deux répétitions

  const FONT = "'Trebuchet MS', Arial, sans-serif";

  // Couleurs (style « bonbons » pastel sur fond violet nuit)
  const BG = [27, 22, 64];
  const BOARD_BG = [18, 14, 46];
  const BORDER = [60, 47, 134];
  const PANEL_BG = [45, 38, 90];
  const TEXT = [246, 241, 255];
  const MUTED = [184, 172, 223];
  const ACCENT = [255, 143, 171];
  const ACCENT2 = [126, 232, 196];

  // Les 7 formes : cases occupées dans un carré de « size » x « size ».
  const SHAPES = {
    I: { color: [126, 200, 255], size: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
    O: { color: [255, 226, 122], size: 4, cells: [[1, 0], [2, 0], [1, 1], [2, 1]] },
    T: { color: [199, 155, 255], size: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
    S: { color: [126, 232, 196], size: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    Z: { color: [255, 143, 171], size: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
    J: { color: [143, 155, 255], size: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    L: { color: [255, 179, 122], size: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
  };
  const NORMAL_KINDS = Object.keys(SHAPES);

  // Pièce bonus : un rectangle plein de 2 x 3 cases, qui sort une fois sur 10 au hasard.
  const BONUS_KIND = 'B';
  SHAPES[BONUS_KIND] = {
    color: [255, 215, 90], size: 3,
    cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]],
  };
  const BONUS_CHANCE = 0.10;
  const BONUS_MESSAGE_MS = 1500;   // durée d'affichage du message « BONUS ! »

  // Couleurs possibles pour les pièces : chaque nouvelle pièce en tire une au hasard,
  // jamais la même que la pièce d'avant.
  const PIECE_COLORS = [
    [126, 200, 255], [255, 226, 122], [199, 155, 255], [126, 232, 196],
    [255, 143, 171], [143, 155, 255], [255, 179, 122], [255, 122, 122],
    [170, 240, 120], [120, 230, 240], [255, 160, 230], [240, 240, 240],
  ];

  const LINE_POINTS = [0, 100, 300, 500, 800];   // points pour 0, 1, 2, 3 ou 4 lignes

  // Petits décalages essayés quand une rotation est bloquée par un mur.
  const KICKS = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]];

  const sameColor = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  const randomChoice = (list) => list[Math.floor(Math.random() * list.length)];

  // ---------------------------------------------------------------------------
  // Logique du jeu (aucun dessin ici)
  // ---------------------------------------------------------------------------

  class Piece {
    constructor(kind, color) {
      const shape = SHAPES[kind];
      this.kind = kind;
      this.color = color;
      this.size = shape.size;
      this.cells = shape.cells.map(([x, y]) => [x, y]);
      this.x = Math.floor((COLS - this.size) / 2);
      this.y = kind === 'I' ? -1 : 0;
    }

    // Cases après un quart de tour (1 = horaire, -1 = anti-horaire).
    rotatedCells(direction) {
      const n = this.size - 1;
      if (direction > 0) return this.cells.map(([x, y]) => [n - y, x]);
      return this.cells.map(([x, y]) => [y, n - x]);
    }
  }

  class Game {
    // storage : objet avec getItem/setItem (localStorage) pour garder le record.
    constructor(storage) {
      this.storage = storage || null;
      this.best = this.loadBest();
      this.reset();
      this.state = 'menu';   // menu | playing | paused | over
    }

    loadBest() {
      try {
        const n = parseInt(this.storage && this.storage.getItem('cascade-koubi-best'), 10);
        return Number.isFinite(n) && n > 0 ? n : 0;
      } catch (e) { return 0; }
    }

    saveBest() {
      try { this.storage && this.storage.setItem('cascade-koubi-best', String(this.best)); } catch (e) { /* tant pis */ }
    }

    reset() {
      this.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
      this.bag = [];
      this.score = 0;
      this.lines = 0;
      this.level = 1;
      this.fallTimer = 0;
      this.flashRows = [];
      this.flashTimer = 0;
      this.bonusTimer = 0;
      this.piecesPlaced = 0;
      this.newRecord = false;
      this.nextKind = this.drawKind();
      this.nextColor = randomChoice(PIECE_COLORS);
      this.piece = null;
      this.spawn();
    }

    start() {
      this.reset();
      this.state = 'playing';
    }

    // Une fois sur 10, la pièce bonus. Sinon, tirage par sac de 7 :
    // chaque forme normale sort une fois par série.
    drawKind() {
      if (Math.random() < BONUS_CHANCE) return BONUS_KIND;
      if (this.bag.length === 0) {
        this.bag = NORMAL_KINDS.slice();
        for (let i = this.bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
        }
      }
      return this.bag.pop();
    }

    // Une couleur au hasard, différente de la précédente.
    drawColor(previous) {
      return randomChoice(PIECE_COLORS.filter((c) => !sameColor(c, previous)));
    }

    spawn() {
      this.piece = new Piece(this.nextKind, this.nextColor);
      this.nextKind = this.drawKind();
      this.nextColor = this.drawColor(this.nextColor);
      if (this.piece.kind === BONUS_KIND) this.bonusTimer = BONUS_MESSAGE_MS;
      if (this.collides(this.piece)) this.gameOver();
    }

    collides(piece, dx = 0, dy = 0, cells = null) {
      for (const [cx, cy] of cells || piece.cells) {
        const x = piece.x + cx + dx;
        const y = piece.y + cy + dy;
        if (x < 0 || x >= COLS || y >= ROWS) return true;
        if (y >= 0 && this.grid[y][x]) return true;
      }
      return false;
    }

    move(dx) {
      if (!this.collides(this.piece, dx, 0)) this.piece.x += dx;
    }

    rotate(direction) {
      if (this.piece.kind === 'O') return;
      const cells = this.piece.rotatedCells(direction);
      for (const [kx, ky] of KICKS) {
        if (!this.collides(this.piece, kx, ky, cells)) {
          this.piece.cells = cells;
          this.piece.x += kx;
          this.piece.y += ky;
          return;
        }
      }
    }

    softDrop() {
      if (!this.collides(this.piece, 0, 1)) {
        this.piece.y += 1;
        this.score += 1;
      } else {
        this.lock();
      }
      this.fallTimer = 0;
    }

    hardDrop() {
      const distance = this.dropDistance();
      this.piece.y += distance;
      this.score += distance * 2;
      this.lock();
      this.fallTimer = 0;
    }

    dropDistance() {
      let d = 0;
      while (!this.collides(this.piece, 0, d + 1)) d++;
      return d;
    }

    lock() {
      for (const [cx, cy] of this.piece.cells) {
        const y = this.piece.y + cy;
        if (y < 0) {   // la pièce dépasse en haut : perdu
          this.gameOver();
          return;
        }
        this.grid[y][this.piece.x + cx] = this.piece.color;
      }
      this.piecesPlaced += 1;
      this.clearLines();
      if (this.state === 'playing') this.spawn();
    }

    clearLines() {
      const full = [];
      for (let y = 0; y < ROWS; y++) if (this.grid[y].every(Boolean)) full.push(y);
      if (!full.length) return;
      for (const y of full) {
        this.grid.splice(y, 1);
        this.grid.unshift(Array(COLS).fill(null));
      }
      this.lines += full.length;
      this.score += LINE_POINTS[full.length] * this.level;
      this.level = 1 + Math.floor(this.lines / 10);
      this.flashRows = full;
      this.flashTimer = 180;
    }

    // Temps entre deux descentes : plus court à chaque niveau.
    gravityMs() {
      return Math.max(70, Math.floor(800 * Math.pow(0.85, this.level - 1)));
    }

    // Angle visé pour le plateau : 45° de plus à chaque pièce posée.
    boardAngle() {
      return this.piecesPlaced * ROTATION_PER_PIECE;
    }

    update(dt) {
      if (this.flashTimer > 0) this.flashTimer -= dt;
      if (this.bonusTimer > 0 && this.state === 'playing') this.bonusTimer -= dt;
      if (this.state !== 'playing') return;
      this.fallTimer += dt;
      if (this.fallTimer >= this.gravityMs()) {
        this.fallTimer = 0;
        if (!this.collides(this.piece, 0, 1)) this.piece.y += 1;
        else this.lock();
      }
    }

    gameOver() {
      this.state = 'over';
      if (this.score > this.best) {
        this.best = this.score;
        this.newRecord = true;
        this.saveBest();
      }
    }
  }

  const api = { Game, Piece, SHAPES, COLS, ROWS, BONUS_KIND, BONUS_MESSAGE_MS, PIECE_COLORS, LINE_POINTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  // ---------------------------------------------------------------------------
  // Dessin (canvas)
  // ---------------------------------------------------------------------------

  const rgb = (c, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
  const shade = (c, amount) => c.map((v) => Math.max(0, Math.min(255, v + amount)));

  function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Bordure dessinée vers l'intérieur du rectangle, comme pygame.draw.rect(width=...).
  function strokeInside(ctx, x, y, w, h, r, lineWidth, color) {
    const half = lineWidth / 2;
    roundRectPath(ctx, x + half, y + half, w - lineWidth, h - lineWidth, Math.max(0, r - half));
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  // Un bloc « bonbon » : arrondi, bordé, avec un reflet.
  function drawBlock(ctx, x, y, size, color, alpha = 1) {
    const pad = Math.max(1, Math.floor(size / 16));
    const s = size - pad * 2;
    const radius = Math.floor(size / 4);
    ctx.save();
    ctx.globalAlpha = alpha;
    roundRectPath(ctx, x + pad, y + pad, s, s, radius);
    ctx.fillStyle = rgb(color);
    ctx.fill();
    strokeInside(ctx, x + pad, y + pad, s, s, radius, Math.max(1, Math.floor(size / 14)), rgb(shade(color, -55)));
    roundRectPath(ctx, x + Math.floor(size * 0.22), y + Math.floor(size * 0.18),
      Math.floor(size * 0.38), Math.floor(size * 0.18), Math.floor(size / 10));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fill();
    ctx.restore();
  }

  const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

  // Deux mises en page, avec le même dessin :
  //  - « large » (ordinateur) : plateau à gauche, panneau à droite, comme dans la version Python ;
  //  - « haute » (téléphone, écran en hauteur) : panneau en bande en haut, plateau dessous
  //    qui occupe tout le reste de l'écran.
  const STRIP_H = 96;   // hauteur de la bande du haut en mise en page haute

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.dpr = Math.max(1, window.devicePixelRatio || 1);
      this.ctx = canvas.getContext('2d');
      // Le plateau est dessiné à part, puis tourné et posé au centre de la zone de jeu.
      this.boardSize = [COLS * CELL + BOARD_PAD * 2, ROWS * CELL + BOARD_PAD * 2];
      this.boardCanvas = document.createElement('canvas');
      this.boardCanvas.width = this.boardSize[0] * this.dpr;
      this.boardCanvas.height = this.boardSize[1] * this.dpr;
      this.bctx = this.boardCanvas.getContext('2d');
      this.bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.angle = 0;   // angle affiché, qui rattrape doucement l'angle visé
      this.layout = null;
      this.setLayout(false, AREA);
    }

    // tall : mise en page haute ; height : hauteur logique du canvas en mise en page haute.
    setLayout(tall, height) {
      const L = tall
        ? { tall: true, W: AREA, H: height, area: { x: 0, y: STRIP_H, w: AREA, h: height - STRIP_H } }
        : { tall: false, W: WIDTH, H: HEIGHT, area: { x: 0, y: 0, w: AREA, h: AREA } };
      const old = this.layout;
      if (old && old.tall === L.tall && old.W === L.W && old.H === L.H) return;
      this.layout = L;
      this.canvas.width = Math.round(L.W * this.dpr);
      this.canvas.height = Math.round(L.H * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    // maxW : si le texte est plus large, on réduit la police jusqu'à ce qu'il tienne.
    text(txt, size, bold, color, x, y, center = false, maxW = 0) {
      const ctx = this.ctx;
      const font = (sz) => `${bold ? 'bold ' : ''}${sz}px ${FONT}`;
      ctx.font = font(size);
      if (maxW) {
        while (size > 9 && ctx.measureText(txt).width > maxW) { size -= 1; ctx.font = font(size); }
      }
      ctx.fillStyle = rgb(color);
      ctx.textAlign = center ? 'center' : 'left';
      ctx.textBaseline = center ? 'middle' : 'top';
      ctx.fillText(txt, x, y);
    }

    updateAngle(game, dt) {
      const target = game.boardAngle();
      if (target < this.angle) {
        // Nouvelle partie : on repart du même angle modulo un tour, sans tout dérouler.
        this.angle = ((this.angle % 360) + 360) % 360;
        if (target < this.angle) this.angle -= 360;
      }
      // Si on pose des pièces très vite, l'animation accélère pour rattraper son retard.
      const speed = Math.max(ROTATION_SPEED, Math.abs(target - this.angle) * 6);
      const step = speed * dt / 1000;
      if (Math.abs(target - this.angle) <= step) this.angle = target;
      else this.angle += target > this.angle ? step : -step;
    }

    draw(game, dt) {
      this.updateAngle(game, dt);
      const ctx = this.ctx;
      const L = this.layout;
      ctx.fillStyle = rgb(BG);
      ctx.fillRect(0, 0, L.W, L.H);
      this.drawBoard(game);
      this.blitRotatedBoard();
      if (L.tall) this.drawStrip(game); else this.drawPanel(game);
      if (game.bonusTimer > 0 && game.state === 'playing') this.drawBonusMessage(game);
      if (game.state !== 'playing') this.drawOverlay(game);
    }

    drawBoard(game) {
      const c = this.bctx;
      const [bw, bh] = this.boardSize;
      c.clearRect(0, 0, bw, bh);
      roundRectPath(c, BOARD_PAD, BOARD_PAD, COLS * CELL, ROWS * CELL, 12);
      c.fillStyle = rgb(BOARD_BG);
      c.fill();
      strokeInside(c, BOARD_PAD - 3, BOARD_PAD - 3, COLS * CELL + 6, ROWS * CELL + 6, 14, 3, rgb(BORDER));

      // Petits points pour repérer la grille.
      c.fillStyle = 'rgb(38, 33, 70)';
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          c.beginPath();
          c.arc(BOARD_PAD + x * CELL + CELL / 2, BOARD_PAD + y * CELL + CELL / 2, 2, 0, Math.PI * 2);
          c.fill();
        }
      }

      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (game.grid[y][x]) drawBlock(c, BOARD_PAD + x * CELL, BOARD_PAD + y * CELL, CELL, game.grid[y][x]);
        }
      }

      if (game.piece && (game.state === 'playing' || game.state === 'paused')) {
        const p = game.piece;
        const ghostY = p.y + game.dropDistance();
        for (const [cx, cy] of p.cells) {
          if (ghostY + cy >= 0) {
            drawBlock(c, BOARD_PAD + (p.x + cx) * CELL, BOARD_PAD + (ghostY + cy) * CELL, CELL, p.color, 60 / 255);
          }
        }
        for (const [cx, cy] of p.cells) {
          if (p.y + cy >= 0) {
            drawBlock(c, BOARD_PAD + (p.x + cx) * CELL, BOARD_PAD + (p.y + cy) * CELL, CELL, p.color);
          }
        }
      }

      if (game.flashTimer > 0) {
        c.fillStyle = 'rgba(255, 255, 255, ' + (90 / 255) + ')';
        for (const y of game.flashRows) c.fillRect(BOARD_PAD, BOARD_PAD + y * CELL, COLS * CELL, CELL);
      }
    }

    // Tourne le plateau (sens des aiguilles d'une montre) et le centre dans la zone de jeu.
    blitRotatedBoard() {
      const ctx = this.ctx;
      const a = this.layout.area;
      const rad = this.angle * Math.PI / 180;
      const [w, h] = this.boardSize;
      const boxW = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
      const boxH = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
      const zoom = Math.min(1, (a.w - 16) / boxW, (a.h - 16) / boxH);
      ctx.save();
      ctx.translate(a.x + a.w / 2, a.y + a.h / 2);
      ctx.rotate(rad);
      ctx.scale(zoom, zoom);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.boardCanvas, -w / 2, -h / 2, w, h);
      ctx.restore();
    }

    // Dessine les 5 cases d'information. rects : un rectangle par case, dans l'ordre
    // SCORE, NIVEAU, LIGNES, RECORD, SUIVANT. compact : textes plus petits (bande du haut).
    drawInfoBoxes(game, rects, compact) {
      const ctx = this.ctx;
      const labelSize = compact ? 14 : 16;
      const valueSize = compact ? 24 : 26;
      const stats = [['SCORE', game.score], ['NIVEAU', game.level], ['LIGNES', game.lines], ['RECORD', game.best]];
      stats.forEach(([label, value], i) => {
        const r = rects[i];
        roundRectPath(ctx, r.x, r.y, r.w, r.h, 10);
        ctx.fillStyle = rgb(PANEL_BG);
        ctx.fill();
        this.text(label, labelSize, false, MUTED, r.x + 10, r.y + 6, false, r.w - 16);
        this.text(fmt(value), valueSize, true, TEXT, r.x + 10, r.y + (compact ? 28 : 26), false, r.w - 16);
      });

      const r = rects[4];
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 10);
      ctx.fillStyle = rgb(PANEL_BG);
      ctx.fill();
      const nextLabel = compact ? 12 : labelSize;   // plus petit en bande du haut, pour que « BONUS » tienne
      this.text('SUIVANT', nextLabel, false, MUTED, r.x + (compact ? 8 : 10), r.y + (compact ? 7 : 6));
      if (game.nextKind === BONUS_KIND) {
        this.text('BONUS', nextLabel, false, SHAPES[BONUS_KIND].color, r.x + r.w - (compact ? 46 : 68), r.y + (compact ? 7 : 6));
      }
      const shape = SHAPES[game.nextKind];
      const size = compact ? 16 : 22;
      const xs = shape.cells.map((cell) => cell[0]);
      const ys = shape.cells.map((cell) => cell[1]);
      const sw = (Math.max(...xs) - Math.min(...xs) + 1) * size;
      const sh = (Math.max(...ys) - Math.min(...ys) + 1) * size;
      const top = r.y + (compact ? 26 : 30), room = r.h - (compact ? 30 : 35);
      const ox = (r.x + Math.floor(r.w / 2)) - Math.floor(sw / 2) - Math.min(...xs) * size;
      const oy = top + Math.floor((room - sh) / 2) - Math.min(...ys) * size;
      for (const [cx, cy] of shape.cells) drawBlock(ctx, ox + cx * size, oy + cy * size, size, game.nextColor);
    }

    // Panneau de droite (mise en page large), identique à la version Python.
    drawPanel(game) {
      const x = AREA;
      const w = PANEL_W - 24;
      this.text('Cascade', 26, true, ACCENT2, x, 24);
      this.text('Koubi', 26, true, ACCENT, x, 54);
      const rects = [0, 1, 2, 3].map((i) => ({ x, y: 104 + i * 70, w, h: 60 }));
      rects.push({ x, y: 104 + 4 * 70, w, h: 110 });
      this.drawInfoBoxes(game, rects, false);

      const helpLines = ['← → déplacer', '↑ / X  tourner', 'Z  tourner (inverse)',
        '↓  descendre', 'Espace  chute', 'P  pause'];
      let y = 104 + 4 * 70 + 110 + 16;
      for (const line of helpLines) {
        this.text(line, 16, false, MUTED, x, y);
        y += 20;
      }
    }

    // Bande du haut (mise en page haute) : mêmes informations, sur une seule ligne.
    drawStrip(game) {
      const gap = 8, margin = 10, boxW = (AREA - margin * 2 - gap * 4) / 5;
      const rects = [0, 1, 2, 3, 4].map((i) => ({
        x: margin + i * (boxW + gap), y: 10, w: boxW, h: STRIP_H - 20,
      }));
      this.drawInfoBoxes(game, rects, true);
    }

    // « BONUS ! » en haut de la zone de jeu, qui grossit puis s'efface.
    drawBonusMessage(game) {
      const ctx = this.ctx;
      const a = this.layout.area;
      const progress = 1 - game.bonusTimer / BONUS_MESSAGE_MS;   // de 0 à 1
      const scale = 1 + 0.4 * Math.min(1, progress * 4);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, (1 - progress) * 3));
      ctx.translate(a.x + a.w / 2, a.y + 70);
      ctx.scale(scale, scale);
      this.text('BONUS !', 40, true, SHAPES[BONUS_KIND].color, 0, 0, true);
      ctx.restore();
    }

    drawOverlay(game) {
      const ctx = this.ctx;
      const a = this.layout.area;
      // Le voile et les textes restent droits, même quand le plateau est tourné.
      ctx.fillStyle = 'rgba(18, 14, 46, ' + (200 / 255) + ')';
      ctx.fillRect(a.x, a.y, a.w, a.h);
      const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
      if (game.state === 'menu') {
        this.text('Cascade Koubi', 40, true, ACCENT, cx, cy - 40, true);
        this.text('Entrée pour jouer', 26, true, TEXT, cx, cy + 20, true);
        if (this.layout.tall) this.text('ou touche l\'écran', 16, false, MUTED, cx, cy + 60, true);
      } else if (game.state === 'paused') {
        this.text('Pause', 40, true, ACCENT, cx, cy - 20, true);
        this.text('P pour reprendre', 16, false, MUTED, cx, cy + 25, true);
      } else if (game.state === 'over') {
        this.text('Partie terminée', 40, true, ACCENT, cx, cy - 60, true);
        this.text('Score : ' + fmt(game.score), 26, true, TEXT, cx, cy - 10, true);
        if (game.newRecord) this.text('Nouveau record !', 26, true, ACCENT2, cx, cy + 25, true);
        this.text('Entrée pour rejouer', 16, false, MUTED, cx, cy + 65, true);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Boucle principale, clavier et boutons tactiles
  // ---------------------------------------------------------------------------

  function main() {
    const canvas = document.getElementById('game');
    let storage = null;
    try { storage = window.localStorage; } catch (e) { /* navigation privée */ }
    const game = new Game(storage);
    const renderer = new Renderer(canvas);

    // Choisit la mise en page selon la forme de la fenêtre, et la refait quand elle change.
    const nav = document.querySelector('.touch');
    function applyLayout() {
      const w = window.innerWidth, h = window.innerHeight;
      const tall = w < h * 0.9;
      if (tall) {
        const navH = nav ? nav.offsetHeight : 0;
        // Hauteur logique : tout l'écran disponible sous les boutons, entre un carré et 2 carrés.
        const logical = Math.round(AREA * (h - navH) / w);
        renderer.setLayout(true, Math.max(AREA * 0.9, Math.min(AREA * 2, logical)));
        canvas.style.width = '100vw';
      } else {
        renderer.setLayout(false, 0);
        canvas.style.width = '';
      }
      document.body.classList.toggle('tall', tall);
    }
    applyLayout();
    window.addEventListener('resize', applyLayout);
    window.addEventListener('orientationchange', () => setTimeout(applyLayout, 150));

    // Touche maintenue -> temps restant avant la prochaine répétition.
    const held = {};
    const REPEAT_KEYS = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 0 };

    function repeatAction(key) {
      if (key === 'ArrowDown') game.softDrop();
      else game.move(REPEAT_KEYS[key]);
    }

    function togglePause() {
      if (game.state === 'playing') {
        game.state = 'paused';
        for (const k in held) delete held[k];
      } else if (game.state === 'paused') {
        game.state = 'playing';
      }
    }

    document.addEventListener('keydown', (e) => {
      const key = e.key;
      const lower = key.length === 1 ? key.toLowerCase() : key;
      const handled = key in REPEAT_KEYS || ['ArrowUp', ' ', 'Enter', 'Escape'].includes(key) ||
        ['x', 'z', 'w', 'p'].includes(lower);
      if (handled) e.preventDefault();
      if (e.repeat) return;   // la répétition est gérée par le jeu, comme dans la version Python

      if (lower === 'p' || key === 'Escape') {
        togglePause();
      } else if (key === 'Enter' && (game.state === 'menu' || game.state === 'over')) {
        game.start();
      } else if (game.state === 'playing') {
        if (key in REPEAT_KEYS) {
          repeatAction(key);
          held[key] = DAS_DELAY;
        } else if (key === 'ArrowUp' || lower === 'x') {
          game.rotate(1);
        } else if (lower === 'z' || lower === 'w') {   // W pour les claviers AZERTY
          game.rotate(-1);
        } else if (key === ' ') {
          game.hardDrop();
        }
      }
    });

    document.addEventListener('keyup', (e) => { delete held[e.key]; });
    window.addEventListener('blur', () => {
      for (const k in held) delete held[k];
      if (game.state === 'playing') togglePause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && game.state === 'playing') togglePause();
    });

    // Boutons tactiles (téléphone) : mêmes actions que le clavier.
    document.querySelectorAll('[data-key]').forEach((btn) => {
      const key = btn.dataset.key;
      let timer = null;
      const stop = () => { clearTimeout(timer); clearInterval(timer); timer = null; };
      const press = () => {
        if (game.state === 'menu' || game.state === 'over') { game.start(); return; }
        if (game.state === 'paused') { togglePause(); return; }
        if (key in REPEAT_KEYS) repeatAction(key);
        else if (key === 'ArrowUp') game.rotate(1);
        else if (key === ' ') game.hardDrop();
        else if (key === 'p') togglePause();
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        press();
        if (key in REPEAT_KEYS && game.state === 'playing') {
          timer = setTimeout(() => { timer = setInterval(() => { if (game.state === 'playing') repeatAction(key); }, DAS_REPEAT); }, DAS_DELAY);
        }
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => btn.addEventListener(ev, stop));
    });
    canvas.addEventListener('pointerdown', () => {
      if (game.state === 'menu' || game.state === 'over') game.start();
      else if (game.state === 'paused') togglePause();
    });

    let last = performance.now();
    function frame(now) {
      const dt = Math.max(0, Math.min(now - last, 100));   // jamais négatif, et pas de grand saut si l'onglet était en veille
      last = now;
      if (game.state === 'playing') {
        for (const key of Object.keys(held)) {
          held[key] -= dt;
          while (held[key] !== undefined && held[key] <= 0 && game.state === 'playing') {
            repeatAction(key);
            held[key] += DAS_REPEAT;
          }
        }
      }
      game.update(dt);
      renderer.draw(game, dt);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    // Petit accès pour les tests automatiques.
    window.__koubi = { game, renderer };
  }

  main();
})();
