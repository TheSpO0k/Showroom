/**
 * ============================================================================
 * NOCHE DE LUZ — MOTOR PROCEDURAL CANVAS 2D (script.js)
 * ============================================================================
 * Toda la escena se dibuja por código en un único <canvas> fullscreen fijo.
 * Sin etiquetas <img>, sin background-image, sin videos ni cargas externas.
 *
 * Arquitectura:
 *  1. Utilidades (PRNG determinista, easing, curvas, cámara responsive).
 *  2. QualityProfile          -> Adapta resolución offscreen y partículas (móvil/PC).
 *  3. OffscreenSceneCache     -> Capas cacheadas (cielo, colinas/ciudad, establo,
 *                                interior piedra/ventana, María/pesebre) +
 *                                versiones desenfocadas a baja resolución (DoF).
 *  4. SpriteAtlas             -> Sprites radiales cacheados (cero gradientes por frame).
 *  5. BethlehemStar           -> Único objeto Estrella guía conectado a todo el relato
 *                                (cielo -> haz sobre establo -> ventana -> fugaz -> bloom).
 *  6. ParticleSystem          -> Nieve con física de viento (todas las fases),
 *                                polvo dorado ascendente, motas en el haz y chispas.
 *  7. AmbientSoundSynth       -> Destellos sonoros opcionales con Web Audio API.
 *  8. ShowroomEngine          -> Reloj normalizado (0→1), cámara continua y scroll.
 * ============================================================================
 */

'use strict';

/* ============================================================================
   1. CONSTANTES, PALETA Y UTILIDADES MATEMÁTICAS
   ============================================================================ */
const WORLD_W = 1600;
const WORLD_H = 900;

const PALETTE = {
  nightDeep: '#050a18',
  nightAbyss: '#030612',
  nightMid: '#0b1a33',
  nightHorizon: '#1a2742',
  goldBright: '#fff8e6',
  goldWarm: '#ffcf70',
  goldAmber: '#ff9e3d',
  goldDeep: '#a65e1a',
  snowCool: '232, 243, 255',
  snowWarm: '255, 224, 162',
};

// Duración total del viaje automático en segundos (si no se acelera con scroll)
const AUTO_DURATION_SEC = 21.5;

// Hitos normalizados del timeline (0.00 a 1.00)
const TIMELINE = {
  zoomOutEnd: 0.16,       // Fase 0 -> Fase 1 (cielo baja y revela establo)
  exteriorHoldEnd: 0.44,  // Fase 1 plena (establo, colinas, haz de estrella)
  portalStart: 0.40,      // Comienza push-in hacia el arco iluminado del pesebre
  portalPeak: 0.505,      // Pico de bloom dorado al entrar al establo
  portalEnd: 0.57,        // Llegada nítida al interior (María y el pesebre)
  interiorEnd: 0.77,      // Fase 2 interior plena
  skyExitStart: 0.76,     // Transición suave hacia el cielo nocturno / ventana
  skyExitEnd: 0.85,       // Cielo despejado listo para desprender la estrella
  starLaunch: 0.85,       // Inicio del vuelo de la estrella fugaz
  starBurst: 0.93,        // Impacto en el centro y estallido dorado radial
  finaleReady: 0.955,     // Overlay "¡Feliz Navidad!" + "Volver a ver"
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

function bell(x, center, halfWidth) {
  const d = Math.abs(x - center) / halfWidth;
  if (d >= 1) return 0;
  const inv = 1 - d;
  return inv * inv * (3 - 2 * inv);
}

/** Generador pseudoaleatorio determinista (evita parpadeos entre redibujados) */
function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(width, height) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

/* ============================================================================
   2. PERFIL DE CALIDAD RESPONSIVE (Optimización móvil y escritorio)
   ============================================================================ */
function buildQualityProfile() {
  const vw = window.innerWidth;
  const cores = navigator.hardwareConcurrency || 4;
  const isMobile = vw < 768 || cores <= 4;

  return {
    isMobile,
    maxDpr: isMobile ? 1.5 : 2,
    offscreenScale: isMobile ? 0.62 : 0.95,
    blurScale: isMobile ? 0.16 : 0.22,
    starCount: isMobile ? 96 : 185,
    snowCount: isMobile ? 68 : 138,
    emberCount: isMobile ? 36 : 72,
    dustCount: isMobile ? 22 : 44,
    burstCount: isMobile ? 84 : 150,
    bokehCount: isMobile ? 10 : 18,
  };
}

/* ============================================================================
   3. ATLAS DE SPRITES RADIALES (Evita crear gradientes en bucles de 60fps)
   ============================================================================ */
function createGlowSprite(size, stops) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    g.addColorStop(offset, color);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function buildSpriteAtlas() {
  return {
    starGold: createGlowSprite(128, [
      [0, 'rgba(255, 255, 255, 1)'],
      [0.16, 'rgba(255, 248, 224, 0.92)'],
      [0.38, 'rgba(255, 207, 112, 0.48)'],
      [0.7, 'rgba(255, 158, 61, 0.12)'],
      [1, 'rgba(255, 158, 61, 0)'],
    ]),
    warmEmber: createGlowSprite(64, [
      [0, 'rgba(255, 252, 236, 1)'],
      [0.3, 'rgba(255, 207, 112, 0.72)'],
      [0.68, 'rgba(255, 158, 61, 0.18)'],
      [1, 'rgba(255, 158, 61, 0)'],
    ]),
    snowCool: createGlowSprite(48, [
      [0, 'rgba(248, 252, 255, 0.95)'],
      [0.45, 'rgba(210, 230, 255, 0.46)'],
      [1, 'rgba(210, 230, 255, 0)'],
    ]),
    snowWarm: createGlowSprite(48, [
      [0, 'rgba(255, 248, 228, 0.92)'],
      [0.45, 'rgba(255, 214, 140, 0.42)'],
      [1, 'rgba(255, 207, 112, 0)'],
    ]),
    candleHalo: createGlowSprite(192, [
      [0, 'rgba(255, 242, 198, 0.85)'],
      [0.24, 'rgba(255, 207, 112, 0.45)'],
      [0.58, 'rgba(255, 158, 61, 0.14)'],
      [1, 'rgba(255, 158, 61, 0)'],
    ]),
    bloomCore: createGlowSprite(256, [
      [0, 'rgba(255, 253, 244, 0.98)'],
      [0.2, 'rgba(255, 228, 158, 0.78)'],
      [0.46, 'rgba(255, 190, 88, 0.34)'],
      [0.74, 'rgba(255, 150, 52, 0.08)'],
      [1, 'rgba(255, 150, 52, 0)'],
    ]),
    coolHalo: createGlowSprite(128, [
      [0, 'rgba(220, 236, 255, 0.85)'],
      [0.35, 'rgba(130, 175, 240, 0.25)'],
      [1, 'rgba(130, 175, 240, 0)'],
    ]),
  };
}

/* ============================================================================
   4. CAPAS OFFSCREEN CACHEADAS (Pictórico/vectorial con texturas procedurales)
   ============================================================================ */
class OffscreenSceneCache {
  constructor(quality) {
    this.quality = quality;
    this.scale = quality.offscreenScale;

    // Coordenadas de margen para que panning y zoom nunca revelen bordes vacíos
    this.extMarginX = 460;
    this.extMarginY = 260;
    this.extWorldW = WORLD_W + this.extMarginX * 2;
    this.extWorldH = WORLD_H + this.extMarginY * 2;

    this.intMarginX = 320;
    this.intMarginY = 200;
    this.intWorldW = WORLD_W + this.intMarginX * 2;
    this.intWorldH = WORLD_H + this.intMarginY * 2;

    // Construcción única en caché
    this.skyLayer = this.buildSkyLayer();
    this.hillsLayer = this.buildExteriorHillsLayer();
    this.hillsBlur = this.buildBlurredCopy(this.hillsLayer, 2);

    this.stableLayer = this.buildStableLayer();
    this.stableBlur = this.buildBlurredCopy(this.stableLayer, 2);

    this.interiorBgLayer = this.buildInteriorBgLayer();
    this.interiorBgBlur = this.buildBlurredCopy(this.interiorBgLayer, 2);

    this.interiorSubjectLayer = this.buildInteriorSubjectLayer();
    this.interiorSubjectBlur = this.buildBlurredCopy(this.interiorSubjectLayer, 2);
  }

  /**
   * Genera una versión suavemente desenfocada a baja resolución (DoF real a 60fps).
   * Usa doble paso de reescalado suave si ctx.filter no está disponible.
   */
  buildBlurredCopy(sourceCanvas, passes = 2) {
    const bScale = this.quality.blurScale;
    const w = Math.max(32, Math.round(sourceCanvas.width * bScale));
    const h = Math.max(32, Math.round(sourceCanvas.height * bScale));
    const out = createCanvas(w, h);
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (typeof ctx.filter === 'string') {
      ctx.filter = `blur(${passes * 2.2}px)`;
      ctx.drawImage(sourceCanvas, 0, 0, w, h);
      ctx.filter = 'none';
    } else {
      // Fallback multi-tap suave para navegadores antiguos sin ctx.filter
      const tmp = createCanvas(Math.max(16, w >> 1), Math.max(16, h >> 1));
      const tctx = tmp.getContext('2d');
      tctx.imageSmoothingEnabled = true;
      tctx.drawImage(sourceCanvas, 0, 0, tmp.width, tmp.height);
      ctx.drawImage(tmp, 0, 0, w, h);
    }
    return out;
  }

  /* ------------------------------------------------------------------------
     CAPA A: CIELO NOCTURNO Y VÍA LÁCTEA (Inspirado en escena1.jpeg)
     ------------------------------------------------------------------------ */
  buildSkyLayer() {
    const s = this.scale;
    const cw = Math.round(WORLD_W * s);
    const ch = Math.round(WORLD_H * s);
    const c = createCanvas(cw, ch);
    const ctx = c.getContext('2d');
    ctx.scale(s, s);
    const rng = createRng(1204);

    // Gradiente base azul profundo (#030612 -> #050a18 -> #0b1a33 -> horizonte cálido)
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    sky.addColorStop(0, '#02050f');
    sky.addColorStop(0.28, '#050a18');
    sky.addColorStop(0.58, '#0b1a33');
    sky.addColorStop(0.84, '#182745');
    sky.addColorStop(1, '#222b3d');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Bruma azulada cósmica suave en la bóveda superior
    const atm = ctx.createRadialGradient(800, 180, 40, 800, 220, 920);
    atm.addColorStop(0, 'rgba(66, 108, 178, 0.24)');
    atm.addColorStop(0.5, 'rgba(26, 52, 98, 0.12)');
    atm.addColorStop(1, 'rgba(5, 10, 24, 0)');
    ctx.fillStyle = atm;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Banda pictórica de la Vía Láctea descendiendo hacia la estrella
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 42; i++) {
      const t = i / 41;
      const mx = lerp(690, 900, t) + (rng() - 0.5) * 140;
      const my = lerp(-30, 520, t) + (rng() - 0.5) * 70;
      const rx = 55 + rng() * 115;
      const ry = 38 + rng() * 88;
      const alpha = 0.018 + (1 - Math.abs(t - 0.42)) * 0.03;

      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(-0.2 + (rng() - 0.5) * 0.6);
      ctx.scale(1, ry / rx);
      const neb = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      if (rng() > 0.35) {
        neb.addColorStop(0, `rgba(190, 212, 248, ${alpha.toFixed(3)})`);
        neb.addColorStop(0.55, `rgba(98, 130, 192, ${(alpha * 0.48).toFixed(3)})`);
      } else {
        neb.addColorStop(0, `rgba(255, 224, 172, ${(alpha * 0.85).toFixed(3)})`);
        neb.addColorStop(0.55, `rgba(170, 150, 128, ${(alpha * 0.35).toFixed(3)})`);
      }
      neb.addColorStop(1, 'rgba(5, 10, 24, 0)');
      ctx.fillStyle = neb;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Polvo de micro-estrellas fijas de fondo (las principales titilan dinámicamente)
    for (let i = 0; i < 420; i++) {
      const x = rng() * WORLD_W;
      const y = Math.pow(rng(), 0.82) * (WORLD_H * 0.72);
      const r = 0.35 + rng() * 0.95;
      const a = 0.14 + rng() * 0.42;
      ctx.fillStyle = rng() > 0.22
        ? `rgba(228, 238, 255, ${a.toFixed(3)})`
        : `rgba(255, 224, 162, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Resplandor muy tenue en el horizonte detrás de Belén
    const horizon = ctx.createRadialGradient(800, 620, 60, 800, 620, 760);
    horizon.addColorStop(0, 'rgba(255, 188, 96, 0.12)');
    horizon.addColorStop(0.55, 'rgba(66, 92, 138, 0.08)');
    horizon.addColorStop(1, 'rgba(5, 10, 24, 0)');
    ctx.fillStyle = horizon;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    return c;
  }

  /* ------------------------------------------------------------------------
     CAPA B: COLINAS DE JUDEA, CIUDAD DE BELÉN LEJANA, OLIVOS Y SUELO
     ------------------------------------------------------------------------ */
  buildExteriorHillsLayer() {
    const s = this.scale;
    const cw = Math.round(this.extWorldW * s);
    const ch = Math.round(this.extWorldH * s);
    const c = createCanvas(cw, ch);
    const ctx = c.getContext('2d');
    ctx.scale(s, s);
    ctx.translate(this.extMarginX, this.extMarginY);
    const rng = createRng(7011);

    const minX = -this.extMarginX;
    const maxX = WORLD_W + this.extMarginX;
    const maxY = WORLD_H + this.extMarginY;

    // 1. Cordillera lejana azulada con bruma atmosférica
    ctx.fillStyle = '#0e1b33';
    ctx.beginPath();
    ctx.moveTo(minX, maxY);
    ctx.lineTo(minX, 495);
    ctx.bezierCurveTo(100, 445, 360, 425, 620, 468);
    ctx.bezierCurveTo(860, 505, 1140, 412, 1460, 422);
    ctx.bezierCurveTo(1680, 428, 1880, 470, maxX, 490);
    ctx.lineTo(maxX, maxY);
    ctx.closePath();
    ctx.fill();

    // Bruma azulada entre cordillera y colina media
    const mist1 = ctx.createLinearGradient(0, 420, 0, 560);
    mist1.addColorStop(0, 'rgba(72, 104, 152, 0.16)');
    mist1.addColorStop(1, 'rgba(11, 22, 42, 0)');
    ctx.fillStyle = mist1;
    ctx.fillRect(minX, 410, this.extWorldW, 170);

    // 2. Colina izquierda (sobre la cual se asienta Belén) y colina derecha
    const midHillGrad = ctx.createLinearGradient(0, 430, 0, 720);
    midHillGrad.addColorStop(0, '#16243d');
    midHillGrad.addColorStop(0.55, '#0f182a');
    midHillGrad.addColorStop(1, '#080e1c');
    ctx.fillStyle = midHillGrad;
    ctx.beginPath();
    ctx.moveTo(minX, maxY);
    ctx.lineTo(minX, 480);
    ctx.bezierCurveTo(10, 448, 220, 442, 470, 482);
    ctx.bezierCurveTo(680, 516, 920, 520, 1190, 472);
    ctx.bezierCurveTo(1380, 438, 1620, 420, maxX, 460);
    ctx.lineTo(maxX, maxY);
    ctx.closePath();
    ctx.fill();

    // Sendero sinuoso en la colina derecha iluminado por la luna
    ctx.save();
    ctx.strokeStyle = 'rgba(176, 188, 212, 0.2)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(1560, 452);
    ctx.bezierCurveTo(1385, 495, 1345, 530, 1410, 570);
    ctx.bezierCurveTo(1465, 602, 1335, 628, 1210, 650);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 220, 160, 0.08)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // 3. Pueblo de Belén (casas cúbicas escalonadas, cúpulas y ventanas doradas)
    const drawVillageHouse = (hx, hy, hw, hh, hasDome, windowCount) => {
      const hg = ctx.createLinearGradient(hx, hy - hh, hx, hy);
      hg.addColorStop(0, '#2a344c');
      hg.addColorStop(1, '#151c2e');
      ctx.fillStyle = hg;
      ctx.fillRect(hx, hy - hh, hw, hh);

      // Techo/cornisa con tenue luz azulada/dorada
      ctx.fillStyle = 'rgba(255, 222, 168, 0.14)';
      ctx.fillRect(hx - 1, hy - hh, hw + 2, 2);

      // Cúpula opcional
      if (hasDome) {
        ctx.fillStyle = '#242e45';
        ctx.beginPath();
        ctx.arc(hx + hw * 0.5, hy - hh, hw * 0.36, Math.PI, 0);
        ctx.fill();
      }

      // Ventanas cálidas
      for (let w = 0; w < windowCount; w++) {
        const wx = hx + (w + 1) * (hw / (windowCount + 1)) - 2;
        const wy = hy - hh * (0.38 + rng() * 0.34);
        const halo = ctx.createRadialGradient(wx + 2, wy + 2, 0.5, wx + 2, wy + 2, 12);
        halo.addColorStop(0, 'rgba(255, 214, 118, 0.72)');
        halo.addColorStop(0.5, 'rgba(255, 158, 61, 0.22)');
        halo.addColorStop(1, 'rgba(255, 158, 61, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(wx + 2, wy + 2, 12, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = rng() > 0.2 ? '#ffd984' : '#ffaa4a';
        ctx.fillRect(wx, wy, 4, 5);
      }
    };

    const villageLayout = [
      [115, 488, 28, 22, true, 2],
      [148, 492, 24, 18, false, 1],
      [176, 486, 30, 24, false, 2],
      [212, 495, 26, 17, false, 1],
      [242, 484, 34, 28, true, 2],
      [282, 490, 28, 20, false, 2],
      [314, 498, 24, 16, false, 1],
      [342, 494, 32, 22, false, 2],
      [378, 502, 24, 16, false, 1],
      [406, 506, 26, 18, true, 1],
      [130, 514, 36, 22, false, 2],
      [172, 518, 30, 18, false, 2],
      [208, 516, 40, 24, true, 3],
      [256, 520, 32, 20, false, 2],
      [294, 524, 28, 18, false, 1],
      [330, 526, 36, 21, false, 2],
      [372, 530, 28, 16, false, 1],
      [410, 534, 24, 15, false, 1],
      [1265, 478, 26, 18, false, 1],
      [1352, 464, 34, 22, true, 2],
    ];
    for (const h of villageLayout) {
      drawVillageHouse(h[0], h[1], h[2], h[3], h[4], h[5]);
    }

    // Resplandor cálido ambiental envolviendo el pueblo lejano
    const townGlow = ctx.createRadialGradient(268, 504, 18, 268, 504, 210);
    townGlow.addColorStop(0, 'rgba(255, 198, 102, 0.24)');
    townGlow.addColorStop(0.55, 'rgba(255, 158, 61, 0.08)');
    townGlow.addColorStop(1, 'rgba(255, 158, 61, 0)');
    ctx.fillStyle = townGlow;
    ctx.fillRect(40, 340, 480, 280);

    // 4. Prado intermedio oscuro y suave niebla en la base del valle
    const slopeGrad = ctx.createLinearGradient(0, 525, 0, 760);
    slopeGrad.addColorStop(0, '#121d31');
    slopeGrad.addColorStop(0.5, '#0c1322');
    slopeGrad.addColorStop(1, '#070b15');
    ctx.fillStyle = slopeGrad;
    ctx.beginPath();
    ctx.moveTo(minX, maxY);
    ctx.lineTo(minX, 580);
    ctx.bezierCurveTo(220, 540, 520, 590, 820, 588);
    ctx.bezierCurveTo(1160, 585, 1460, 545, maxX, 586);
    ctx.lineTo(maxX, maxY);
    ctx.closePath();
    ctx.fill();

    // Bruma ligera que despega el establo del fondo
    const valleyMist = ctx.createRadialGradient(800, 560, 80, 800, 560, 720);
    valleyMist.addColorStop(0, 'rgba(130, 158, 198, 0.14)');
    valleyMist.addColorStop(1, 'rgba(10, 18, 34, 0)');
    ctx.fillStyle = valleyMist;
    ctx.fillRect(minX, 440, this.extWorldW, 250);

    // 5. Olivos estilizados a los lados (siluetas orgánicas pictóricas)
    const drawOliveTree = (tx, ty, scale, warmSide) => {
      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(scale, scale);

      // Tronco torcido
      ctx.strokeStyle = '#181519';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-8, -32, 3, -64);
      ctx.stroke();

      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(0, -42);
      ctx.quadraticCurveTo(-24, -64, -36, -78);
      ctx.moveTo(2, -48);
      ctx.quadraticCurveTo(22, -68, 38, -80);
      ctx.stroke();

      // Copa con capas de follaje
      const tufts = [
        [-40, -86, 30, 19],
        [-10, -104, 38, 24],
        [24, -92, 34, 21],
        [44, -76, 26, 17],
        [-22, -74, 26, 16],
        [8, -76, 30, 18],
      ];
      for (const [bx, by, rx, ry] of tufts) {
        ctx.fillStyle = '#0e1622';
        ctx.beginPath();
        ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Toque lunar superior
        ctx.fillStyle = 'rgba(130, 160, 198, 0.14)';
        ctx.beginPath();
        ctx.ellipse(bx - 2, by - ry * 0.35, rx * 0.72, ry * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();

        // Borde cálido mirando al establo
        const rimX = warmSide === 'right' ? bx + rx * 0.36 : bx - rx * 0.36;
        ctx.fillStyle = 'rgba(255, 196, 98, 0.1)';
        ctx.beginPath();
        ctx.ellipse(rimX, by + 2, rx * 0.42, ry * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    drawOliveTree(122, 650, 1.32, 'right');
    drawOliveTree(228, 624, 0.88, 'right');
    drawOliveTree(1505, 658, 1.35, 'left');
    drawOliveTree(1375, 626, 0.84, 'left');

    // 6. Suelo del primer plano (tierra y paja bañada por la luz del establo)
    const groundGrad = ctx.createLinearGradient(0, 675, 0, maxY);
    groundGrad.addColorStop(0, '#1f1814');
    groundGrad.addColorStop(0.28, '#140f0d');
    groundGrad.addColorStop(0.7, '#090a12');
    groundGrad.addColorStop(1, '#050812');
    ctx.fillStyle = groundGrad;
    ctx.beginPath();
    ctx.moveTo(minX, maxY);
    ctx.lineTo(minX, 686);
    ctx.bezierCurveTo(260, 670, 560, 682, 800, 678);
    ctx.bezierCurveTo(1120, 674, 1400, 686, maxX, 690);
    ctx.lineTo(maxX, maxY);
    ctx.closePath();
    ctx.fill();

    // Charco de luz cálida en la tierra bajo el pesebre
    const groundWarm = ctx.createRadialGradient(800, 745, 40, 800, 745, 560);
    groundWarm.addColorStop(0, 'rgba(255, 207, 112, 0.34)');
    groundWarm.addColorStop(0.42, 'rgba(255, 158, 61, 0.14)');
    groundWarm.addColorStop(1, 'rgba(18, 14, 12, 0)');
    ctx.fillStyle = groundWarm;
    ctx.fillRect(160, 660, 1280, 320);

    // Muro bajo de piedra a la izquierda y derecha (evoca escena1.jpeg)
    const drawLowStoneWall = (wx0, wx1, wyBase, tilt) => {
      for (let row = 0; row < 4; row++) {
        let sx = wx0;
        const ry = wyBase - row * 17;
        while (sx < wx1) {
          const sw = 24 + rng() * 28;
          const sh = 14 + rng() * 4;
          const yOff = (sx - wx0) * tilt;
          const distCenter = Math.abs(sx - 800);
          const warm = clamp(1 - distCenter / 900, 0, 1);

          ctx.fillStyle = `rgb(${Math.round(28 + warm * 38 + rng() * 12)}, ${Math.round(30 + warm * 24 + rng() * 10)}, ${Math.round(42 + rng() * 12)})`;
          ctx.beginPath();
          ctx.roundRect(sx, ry + yOff - sh, sw - 2, sh, 3);
          ctx.fill();

          // Arista superior iluminada
          ctx.fillStyle = `rgba(255, 214, 148, ${(0.06 + warm * 0.16).toFixed(3)})`;
          ctx.fillRect(sx + 2, ry + yOff - sh, sw - 6, 1.5);
          sx += sw;
        }
      }
    };

    drawLowStoneWall(-260, 290, 725, -0.02);
    drawLowStoneWall(1310, 1860, 722, 0.02);

    // Briznas de hierba y paja esparcidas en el suelo
    ctx.lineCap = 'round';
    for (let i = 0; i < 360; i++) {
      const gx = 100 + rng() * 1400;
      const gy = 682 + rng() * 205;
      const len = 8 + rng() * 22;
      const angle = (rng() - 0.5) * 0.7;
      const warm = clamp(1 - Math.abs(gx - 800) / 520, 0, 1);
      ctx.strokeStyle = warm > 0.25
        ? `rgba(${Math.round(135 + warm * 95)}, ${Math.round(98 + warm * 70)}, ${Math.round(46 + warm * 32)}, ${(0.18 + warm * 0.36).toFixed(3)})`
        : 'rgba(42, 48, 56, 0.32)';
      ctx.lineWidth = 0.8 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + Math.cos(angle) * len, gy + Math.sin(angle) * len * 0.45);
      ctx.stroke();
    }

    // Tinaja rústica y lamparilla en el muro izquierdo
    ctx.fillStyle = '#3a271d';
    ctx.beginPath();
    ctx.ellipse(98, 704, 18, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(89, 676, 18, 12);

    return c;
  }

  /* ------------------------------------------------------------------------
     CAPA C: ESTABLO DE PIEDRA/MADERA, SAGRADA FAMILIA, REYES Y ANIMALES
     ------------------------------------------------------------------------ */
  buildStableLayer() {
    const s = this.scale;
    const cw = Math.round(WORLD_W * s);
    const ch = Math.round(WORLD_H * s);
    const c = createCanvas(cw, ch);
    const ctx = c.getContext('2d');
    ctx.scale(s, s);
    const rng = createRng(2512);

    // 1. Halo cálido interior que irradia detrás de la estructura
    const backGlow = ctx.createRadialGradient(800, 620, 35, 800, 620, 390);
    backGlow.addColorStop(0, 'rgba(255, 240, 194, 0.85)');
    backGlow.addColorStop(0.28, 'rgba(255, 200, 102, 0.48)');
    backGlow.addColorStop(0.6, 'rgba(218, 122, 34, 0.18)');
    backGlow.addColorStop(1, 'rgba(20, 14, 12, 0)');
    ctx.fillStyle = backGlow;
    ctx.fillRect(360, 260, 880, 560);

    // 2. Paredes laterales de mampostería de piedra (alas del establo)
    const drawMasonryWing = (x0, x1, yTop, yBot, side) => {
      ctx.fillStyle = '#181519';
      ctx.fillRect(x0, yTop, x1 - x0, yBot - yTop);

      for (let row = 0; row < 10; row++) {
        const y = yTop + row * ((yBot - yTop) / 10);
        const h = (yBot - yTop) / 10;
        let x = x0;
        while (x < x1) {
          const w = 26 + rng() * 28;
          const drawW = Math.min(w, x1 - x);
          const distInner = side === 'left' ? (x1 - x) / (x1 - x0) : (x - x0) / (x1 - x0);
          const warm = clamp(1 - distInner, 0, 1);

          const r = Math.round(42 + warm * 68 + rng() * 14);
          const g = Math.round(36 + warm * 46 + rng() * 10);
          const b = Math.round(38 + warm * 16 + rng() * 8);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.beginPath();
          ctx.roundRect(x + 1.5, y + 1.5, Math.max(4, drawW - 3), h - 3, 3.5);
          ctx.fill();

          // Luz cálida en los cantos que miran al interior
          if (warm > 0.3) {
            ctx.fillStyle = `rgba(255, 207, 112, ${(warm * 0.22).toFixed(3)})`;
            ctx.fillRect(x + 2, y + 1.5, Math.max(2, drawW - 4), 1.6);
          }
          x += w;
        }
      }
    };

    drawMasonryWing(368, 560, 520, 742, 'left');
    drawMasonryWing(1040, 1232, 520, 742, 'right');

    // Pared trasera interior bañada en luz ámbar
    const rearWall = ctx.createRadialGradient(800, 650, 30, 800, 595, 280);
    rearWall.addColorStop(0, '#c89248');
    rearWall.addColorStop(0.45, '#684426');
    rearWall.addColorStop(1, '#261a14');
    ctx.fillStyle = rearWall;
    ctx.fillRect(558, 492, 484, 250);

    // Piedras sutiles en la pared trasera interior
    for (let row = 0; row < 10; row++) {
      const y = 496 + row * 24;
      let x = 562;
      while (x < 1038) {
        const w = 32 + rng() * 34;
        const dw = Math.min(w, 1038 - x);
        const warm = clamp(1 - Math.hypot((x + dw * 0.5 - 800) / 270, (y - 635) / 200), 0, 1);
        ctx.fillStyle = `rgba(38, 24, 16, ${(0.38 - warm * 0.24).toFixed(3)})`;
        ctx.strokeStyle = `rgba(255, 207, 112, ${(warm * 0.16).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x + 2, y + 2, Math.max(4, dw - 4), 20, 3);
        ctx.fill();
        ctx.stroke();
        x += w;
      }
    }

    // Ventana central trasera abriéndose al cielo nocturno azul
    ctx.fillStyle = '#071329';
    ctx.fillRect(762, 542, 76, 66);
    const winSky = ctx.createLinearGradient(762, 542, 762, 608);
    winSky.addColorStop(0, '#102447');
    winSky.addColorStop(1, '#081226');
    ctx.fillStyle = winSky;
    ctx.fillRect(765, 545, 70, 60);
    // Marco rústico de la ventana
    ctx.strokeStyle = '#3b2618';
    ctx.lineWidth = 5;
    ctx.strokeRect(762, 542, 76, 66);
    ctx.beginPath();
    ctx.moveTo(800, 542);
    ctx.lineTo(800, 608);
    ctx.stroke();

    // Estante con tinajas de barro a la izquierda interior
    ctx.fillStyle = '#342014';
    ctx.fillRect(592, 594, 108, 7);
    const drawPot = (px, py, rx, ry) => {
      ctx.fillStyle = '#5c3823';
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 207, 112, 0.25)';
      ctx.beginPath();
      ctx.ellipse(px + rx * 0.35, py - 2, rx * 0.35, ry * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    drawPot(618, 581, 10, 12);
    drawPot(648, 583, 8, 10);
    drawPot(676, 580, 11, 13);

    // 3. Estructura de vigas y postes de madera rústica
    const drawTimberPost = (x, y, w, h, litSide) => {
      const pg = ctx.createLinearGradient(x, y, x + w, y);
      if (litSide === 'right') {
        pg.addColorStop(0, '#1c120d');
        pg.addColorStop(0.75, '#462d1c');
        pg.addColorStop(1, '#c98c44');
      } else {
        pg.addColorStop(0, '#c98c44');
        pg.addColorStop(0.25, '#462d1c');
        pg.addColorStop(1, '#1c120d');
      }
      ctx.fillStyle = pg;
      ctx.fillRect(x, y, w, h);
    };

    drawTimberPost(548, 496, 22, 248, 'right');
    drawTimberPost(1030, 496, 22, 248, 'left');
    // Viga horizontal superior
    ctx.fillStyle = '#2d1c12';
    ctx.fillRect(540, 498, 520, 18);
    // Riostras diagonales
    ctx.strokeStyle = '#332015';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(564, 545);
    ctx.lineTo(612, 504);
    ctx.moveTo(1036, 545);
    ctx.lineTo(988, 504);
    ctx.stroke();

    // 4. Techo a dos aguas de paja y madera iluminado desde arriba por la estrella
    ctx.save();
    // Sombra bajo el alero
    ctx.fillStyle = '#120d0a';
    ctx.beginPath();
    ctx.moveTo(494, 514);
    ctx.lineTo(800, 386);
    ctx.lineTo(1106, 514);
    ctx.lineTo(1082, 532);
    ctx.lineTo(800, 424);
    ctx.lineTo(518, 532);
    ctx.closePath();
    ctx.fill();

    // Masa principal de paja
    const roofGrad = ctx.createLinearGradient(800, 366, 800, 524);
    roofGrad.addColorStop(0, '#785a32');
    roofGrad.addColorStop(0.38, '#4a351e');
    roofGrad.addColorStop(1, '#1c130c');
    ctx.fillStyle = roofGrad;
    ctx.beginPath();
    ctx.moveTo(486, 510);
    ctx.lineTo(800, 368);
    ctx.lineTo(1114, 510);
    ctx.lineTo(1088, 526);
    ctx.lineTo(800, 408);
    ctx.lineTo(512, 526);
    ctx.closePath();
    ctx.fill();

    // Briznas de paja en capas en ambas vertientes
    ctx.lineCap = 'round';
    for (let i = 0; i < 220; i++) {
      const side = rng() < 0.5 ? -1 : 1;
      const frac = rng();
      const bx = 800 + side * lerp(8, 304, frac);
      const by = lerp(374, 506, frac) + (rng() - 0.5) * 20;
      const len = 14 + rng() * 24;
      const dx = side * len * 0.85;
      const dy = len * 0.42;
      const topLight = clamp(1 - frac * 0.8, 0.15, 1);

      ctx.strokeStyle = rng() > 0.35
        ? `rgba(${Math.round(145 + topLight * 100)}, ${Math.round(108 + topLight * 78)}, ${Math.round(52 + topLight * 42)}, ${(0.35 + topLight * 0.4).toFixed(3)})`
        : 'rgba(34, 22, 12, 0.55)';
      ctx.lineWidth = 1.2 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + dx, by + dy);
      ctx.stroke();
    }

    // Luz dorada intensa sobre la cumbrera del techo (reflejo de la estrella guía)
    ctx.strokeStyle = 'rgba(255, 226, 152, 0.72)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(516, 496);
    ctx.lineTo(800, 369);
    ctx.lineTo(1084, 496);
    ctx.stroke();
    ctx.restore();

    // 5. Paja abundante sobre el suelo del pesebre
    for (let i = 0; i < 160; i++) {
      const sx = 540 + rng() * 520;
      const sy = 716 + rng() * 44;
      const len = 12 + rng() * 26;
      const ang = (rng() - 0.5) * 0.45;
      ctx.strokeStyle = rng() > 0.28 ? 'rgba(232, 182, 86, 0.42)' : 'rgba(130, 88, 34, 0.48)';
      ctx.lineWidth = 1.1 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      ctx.stroke();
    }

    // 6. Siluetas iluminadas de animales (burro, buey y ovejas)
    const drawDonkey = (x, y) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = '#25262c';
      // Cuerpo
      ctx.beginPath();
      ctx.ellipse(0, -48, 38, 22, -0.05, 0, Math.PI * 2);
      ctx.fill();
      // Patas
      ctx.fillRect(-26, -34, 9, 44);
      ctx.fillRect(-10, -34, 8, 44);
      ctx.fillRect(14, -34, 8, 44);
      ctx.fillRect(24, -34, 9, 44);
      // Cuello y cabeza
      ctx.beginPath();
      ctx.moveTo(20, -56);
      ctx.lineTo(44, -92);
      ctx.lineTo(58, -82);
      ctx.lineTo(36, -44);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(50, -86, 16, 9, 0.35, 0, Math.PI * 2);
      ctx.fill();
      // Orejas
      ctx.beginPath();
      ctx.ellipse(42, -104, 4, 14, -0.2, 0, Math.PI * 2);
      ctx.ellipse(48, -105, 4, 14, 0.08, 0, Math.PI * 2);
      ctx.fill();
      // Rim light hacia el pesebre
      ctx.strokeStyle = 'rgba(255, 207, 112, 0.45)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(34, -92);
      ctx.quadraticCurveTo(56, -92, 62, -78);
      ctx.stroke();
      ctx.restore();
    };

    const drawOx = (x, y) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = '#2d1c14';
      ctx.beginPath();
      ctx.ellipse(0, -52, 46, 26, 0.04, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-34, -36, 11, 46);
      ctx.fillRect(-12, -36, 10, 46);
      ctx.fillRect(16, -36, 10, 46);
      ctx.fillRect(30, -36, 11, 46);
      // Cabeza mirando al pesebre (izquierda)
      ctx.beginPath();
      ctx.ellipse(-48, -68, 22, 14, -0.2, 0, Math.PI * 2);
      ctx.fill();
      // Cuernos curvos
      ctx.strokeStyle = '#d4b584';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-46, -78);
      ctx.quadraticCurveTo(-58, -94, -52, -102);
      ctx.stroke();
      // Rim light cálido
      ctx.strokeStyle = 'rgba(255, 200, 104, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-50, -68, 21, Math.PI * 0.65, Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();
    };

    const drawSheep = (x, y, faceRight, lying) => {
      ctx.save();
      ctx.translate(x, y);
      if (!faceRight) ctx.scale(-1, 1);
      ctx.fillStyle = '#4c463e';
      const bodyY = lying ? -14 : -24;
      ctx.beginPath();
      ctx.ellipse(0, bodyY, 20, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!lying) {
        ctx.fillStyle = '#1b1815';
        ctx.fillRect(-12, -14, 4, 16);
        ctx.fillRect(8, -14, 4, 16);
      }
      ctx.fillStyle = '#25201c';
      ctx.beginPath();
      ctx.ellipse(20, bodyY - 6, 8, 6, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 216, 136, 0.48)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(4, bodyY, 18, -1.1, 0.35);
      ctx.stroke();
      ctx.restore();
    };

    drawDonkey(492, 728);
    drawSheep(546, 738, true, true);
    drawOx(1118, 726);
    drawSheep(1062, 734, false, false);
    drawSheep(1168, 742, false, true);

    // 7. SAGRADA FAMILIA (María, José y el Niño Jesús en el pesebre)
    // José (derecha central, de pie con bastón)
    ctx.save();
    const josephGrad = ctx.createLinearGradient(838, 560, 912, 736);
    josephGrad.addColorStop(0, '#4f3522');
    josephGrad.addColorStop(0.65, '#342216');
    josephGrad.addColorStop(1, '#1a110b');
    ctx.fillStyle = josephGrad;
    ctx.beginPath();
    ctx.moveTo(846, 736);
    ctx.bezierCurveTo(842, 668, 846, 610, 864, 594);
    ctx.bezierCurveTo(886, 582, 906, 608, 910, 650);
    ctx.lineTo(914, 736);
    ctx.closePath();
    ctx.fill();

    // Cabeza y manto de José
    ctx.fillStyle = '#3c291b';
    ctx.beginPath();
    ctx.ellipse(874, 574, 15, 17, -0.1, 0, Math.PI * 2);
    ctx.fill();
    // Mano/rostro con rim light cálido hacia el niño
    ctx.fillStyle = 'rgba(255, 207, 112, 0.52)';
    ctx.beginPath();
    ctx.arc(867, 574, 11, Math.PI * 0.68, Math.PI * 1.48);
    ctx.fill();
    // Borde dorado del manto de José mirando al pesebre
    ctx.strokeStyle = 'rgba(255, 214, 128, 0.62)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(862, 596);
    ctx.bezierCurveTo(846, 618, 842, 666, 846, 732);
    ctx.stroke();
    // Bastón de José
    ctx.strokeStyle = '#3b2416';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(918, 566);
    ctx.quadraticCurveTo(916, 646, 922, 736);
    ctx.stroke();
    ctx.restore();

    // María (izquierda central, arrodillada en oración)
    ctx.save();
    const maryGrad = ctx.createLinearGradient(702, 584, 774, 736);
    maryGrad.addColorStop(0, '#385b82');
    maryGrad.addColorStop(0.55, '#1e3554');
    maryGrad.addColorStop(1, '#0e1b2d');
    ctx.fillStyle = maryGrad;
    ctx.beginPath();
    ctx.moveTo(698, 738);
    ctx.bezierCurveTo(700, 682, 712, 622, 738, 608);
    ctx.bezierCurveTo(758, 598, 770, 634, 774, 678);
    ctx.lineTo(780, 738);
    ctx.closePath();
    ctx.fill();

    // Velo marfil suave
    ctx.fillStyle = '#d7c6a5';
    ctx.beginPath();
    ctx.ellipse(744, 594, 14, 16, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6f4c34';
    ctx.beginPath();
    ctx.arc(750, 594, 7.5, -0.5, 1.8);
    ctx.fill();

    // Rim light dorado en perfil y manto de María
    ctx.strokeStyle = 'rgba(255, 224, 148, 0.72)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(752, 582);
    ctx.bezierCurveTo(768, 606, 774, 652, 778, 728);
    ctx.stroke();
    ctx.restore();

    // Pesebre central luminoso con Niño Jesús
    ctx.save();
    // Resplandor corazón del nacimiento
    const cribGlow = ctx.createRadialGradient(800, 696, 8, 800, 696, 98);
    cribGlow.addColorStop(0, 'rgba(255, 252, 232, 0.96)');
    cribGlow.addColorStop(0.32, 'rgba(255, 207, 112, 0.62)');
    cribGlow.addColorStop(1, 'rgba(255, 158, 61, 0)');
    ctx.fillStyle = cribGlow;
    ctx.beginPath();
    ctx.arc(800, 696, 98, 0, Math.PI * 2);
    ctx.fill();

    // Patas en X de madera
    ctx.strokeStyle = '#3b2414';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(778, 742);
    ctx.lineTo(818, 706);
    ctx.moveTo(822, 742);
    ctx.lineTo(782, 706);
    ctx.stroke();

    // Cuna de madera
    ctx.fillStyle = '#4e3019';
    ctx.beginPath();
    ctx.moveTo(766, 698);
    ctx.lineTo(834, 698);
    ctx.lineTo(822, 722);
    ctx.lineTo(778, 722);
    ctx.closePath();
    ctx.fill();

    // Paja dorada brillante
    ctx.fillStyle = '#ffcf70';
    ctx.beginPath();
    ctx.ellipse(800, 698, 32, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    // Niño envuelto
    ctx.fillStyle = '#fff8e6';
    ctx.beginPath();
    ctx.ellipse(800, 694, 15, 7, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(788, 691, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 8. Reyes Magos y Pastores arrodillados a ambos lados
    const drawKneelingFigure = (x, y, dir, cloakTop, cloakBot, hasCrown, hasStaff, gift) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(dir, 1);

      const fg = ctx.createLinearGradient(-32, -120, 26, 0);
      fg.addColorStop(0, cloakBot);
      fg.addColorStop(0.65, cloakTop);
      fg.addColorStop(1, '#c98e40');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-46, 0);
      ctx.bezierCurveTo(-40, -56, -24, -102, 2, -108);
      ctx.bezierCurveTo(22, -110, 28, -68, 32, -26);
      ctx.lineTo(44, 0);
      ctx.closePath();
      ctx.fill();

      // Cabeza
      ctx.fillStyle = '#2d1e15';
      ctx.beginPath();
      ctx.arc(10, -122, 14, 0, Math.PI * 2);
      ctx.fill();

      // Corona / turbante
      if (hasCrown) {
        ctx.fillStyle = '#d4a042';
        ctx.beginPath();
        ctx.moveTo(0, -132);
        ctx.lineTo(4, -142);
        ctx.lineTo(10, -134);
        ctx.lineTo(16, -142);
        ctx.lineTo(20, -131);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#6c5a46';
        ctx.beginPath();
        ctx.ellipse(8, -128, 15, 9, -0.15, Math.PI, 0);
        ctx.fill();
      }

      // Ofrenda dorada
      if (gift) {
        ctx.fillStyle = '#ffcf70';
        ctx.beginPath();
        ctx.roundRect(26, -78, 16, 12, 3);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(34, -80, 6, Math.PI, 0);
        ctx.fill();
      }

      // Bastón de pastor
      if (hasStaff) {
        ctx.strokeStyle = '#362316';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-26, -142);
        ctx.quadraticCurveTo(-30, -72, -24, 0);
        ctx.stroke();
      }

      // Rim light dorado hacia el centro
      ctx.strokeStyle = 'rgba(255, 214, 132, 0.52)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, -110);
      ctx.bezierCurveTo(28, -82, 30, -48, 38, -6);
      ctx.stroke();

      ctx.restore();
    };

    // Izquierda: Rey mago + pastor
    drawKneelingFigure(624, 742, 1, '#66282a', '#240f14', true, false, true);
    drawKneelingFigure(458, 748, 1, '#3e352b', '#171312', false, true, false);
    // Derecha: Rey mago + pastor
    drawKneelingFigure(978, 742, -1, '#1e3962', '#0b1628', true, false, true);
    drawKneelingFigure(1148, 748, -1, '#3f3427', '#171311', false, true, false);

    // 9. Estructuras de los faroles (sus llamas se animan dinámicamente en render)
    const drawLanternFrame = (lx, ly) => {
      ctx.fillStyle = '#1c1512';
      ctx.fillRect(lx - 6, ly - 9, 12, 18);
      ctx.strokeStyle = '#47301c';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(lx - 6, ly - 9, 12, 18);
      ctx.fillStyle = '#ffdf8c';
      ctx.fillRect(lx - 3.5, ly - 5, 7, 10);
    };

    drawLanternFrame(968, 560); // Colgado viga derecha
    drawLanternFrame(680, 728); // Junto al pesebre izquierda
    drawLanternFrame(892, 734); // Vela frontal derecha

    return c;
  }

  /* ------------------------------------------------------------------------
     CAPA D: INTERIOR DEL ESTABLO (Muro de piedra, ventana derecha y suelo)
     Inspirado en composición y paleta cálida/fría de escena3.jpeg.
     ------------------------------------------------------------------------ */
  buildInteriorBgLayer() {
    const s = this.scale;
    const cw = Math.round(this.intWorldW * s);
    const ch = Math.round(this.intWorldH * s);
    const c = createCanvas(cw, ch);
    const ctx = c.getContext('2d');
    ctx.scale(s, s);
    ctx.translate(this.intMarginX, this.intMarginY);
    const rng = createRng(9123);

    const minX = -this.intMarginX;
    const maxX = WORLD_W + this.intMarginX;
    const minY = -this.intMarginY;
    const maxY = WORLD_H + this.intMarginY;

    // 1. Base de penumbra cálida/fría en los muros de piedra
    const wallGrad = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
    wallGrad.addColorStop(0, '#101520');
    wallGrad.addColorStop(0.55, '#2b241e');
    wallGrad.addColorStop(1, '#584430');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(minX, minY, this.intWorldW, this.intWorldH);

    // 2. Cursos de piedra rústica en pared trasera (izquierda → derecha)
    for (let row = 0; row < 18; row++) {
      const y = -80 + row * 48;
      let x = minX;
      while (x < 1260) {
        const w = 68 + rng() * 88;
        const h = 42 + rng() * 6;
        // La luz que entra por la ventana derecha baña gradualmente la pared
        const lit = clamp((x + w * 0.5 - 300) / 1000, 0, 1) * clamp(1 - Math.abs(y - 290) / 540, 0.25, 1);
        const r = Math.round(32 + lit * 112 + (rng() - 0.5) * 18);
        const g = Math.round(31 + lit * 84 + (rng() - 0.5) * 15);
        const b = Math.round(36 + lit * 42 + (rng() - 0.5) * 14);

        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.roundRect(x + 3, y + 3, w - 6, h - 4, 8);
        ctx.fill();

        // Resalte sutil de relieve de piedra
        ctx.strokeStyle = `rgba(255, 224, 168, ${(0.04 + lit * 0.16).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        x += w;
      }
    }

    // 3. Pared derecha en perspectiva con la ventana superior derecha
    ctx.fillStyle = '#33291f';
    ctx.beginPath();
    ctx.moveTo(1160, minY);
    ctx.lineTo(maxX, minY);
    ctx.lineTo(maxX, maxY);
    ctx.lineTo(1160, 740);
    ctx.closePath();
    ctx.fill();

    for (let row = 0; row < 16; row++) {
      const y = -60 + row * 52;
      let x = 1164;
      while (x < maxX) {
        const w = 72 + rng() * 82;
        const lit = clamp(1 - Math.abs(y - 220) / 540, 0.2, 1);
        const r = Math.round(52 + lit * 124 + (rng() - 0.5) * 16);
        const g = Math.round(46 + lit * 96 + (rng() - 0.5) * 14);
        const b = Math.round(44 + lit * 56 + (rng() - 0.5) * 12);

        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.roundRect(x + 3, y + 3, w - 6, 46, 7);
        ctx.fill();
        x += w;
      }
    }

    // 4. Ventana superior derecha abierta a la noche estrellada (#050a18)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(1285, 58);
    ctx.lineTo(1545, 22);
    ctx.lineTo(1560, 326);
    ctx.lineTo(1285, 294);
    ctx.closePath();
    const wSky = ctx.createLinearGradient(1285, 30, 1550, 320);
    wSky.addColorStop(0, '#08152d');
    wSky.addColorStop(0.55, '#192f54');
    wSky.addColorStop(1, '#4b5a68');
    ctx.fillStyle = wSky;
    ctx.fill();

    // Resplandor cálido en el marco interior de la ventana
    const wRim = ctx.createRadialGradient(1425, 165, 20, 1425, 165, 260);
    wRim.addColorStop(0, 'rgba(255, 240, 198, 0.72)');
    wRim.addColorStop(0.55, 'rgba(255, 207, 112, 0.24)');
    wRim.addColorStop(1, 'rgba(255, 158, 61, 0)');
    ctx.fillStyle = wRim;
    ctx.fill();

    // Parteluces rústicos de madera
    ctx.strokeStyle = '#332215';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(1418, 42);
    ctx.lineTo(1422, 310);
    ctx.moveTo(1285, 182);
    ctx.lineTo(1552, 168);
    ctx.stroke();

    // Alféizar de piedra iluminado + briznas de paja en la ventana
    ctx.strokeStyle = '#b99358';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(1280, 294);
    ctx.lineTo(1562, 328);
    ctx.stroke();
    ctx.restore();

    // 5. Techo de vigas de madera y paja oscura
    ctx.fillStyle = '#18110c';
    ctx.beginPath();
    ctx.moveTo(minX, minY);
    ctx.lineTo(maxX, minY);
    ctx.lineTo(maxX, 74);
    ctx.lineTo(1160, 128);
    ctx.lineTo(minX, 66);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#3a2516';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(80, -40);
    ctx.lineTo(360, 108);
    ctx.moveTo(520, -40);
    ctx.lineTo(740, 116);
    ctx.moveTo(980, -40);
    ctx.lineTo(1220, 120);
    ctx.stroke();

    // Poste vertical izquierdo rústico
    const postGrad = ctx.createLinearGradient(132, 0, 224, 0);
    postGrad.addColorStop(0, '#120d0a');
    postGrad.addColorStop(0.65, '#3b2517');
    postGrad.addColorStop(1, '#78502e');
    ctx.fillStyle = postGrad;
    ctx.fillRect(132, 60, 88, 690);

    // 6. Tinajas de barro en las sombras y paca de heno
    const drawAmphora = (ax, ay, rx, ry) => {
      const ag = ctx.createRadialGradient(ax + rx * 0.3, ay - ry * 0.2, 6, ax, ay, ry * 1.15);
      ag.addColorStop(0, '#6e452a');
      ag.addColorStop(0.65, '#3d2415');
      ag.addColorStop(1, '#1a100a');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.ellipse(ax, ay, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(ax - rx * 0.38, ay - ry - 18, rx * 0.76, 22);
    };
    drawAmphora(300, 610, 44, 58);
    drawAmphora(980, 560, 38, 48);

    // 7. Suelo de tierra cubierto de paja dorada
    const floorGrad = ctx.createLinearGradient(0, 620, 0, maxY);
    floorGrad.addColorStop(0, '#2c2116');
    floorGrad.addColorStop(0.45, '#3a2b1c');
    floorGrad.addColorStop(1, '#120d0a');
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.moveTo(minX, maxY);
    ctx.lineTo(minX, 680);
    ctx.lineTo(1160, 620);
    ctx.lineTo(maxX, 710);
    ctx.lineTo(maxX, maxY);
    ctx.closePath();
    ctx.fill();

    // Pool de luz en el suelo bajo el haz de la ventana y el pesebre
    const floorLight = ctx.createRadialGradient(960, 740, 40, 960, 740, 520);
    floorLight.addColorStop(0, 'rgba(255, 207, 112, 0.34)');
    floorLight.addColorStop(0.55, 'rgba(255, 158, 61, 0.14)');
    floorLight.addColorStop(1, 'rgba(20, 14, 10, 0)');
    ctx.fillStyle = floorLight;
    ctx.fillRect(360, 580, 1180, 440);

    // Cientos de briznas de paja en el suelo interior
    ctx.lineCap = 'round';
    for (let i = 0; i < 650; i++) {
      const fx = -100 + rng() * 1820;
      const fy = 640 + rng() * 340;
      const len = 18 + rng() * 44;
      const ang = (rng() - 0.5) * 0.55;
      const warm = clamp(1 - Math.hypot((fx - 920) / 560, (fy - 750) / 260), 0, 1);

      ctx.strokeStyle = rng() > 0.25
        ? `rgba(${Math.round(130 + warm * 108)}, ${Math.round(98 + warm * 78)}, ${Math.round(50 + warm * 38)}, ${(0.28 + warm * 0.42).toFixed(3)})`
        : 'rgba(34, 24, 14, 0.45)';
      ctx.lineWidth = 1.2 + rng() * 1.6;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len * 0.45);
      ctx.stroke();
    }

    return c;
  }

  /* ------------------------------------------------------------------------
     CAPA E: SUJETO INTERIOR (María arrodillada en oración + pesebre de madera)
     Separado del fondo para permitir desenfoque de profundidad de campo real.
     ------------------------------------------------------------------------ */
  buildInteriorSubjectLayer() {
    const s = this.scale;
    const cw = Math.round(WORLD_W * s);
    const ch = Math.round(WORLD_H * s);
    const c = createCanvas(cw, ch);
    const ctx = c.getContext('2d');
    ctx.scale(s, s);
    const rng = createRng(4419);

    // 1. Sombra suave bajo María
    const mShadow = ctx.createRadialGradient(690, 748, 30, 690, 748, 250);
    mShadow.addColorStop(0, 'rgba(8, 6, 6, 0.65)');
    mShadow.addColorStop(1, 'rgba(8, 6, 6, 0)');
    ctx.fillStyle = mShadow;
    ctx.beginPath();
    ctx.ellipse(690, 756, 250, 44, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Túnica interior color lino crema
    const tunicGrad = ctx.createLinearGradient(580, 420, 820, 740);
    tunicGrad.addColorStop(0, '#eadec4');
    tunicGrad.addColorStop(0.55, '#b8a484');
    tunicGrad.addColorStop(1, '#5d4e3e');
    ctx.fillStyle = tunicGrad;
    ctx.beginPath();
    ctx.moveTo(570, 740);
    ctx.bezierCurveTo(582, 570, 622, 430, 698, 412);
    ctx.bezierCurveTo(768, 400, 822, 495, 840, 645);
    ctx.lineTo(848, 740);
    ctx.closePath();
    ctx.fill();

    // 3. Manto azul pizarra drapeado (ref. escena3.jpeg)
    const mantleGrad = ctx.createLinearGradient(490, 350, 815, 725);
    mantleGrad.addColorStop(0, '#18283e');
    mantleGrad.addColorStop(0.42, '#2d4b6e');
    mantleGrad.addColorStop(0.78, '#4a6f94');
    mantleGrad.addColorStop(1, '#1a2c44');
    ctx.fillStyle = mantleGrad;
    ctx.beginPath();
    ctx.moveTo(430, 744);
    ctx.bezierCurveTo(476, 675, 514, 565, 540, 456);
    ctx.bezierCurveTo(568, 326, 636, 254, 718, 256);
    ctx.bezierCurveTo(778, 258, 826, 336, 854, 464);
    ctx.bezierCurveTo(870, 546, 848, 630, 782, 692);
    ctx.bezierCurveTo(712, 742, 560, 756, 430, 744);
    ctx.closePath();
    ctx.fill();

    // Pliegues suaves internos del manto
    ctx.strokeStyle = 'rgba(12, 22, 36, 0.42)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(598, 378);
    ctx.quadraticCurveTo(558, 520, 526, 698);
    ctx.moveTo(648, 396);
    ctx.quadraticCurveTo(604, 548, 588, 704);
    ctx.moveTo(768, 392);
    ctx.quadraticCurveTo(818, 502, 788, 624);
    ctx.stroke();

    // 4. Velo / pañuelo crema envuelto sobre cabeza y hombros
    const scarfGrad = ctx.createLinearGradient(615, 240, 820, 460);
    scarfGrad.addColorStop(0, '#cfc0a6');
    scarfGrad.addColorStop(0.55, '#ede0c8');
    scarfGrad.addColorStop(1, '#9e8b70');
    ctx.fillStyle = scarfGrad;
    ctx.beginPath();
    ctx.moveTo(626, 358);
    ctx.bezierCurveTo(628, 274, 678, 234, 738, 248);
    ctx.bezierCurveTo(784, 258, 816, 304, 818, 378);
    ctx.bezierCurveTo(790, 434, 730, 466, 646, 436);
    ctx.bezierCurveTo(596, 418, 588, 392, 626, 358);
    ctx.closePath();
    ctx.fill();

    // 5. Cabello oscuro y rostro sereno inclinado hacia el pesebre
    ctx.fillStyle = '#251a14';
    ctx.beginPath();
    ctx.ellipse(726, 326, 52, 58, 0.25, 0, Math.PI * 2);
    ctx.fill();

    const faceGrad = ctx.createRadialGradient(768, 344, 10, 742, 348, 62);
    faceGrad.addColorStop(0, '#e5b994');
    faceGrad.addColorStop(0.58, '#bd8c68');
    faceGrad.addColorStop(1, '#6d4a34');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.moveTo(726, 286);
    ctx.bezierCurveTo(768, 284, 796, 316, 794, 352);
    ctx.bezierCurveTo(792, 378, 774, 398, 750, 404);
    ctx.bezierCurveTo(726, 408, 706, 384, 706, 346);
    ctx.bezierCurveTo(706, 314, 714, 290, 726, 286);
    ctx.closePath();
    ctx.fill();

    // Rasgos delicados en calma (ojo cerrado y ceja suave)
    ctx.strokeStyle = '#3c2618';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(754, 336);
    ctx.quadraticCurveTo(766, 331, 778, 336);
    ctx.stroke();
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(756, 348);
    ctx.quadraticCurveTo(767, 355, 777, 349);
    ctx.stroke();
    // Sonrisa sutil serena
    ctx.strokeStyle = 'rgba(110, 62, 42, 0.65)';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(756, 382);
    ctx.quadraticCurveTo(766, 386, 774, 382);
    ctx.stroke();

    // 6. Manos unidas en oración captando la luz dorada
    const handGrad = ctx.createRadialGradient(786, 514, 6, 772, 520, 52);
    handGrad.addColorStop(0, '#f2c8a2');
    handGrad.addColorStop(0.6, '#c1906a');
    handGrad.addColorStop(1, '#734d34');
    ctx.fillStyle = handGrad;
    ctx.beginPath();
    ctx.moveTo(732, 538);
    ctx.quadraticCurveTo(758, 492, 792, 496);
    ctx.quadraticCurveTo(816, 504, 804, 540);
    ctx.quadraticCurveTo(778, 566, 738, 558);
    ctx.closePath();
    ctx.fill();

    // Rim light dorado continuo sobre el hombro, rostro y manos mirando la ventana
    ctx.strokeStyle = 'rgba(255, 224, 152, 0.72)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(774, 266);
    ctx.bezierCurveTo(816, 304, 830, 386, 846, 466);
    ctx.stroke();
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(780, 304);
    ctx.quadraticCurveTo(800, 344, 782, 384);
    ctx.stroke();

    // 7. PESEBRE DE MADERA EN PRIMER PLANO (derecha inferior) con paja luminosa
    ctx.save();
    ctx.translate(1062, 708);

    // Sombra bajo el pesebre
    ctx.fillStyle = 'rgba(8, 6, 6, 0.62)';
    ctx.beginPath();
    ctx.ellipse(0, 126, 200, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Patas rústicas
    ctx.strokeStyle = '#332013';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-124, 122);
    ctx.lineTo(-82, 22);
    ctx.moveTo(124, 122);
    ctx.lineTo(82, 22);
    ctx.moveTo(-46, 128);
    ctx.lineTo(-92, 38);
    ctx.moveTo(46, 128);
    ctx.lineTo(92, 38);
    ctx.stroke();

    // Cuna de tablones de madera
    const woodOuter = ctx.createLinearGradient(-160, -24, 160, 80);
    woodOuter.addColorStop(0, '#442b1a');
    woodOuter.addColorStop(0.55, '#68442a');
    woodOuter.addColorStop(1, '#311f13');
    ctx.fillStyle = woodOuter;
    ctx.beginPath();
    ctx.moveTo(-170, -18);
    ctx.lineTo(170, -28);
    ctx.lineTo(132, 76);
    ctx.lineTo(-128, 84);
    ctx.closePath();
    ctx.fill();

    // Líneas de tablones y veta
    ctx.strokeStyle = 'rgba(28, 16, 10, 0.62)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-156, 16);
    ctx.lineTo(156, 6);
    ctx.moveTo(-142, 48);
    ctx.lineTo(142, 40);
    ctx.stroke();

    // Interior dorado del lecho de paja
    const hayGlow = ctx.createRadialGradient(0, -24, 18, 0, -24, 175);
    hayGlow.addColorStop(0, '#fff4cf');
    hayGlow.addColorStop(0.45, '#ffcf70');
    hayGlow.addColorStop(0.85, '#b87628');
    hayGlow.addColorStop(1, '#583816');
    ctx.fillStyle = hayGlow;
    ctx.beginPath();
    ctx.ellipse(0, -22, 156, 36, -0.02, 0, Math.PI * 2);
    ctx.fill();

    // Briznas de paja desbordando el borde
    ctx.lineCap = 'round';
    for (let i = 0; i < 120; i++) {
      const hx = (rng() - 0.5) * 280;
      const hy = -44 + rng() * 44;
      const len = 24 + rng() * 48;
      const ang = (rng() - 0.5) * 0.9;
      ctx.strokeStyle = rng() > 0.3 ? 'rgba(255, 220, 128, 0.85)' : 'rgba(170, 114, 42, 0.72)';
      ctx.lineWidth = 1.6 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + Math.cos(ang) * len, hy + Math.sin(ang) * len * 0.48);
      ctx.stroke();
    }

    // Luz superior dorada en el borde de madera
    ctx.strokeStyle = 'rgba(255, 224, 156, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-168, -18);
    ctx.lineTo(168, -28);
    ctx.stroke();

    ctx.restore();
    return c;
  }
}

/* ============================================================================
   5. LA ESTRELLA GUÍA UNIFICADA (BethlehemStar)
   Un solo objeto que nace en Fase 0, ilumina el establo en Fase 1,
   asoma por la ventana en Fase 2 y se lanza como estrella fugaz en Fase 3.
   ============================================================================ */
class BethlehemStar {
  constructor(sprites, burstCount) {
    this.sprites = sprites;
    this.trail = [];
    this.sparks = Array.from({ length: burstCount }, () => ({ active: false }));
    this.burstSeeded = false;

    this.x = 0;
    this.y = 0;
    this.p0 = { x: 0, y: 0 };
    this.p1 = { x: 0, y: 0 };
    this.p2 = { x: 0, y: 0 };
  }

  resetBurst() {
    this.trail.length = 0;
    this.burstSeeded = false;
    for (const sp of this.sparks) sp.active = false;
  }

  /** Calcula la posición/intensidad de la estrella en coordenadas de pantalla */
  getScreenState(vw, vh, t) {
    const mobile = vw < 768;

    // Fase 0 -> Fase 1: desciende suavemente acompañando el zoom-out hacia el techo
    const heroPt = { x: vw * 0.5, y: vh * (mobile ? 0.24 : 0.22) };
    const extPt = { x: vw * 0.5, y: vh * (mobile ? 0.22 : 0.17) };
    const winPt = { x: vw * (mobile ? 0.87 : 0.89), y: vh * (mobile ? 0.17 : 0.16) };
    const centerPt = { x: vw * 0.5, y: vh * 0.42 };

    if (t < TIMELINE.portalStart) {
      const k = easeInOutCubic(t / TIMELINE.zoomOutEnd);
      const swell = smoothstep(0.24, TIMELINE.portalStart, t);
      return {
        x: lerp(heroPt.x, extPt.x, k),
        y: lerp(heroPt.y, extPt.y, k),
        radius: lerp(mobile ? 76 : 108, mobile ? 148 : 220, swell),
        rayLen: lerp(mobile ? 38 : 54, mobile ? 86 : 138, swell),
        alpha: 0.92 + swell * 0.18,
        mode: 'guide',
      };
    }

    if (t < TIMELINE.starLaunch) {
      const k = smoothstep(TIMELINE.portalStart, TIMELINE.portalEnd, t);
      const ready = smoothstep(TIMELINE.skyExitStart, TIMELINE.starLaunch, t);
      return {
        x: lerp(extPt.x, winPt.x, k),
        y: lerp(extPt.y, winPt.y, k),
        radius: lerp(mobile ? 128 : 190, mobile ? 94 : 138, k) * (1 + ready * 0.25),
        rayLen: lerp(mobile ? 76 : 112, mobile ? 48 : 74, k) * (1 + ready * 0.35),
        alpha: 0.96,
        mode: 'guide',
      };
    }

    if (t < TIMELINE.starBurst) {
      const raw = (t - TIMELINE.starLaunch) / (TIMELINE.starBurst - TIMELINE.starLaunch);
      const eased = 1 - Math.pow(1 - clamp(raw, 0, 1), 2.15);
      this.p0.x = winPt.x;
      this.p0.y = winPt.y;
      this.p1.x = vw * 0.72;
      this.p1.y = vh * 0.12;
      this.p2.x = centerPt.x;
      this.p2.y = centerPt.y;

      const inv = 1 - eased;
      return {
        x: inv * inv * this.p0.x + 2 * inv * eased * this.p1.x + eased * eased * this.p2.x,
        y: inv * inv * this.p0.y + 2 * inv * eased * this.p1.y + eased * eased * this.p2.y,
        radius: mobile ? 82 : 112,
        rayLen: mobile ? 44 : 62,
        alpha: 1,
        mode: 'shooting',
        flightT: eased,
      };
    }

    return {
      x: centerPt.x,
      y: centerPt.y,
      radius: 0,
      rayLen: 0,
      alpha: 1,
      mode: 'burst',
      burstT: clamp((t - TIMELINE.starBurst) / (1 - TIMELINE.starBurst), 0, 1),
    };
  }

  seedBurst(cx, cy, isMobile) {
    if (this.burstSeeded) return;
    this.burstSeeded = true;
    const rng = createRng(Math.floor(cx + cy) + 2026);
    const total = this.sparks.length;

    for (let i = 0; i < total; i++) {
      const angle = (Math.PI * 2 * i) / total + (rng() - 0.5) * 0.28;
      const speed = (isMobile ? 90 : 120) + Math.pow(rng(), 0.72) * (isMobile ? 310 : 460);
      this.sparks[i] = {
        active: true,
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 10 + rng() * 20,
        alpha: 0.85 + rng() * 0.15,
        decay: 0.36 + rng() * 0.38,
        phase: rng() * Math.PI * 2,
      };
    }
  }

  render(ctx, vw, vh, t, dt, timeSec, isMobile, onBurst) {
    const st = this.getScreenState(vw, vh, t);
    this.x = st.x;
    this.y = st.y;

    const pulse = 0.9 + 0.1 * Math.sin(timeSec * 2.5);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (st.mode === 'guide') {
      this.resetBurst();
      this.drawDiffractionStar(ctx, st.x, st.y, st.radius * pulse, st.rayLen * pulse, st.alpha, timeSec);
    } else if (st.mode === 'shooting') {
      this.burstSeeded = false;
      this.trail.push({ x: st.x, y: st.y });
      if (this.trail.length > 36) this.trail.shift();

      // Estela ribbon con gradiente dorado→blanco
      if (this.trail.length > 1) {
        const tail = this.trail[0];
        const head = this.trail[this.trail.length - 1];
        const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
        grad.addColorStop(0, 'rgba(255, 158, 61, 0)');
        grad.addColorStop(0.5, 'rgba(255, 207, 112, 0.55)');
        grad.addColorStop(1, 'rgba(255, 252, 240, 0.98)');

        ctx.lineCap = 'round';
        for (let i = 1; i < this.trail.length; i++) {
          const pA = this.trail[i - 1];
          const pB = this.trail[i];
          const r = i / this.trail.length;
          ctx.strokeStyle = grad;
          ctx.lineWidth = r * (isMobile ? 6.5 : 8.5);
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();
        }
      }

      // Emitir chispas del pool mientras viaja
      for (let k = 0; k < 2; k++) {
        const slot = this.sparks.find((sp) => !sp.active);
        if (slot) {
          slot.active = true;
          slot.x = st.x + (Math.random() - 0.5) * 8;
          slot.y = st.y + (Math.random() - 0.5) * 8;
          slot.vx = 18 + (Math.random() - 0.5) * 44;
          slot.vy = -12 + (Math.random() - 0.5) * 40;
          slot.size = 8 + Math.random() * 14;
          slot.alpha = 0.95;
          slot.decay = 1.1 + Math.random() * 0.6;
          slot.phase = Math.random() * Math.PI * 2;
        }
      }

      this.drawDiffractionStar(ctx, st.x, st.y, st.radius, st.rayLen, 1, timeSec);
    } else if (st.mode === 'burst') {
      if (!this.burstSeeded) {
        this.seedBurst(st.x, st.y, isMobile);
        if (typeof onBurst === 'function') onBurst();
      }

      const bt = st.burstT;
      // Destello radial dorado expansivo que llena la pantalla y luego reposa
      const peak = Math.sin(clamp(bt * 2.2, 0, 1) * Math.PI);
      const ambient = 0.42 + 0.12 * Math.sin(timeSec * 1.4);
      const bloomAlpha = clamp(Math.max(peak * 0.98, bt > 0.25 ? ambient : 0), 0, 1);
      const maxDim = Math.max(vw, vh);
      const bloomR = lerp(maxDim * 0.22, maxDim * 1.18, easeOutCubic(bt));

      ctx.globalAlpha = bloomAlpha;
      ctx.drawImage(this.sprites.bloomCore, st.x - bloomR, st.y - bloomR, bloomR * 2, bloomR * 2);
      ctx.globalAlpha = 1;

      // Onda expansiva dorada
      if (bt < 0.72) {
        const ringAlpha = (1 - bt / 0.72) * 0.75;
        const ringR = lerp(16, Math.min(vw, vh) * 0.62, easeOutCubic(bt / 0.72));
        ctx.strokeStyle = `rgba(255, 244, 208, ${ringAlpha.toFixed(3)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(st.x, st.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Cruz estelar residual brillante detrás del texto
      const flareAlpha = lerp(1, 0.34, easeOutCubic(bt));
      const flareSize = lerp(Math.min(vw, vh) * 0.34, Math.min(vw, vh) * 0.18, bt);
      this.drawDiffractionStar(ctx, st.x, st.y, flareSize * 0.9, flareSize, flareAlpha, timeSec);
    }

    // Actualizar y dibujar chispas del pool reutilizable
    for (let i = 0; i < this.sparks.length; i++) {
      const sp = this.sparks[i];
      if (!sp.active) continue;

      const damping = Math.pow(0.96, dt * 60);
      sp.vx *= damping;
      sp.vy = sp.vy * damping + 24 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.alpha -= sp.decay * dt;

      if (sp.alpha <= 0.015) {
        sp.active = false;
        continue;
      }

      const twinkle = 0.7 + 0.3 * Math.sin(timeSec * 12 + sp.phase);
      ctx.globalAlpha = clamp(sp.alpha * twinkle, 0, 1);
      ctx.drawImage(this.sprites.warmEmber, sp.x - sp.size * 0.5, sp.y - sp.size * 0.5, sp.size, sp.size);
    }

    ctx.restore();
  }

  drawDiffractionStar(ctx, x, y, glowR, rayLen, alpha, timeSec) {
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(this.sprites.starGold, x - glowR, y - glowR, glowR * 2, glowR * 2);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(timeSec * 0.4) * 0.06);

    const drawSpike = (len, thick, a) => {
      const g = ctx.createLinearGradient(-len, 0, len, 0);
      g.addColorStop(0, 'rgba(255, 224, 150, 0)');
      g.addColorStop(0.5, `rgba(255, 253, 240, ${clamp(a, 0, 1).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 224, 150, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, len, thick, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, len, thick, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(-Math.PI / 2);
    };

    drawSpike(rayLen, 2.3, alpha * 0.92);
    ctx.rotate(Math.PI / 4);
    drawSpike(rayLen * 0.52, 1.4, alpha * 0.58);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

/* ============================================================================
   6. SISTEMAS DE PARTÍCULAS (Estrellas, Nieve, Polvo Dorado y Motas)
   Pools pre-asignados que se reciclan en sitio (cero garbage collection).
   ============================================================================ */
class ProceduralAtmosphere {
  constructor(quality, sprites) {
    this.quality = quality;
    this.sprites = sprites;
    this.rng = createRng(202612);

    this.stars = [];
    this.snow = [];
    this.embers = [];
    this.dust = [];
    this.bokeh = [];

    this.initPools(window.innerWidth, window.innerHeight);
  }

  initPools(vw, vh) {
    const r = this.rng;

    this.stars = Array.from({ length: this.quality.starCount }, () => ({
      nx: r(),
      ny: Math.pow(r(), 0.85) * 0.72,
      size: 0.7 + r() * 1.9,
      baseAlpha: 0.25 + r() * 0.55,
      speed: 0.7 + r() * 2.2,
      phase: r() * Math.PI * 2,
      isWarm: r() < 0.28,
      isBright: r() > 0.88,
    }));

    this.snow = Array.from({ length: this.quality.snowCount }, () => {
      const depth = r();
      return {
        x: r() * vw,
        y: r() * vh,
        depth,
        size: depth < 0.5 ? 6 + r() * 5 : depth < 0.86 ? 11 + r() * 7 : 18 + r() * 10,
        speedY: 16 + depth * 42 + r() * 14,
        windBias: -6 + r() * 16,
        swayAmp: 12 + depth * 28,
        swayFreq: 0.35 + r() * 0.55,
        phase: r() * Math.PI * 2,
        alpha: 0.24 + depth * 0.54,
        warm: r() < 0.3,
      };
    });

    this.embers = Array.from({ length: this.quality.emberCount }, () => ({
      x: vw * (0.3 + r() * 0.4),
      y: vh * (0.42 + r() * 0.56),
      size: 8 + r() * 16,
      speedY: 18 + r() * 36,
      swayAmp: 10 + r() * 24,
      swayFreq: 0.7 + r() * 1.1,
      phase: r() * Math.PI * 2,
      life: r(),
      lifeSpeed: 0.14 + r() * 0.2,
      maxAlpha: 0.42 + r() * 0.48,
    }));

    this.dust = Array.from({ length: this.quality.dustCount }, () => {
      const f = r();
      return {
        x: lerp(vw * 0.98, vw * 0.22, f) + (r() - 0.5) * vw * 0.22,
        y: lerp(vh * 0.06, vh * 0.88, f) + (r() - 0.5) * vh * 0.2,
        vx: -8 - r() * 12,
        vy: 5 + r() * 11,
        size: 6 + r() * 12,
        phase: r() * Math.PI * 2,
        alpha: 0.25 + r() * 0.48,
      };
    });

    this.bokeh = Array.from({ length: this.quality.bokehCount }, () => ({
      nx: r(),
      ny: r(),
      size: 38 + r() * 76,
      vx: (r() - 0.5) * 0.008,
      vy: -0.006 - r() * 0.01,
      phase: r() * Math.PI * 2,
    }));
  }

  renderTwinklingStars(ctx, vw, vh, timeSec, visibility) {
    if (visibility <= 0.01) return;
    ctx.save();
    for (const s of this.stars) {
      const wave = 0.5 + 0.5 * Math.sin(timeSec * s.speed + s.phase);
      const alpha = (s.baseAlpha + wave * 0.45) * visibility;
      const sx = s.nx * vw;
      const sy = s.ny * vh;

      ctx.fillStyle = s.isWarm
        ? `rgba(255, 214, 130, ${alpha.toFixed(3)})`
        : `rgba(232, 242, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
      ctx.fill();

      if (s.isBright && wave > 0.65) {
        const len = s.size * 4.5 * wave;
        ctx.strokeStyle = s.isWarm
          ? `rgba(255, 218, 136, ${(alpha * 0.35).toFixed(3)})`
          : `rgba(220, 236, 255, ${(alpha * 0.32).toFixed(3)})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(sx - len, sy);
        ctx.lineTo(sx + len, sy);
        ctx.moveTo(sx, sy - len);
        ctx.lineTo(sx, sy + len);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Nieve siempre activa en todas las fases, adaptando suavemente densidad */
  updateAndRenderSnow(ctx, vw, vh, dt, timeSec, densityFactor, warmShift) {
    const globalWind = Math.sin(timeSec * 0.34) * 18 + Math.cos(timeSec * 0.19) * 8;
    const activeCount = Math.max(18, Math.round(this.snow.length * clamp(densityFactor, 0.25, 1.15)));

    ctx.save();
    for (let i = 0; i < this.snow.length; i++) {
      const f = this.snow[i];
      f.y += f.speedY * dt;
      f.x += (f.windBias + globalWind * (0.3 + f.depth * 0.7) + Math.sin(timeSec * f.swayFreq + f.phase) * f.swayAmp * 0.45) * dt;

      if (f.y > vh + 24) {
        f.y = -20;
        f.x = Math.random() * vw;
      }
      if (f.x > vw + 26) f.x = -20;
      if (f.x < -26) f.x = vw + 20;

      if (i >= activeCount) continue;

      const useWarm = f.warm || warmShift > 0.55;
      const sprite = useWarm ? this.sprites.snowWarm : this.sprites.snowCool;
      ctx.globalAlpha = clamp(f.alpha * (0.65 + densityFactor * 0.35), 0.12, 0.92);
      ctx.drawImage(sprite, f.x - f.size * 0.5, f.y - f.size * 0.5, f.size, f.size);
    }
    ctx.restore();
  }

  /** Partículas doradas ascendentes (brillo de velas y calor del pesebre) */
  updateAndRenderEmbers(ctx, vw, vh, dt, timeSec, visibility) {
    if (visibility <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const e of this.embers) {
      e.life += e.lifeSpeed * dt;
      e.y -= e.speedY * dt;
      e.x += Math.sin(timeSec * e.swayFreq + e.phase) * e.swayAmp * dt;

      if (e.life >= 1 || e.y < vh * 0.08) {
        e.life = 0;
        e.x = vw * (0.28 + Math.random() * 0.44);
        e.y = vh * (0.76 + Math.random() * 0.24);
      }

      const fade = Math.sin(e.life * Math.PI);
      const shimmer = 0.72 + 0.28 * Math.sin(timeSec * 6.5 + e.phase);
      ctx.globalAlpha = clamp(e.maxAlpha * fade * shimmer * visibility, 0, 1);
      ctx.drawImage(this.sprites.warmEmber, e.x - e.size * 0.5, e.y - e.size * 0.5, e.size, e.size);
    }
    ctx.restore();
  }

  /** Motas luminosas flotando en el haz diagonal de la ventana interior */
  updateAndRenderDust(ctx, vw, vh, dt, timeSec, visibility) {
    if (visibility <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const d of this.dust) {
      d.x += d.vx * dt;
      d.y += d.vy * dt + Math.sin(timeSec * 1.4 + d.phase) * 4 * dt;

      if (d.x < vw * 0.08 || d.y > vh * 0.96) {
        const f = Math.random();
        d.x = lerp(vw * 0.98, vw * 0.36, f);
        d.y = lerp(vh * 0.05, vh * 0.56, f);
      }

      const shimmer = 0.55 + 0.45 * Math.sin(timeSec * 3.8 + d.phase);
      ctx.globalAlpha = clamp(d.alpha * shimmer * visibility, 0, 1);
      ctx.drawImage(this.sprites.warmEmber, d.x - d.size * 0.5, d.y - d.size * 0.5, d.size, d.size);
    }
    ctx.restore();
  }

  /** Bokeh suave de profundidad de campo durante la transición/escena interior */
  renderForegroundBokeh(ctx, vw, vh, dt, timeSec, visibility) {
    if (visibility <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const b of this.bokeh) {
      b.nx = (b.nx + b.vx * dt + 1) % 1;
      b.ny = (b.ny + b.vy * dt + 1) % 1;
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 1.3 + b.phase);
      ctx.globalAlpha = (0.06 + pulse * 0.08) * visibility;
      const bx = b.nx * vw;
      const by = b.ny * vh;
      ctx.drawImage(this.sprites.warmEmber, bx - b.size * 0.5, by - b.size * 0.5, b.size, b.size);
    }
    ctx.restore();
  }
}

/* ============================================================================
   7. SONIDO AMBIENTAL PROCEDURAL (Web Audio API — Sin archivos externos)
   ============================================================================ */
class AmbientSoundSynth {
  constructor() {
    this.ctx = null;
  }

  ensure() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, delay, duration, vol) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.06);
  }

  playStart() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, i * 0.1, 2.3, 0.025));
  }

  playBurst() {
    [783.99, 987.77, 1174.66, 1567.98, 2093.0].forEach((f, i) => this.tone(f, i * 0.075, 2.9, 0.024));
  }
}

/* ============================================================================
   8. CONTROLADOR PRINCIPAL (Cámara continua + Timeline normalizado 0 → 1)
   ============================================================================ */
class ShowroomEngine {
  constructor() {
    this.canvas = document.getElementById('showroom-canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.scrollTrack = document.getElementById('scroll-track');
    this.heroOverlay = document.getElementById('hero-overlay');
    this.finaleOverlay = document.getElementById('finale-overlay');
    this.btnPlay = document.getElementById('btn-play');
    this.btnReplay = document.getElementById('btn-replay');

    this.quality = buildQualityProfile();
    this.sprites = buildSpriteAtlas();
    this.cache = new OffscreenSceneCache(this.quality);
    this.atmosphere = new ProceduralAtmosphere(this.quality, this.sprites);
    this.star = new BethlehemStar(this.sprites, this.quality.burstCount);
    this.sound = new AmbientSoundSynth();

    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.lastWidth = this.vw;
    this.vignetteSprite = null;

    // Estado del reloj normalizado (0 → 1)
    this.started = false;
    this.targetT = 0;
    this.t = 0;
    this.lastScrollInputMs = 0;
    this.finaleShown = false;
    this.burstSoundPlayed = false;
    this.lastFrameMs = performance.now();

    this.resizeCanvas();
    this.bindEvents();
    this.loop(performance.now());
  }

  resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.maxDpr);
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;

    this.canvas.width = Math.max(1, Math.round(this.vw * dpr));
    this.canvas.height = Math.max(1, Math.round(this.vh * dpr));
    this.canvas.style.width = `${this.vw}px`;
    this.canvas.style.height = `${this.vh}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Precalcular máscara de viñeta nocturna para evitar crear gradientes por frame
    this.vignetteSprite = createGlowSprite(256, [
      [0, 'rgba(5, 10, 24, 0)'],
      [0.54, 'rgba(5, 10, 24, 0)'],
      [0.82, 'rgba(5, 10, 24, 0.34)'],
      [1, 'rgba(5, 10, 24, 0.72)'],
    ]);

    // Solo re-creamos cachés offscreen si cambia significativamente el perfil móvil/escritorio
    const crossesBreakpoint =
      (this.lastWidth < 768 && this.vw >= 768) ||
      (this.lastWidth >= 768 && this.vw < 768);
    if (crossesBreakpoint) {
      this.quality = buildQualityProfile();
      this.cache = new OffscreenSceneCache(this.quality);
      this.atmosphere = new ProceduralAtmosphere(this.quality, this.sprites);
      this.lastWidth = this.vw;
    }
  }

  bindEvents() {
    this.btnPlay.addEventListener('click', () => this.start());
    this.btnReplay.addEventListener('click', () => this.replay());

    // El scroll acelera o retrocede continuamente la línea de tiempo
    window.addEventListener(
      'scroll',
      () => {
        if (!this.started) return;
        const maxScroll = Math.max(1, this.scrollTrack.offsetHeight - window.innerHeight);
        this.targetT = clamp(window.scrollY / maxScroll, 0, 1);
        this.lastScrollInputMs = performance.now();
      },
      { passive: true }
    );

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => this.resizeCanvas(), 140);
    });
  }

  syncScrollPosition(progress) {
    const maxScroll = Math.max(1, this.scrollTrack.offsetHeight - window.innerHeight);
    const desired = Math.round(clamp(progress, 0, 1) * maxScroll);
    if (Math.abs(window.scrollY - desired) >= 2) {
      window.scrollTo(0, desired);
    }
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.sound.playStart();
    this.heroOverlay.classList.add('is-hidden');
    document.body.classList.remove('is-locked');
    this.lastScrollInputMs = performance.now() - 3000;
    this.syncScrollPosition(0);
  }

  replay() {
    this.sound.playStart();
    this.finaleOverlay.classList.remove('is-visible');
    this.finaleOverlay.setAttribute('aria-hidden', 'true');
    this.finaleShown = false;
    this.burstSoundPlayed = false;
    this.star.resetBurst();

    this.targetT = 0;
    this.t = 0;
    this.syncScrollPosition(0);
    this.lastScrollInputMs = performance.now() - 3000;
  }

  /** Transforma coordenadas de mundo (1600×900) a pantalla con encuadre adaptativo */
  applyCamera(ctx, camX, camY, zoom, isInterior = false) {
    const cover = Math.max(this.vw / WORLD_W, this.vh / WORLD_H);
    const safeMin = isInterior
      ? Math.max(this.vw / 1180, this.vh / 900)
      : Math.max(this.vw / 1080, this.vh / 900);
    const baseScale = this.vw < this.vh ? Math.min(cover, safeMin) : cover;
    const scale = baseScale * zoom;

    ctx.translate(this.vw * 0.5, this.vh * 0.5);
    ctx.scale(scale, scale);
    ctx.translate(-camX, -camY);
    return scale;
  }

  /** Dibuja una capa con blend suave entre su versión nítida y su copia desenfocada (DoF) */
  drawWithDoF(ctx, sharpCanvas, blurCanvas, x, y, w, h, blurAmount, alpha) {
    if (alpha <= 0.005) return;
    const b = clamp(blurAmount, 0, 1);

    ctx.save();
    ctx.globalAlpha = alpha * (1 - b * 0.9);
    ctx.drawImage(sharpCanvas, x, y, w, h);

    if (b > 0.02) {
      ctx.globalAlpha = alpha * b;
      ctx.drawImage(blurCanvas, x, y, w, h);
    }
    ctx.restore();
  }

  renderExteriorWorld(ctx, t, timeSec, alpha) {
    if (alpha <= 0.005) return;

    // Cámara continua:
    //  - t=0.00: mirando alto al cielo estrellado (zoom-out suave al iniciar)
    //  - t=0.16..0.38: encuadre majestuoso completo del nacimiento exterior
    //  - t=0.38..0.54: push-in físico hacia el arco cálido del pesebre
    const reveal = easeInOutCubic(t / TIMELINE.zoomOutEnd);
    const pushIn = easeInOutCubic(smoothstep(0.32, TIMELINE.portalPeak + 0.04, t));

    const camX = lerp(800, 800, reveal);
    const camY = lerp(110, 455, reveal) + pushIn * 212;
    const zoom = lerp(1.24, 1.0, reveal) + pushIn * 2.55;
    const extBlur = smoothstep(0.38, TIMELINE.portalPeak, t);

    // 1. Plano medio: colinas de Belén y pueblo lejano (con ligero parallax)
    ctx.save();
    this.applyCamera(ctx, camX, lerp(camY, 470, 0.2), lerp(zoom, 1.0 + pushIn * 1.4, 0.35), false);
    this.drawWithDoF(
      ctx,
      this.cache.hillsLayer,
      this.cache.hillsBlur,
      -this.cache.extMarginX,
      -this.cache.extMarginY,
      this.cache.extWorldW,
      this.cache.extWorldH,
      extBlur,
      alpha
    );
    ctx.restore();

    // 2. Plano focal: establo rústico, Sagrada Familia, Reyes y animales
    ctx.save();
    this.applyCamera(ctx, camX, camY, zoom, false);

    // Haz volumétrico dorado descendiendo de la estrella guía al establo (crece en Fase 1)
    const beamStrength = smoothstep(0.14, 0.4, t) * (1 - extBlur * 0.4);
    if (beamStrength > 0.01) {
      const shimmer = 0.88 + 0.12 * Math.sin(timeSec * 2.1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bg = ctx.createLinearGradient(800, 150, 800, 725);
      bg.addColorStop(0, `rgba(255, 248, 220, ${(beamStrength * 0.56 * shimmer).toFixed(3)})`);
      bg.addColorStop(0.5, `rgba(255, 207, 112, ${(beamStrength * 0.28 * shimmer).toFixed(3)})`);
      bg.addColorStop(1, 'rgba(255, 158, 61, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(758, 130);
      ctx.lineTo(842, 130);
      ctx.lineTo(1160, 755);
      ctx.lineTo(440, 755);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    this.drawWithDoF(
      ctx,
      this.cache.stableLayer,
      this.cache.stableBlur,
      0,
      0,
      WORLD_W,
      WORLD_H,
      extBlur * 0.85,
      alpha
    );

    // Parpadeo cálido dinámico en faroles y pesebre
    const flicker = 0.82 + 0.18 * Math.sin(timeSec * 5.2) * Math.sin(timeSec * 2.7 + 1.1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * flicker * (1 - extBlur * 0.6);
    const drawHalo = (hx, hy, hr) => {
      ctx.drawImage(this.sprites.candleHalo, hx - hr, hy - hr, hr * 2, hr * 2);
    };
    drawHalo(800, 695, 135); // Niño Jesús / pesebre
    drawHalo(968, 560, 74);  // Farol derecho colgado
    drawHalo(680, 728, 62);  // Vela izquierda
    drawHalo(892, 734, 62);  // Vela derecha
    drawHalo(98, 672, 34);   // Lamparilla muro izquierdo
    ctx.restore();

    ctx.restore();
  }

  renderInteriorWorld(ctx, t, timeSec, alpha) {
    if (alpha <= 0.005) return;

    const p = smoothstep(TIMELINE.portalPeak - 0.03, TIMELINE.portalEnd, t);
    const drift = smoothstep(TIMELINE.portalEnd, TIMELINE.interiorEnd, t);
    const exitFade = smoothstep(TIMELINE.skyExitStart, TIMELINE.skyExitEnd, t);

    // Entrada física continua (llega desde zoom suave hacia encuadre íntimo de María y el pesebre)
    const camX = lerp(805, 815, p) + drift * 28 - exitFade * 22;
    const camY = lerp(520, 470, p) - drift * 18 - exitFade * 95;
    const zoom = lerp(0.84, 1.0, p) + drift * 0.09 + exitFade * 0.12;

    // Profundidad de campo: fondo ligeramente suave para resaltar a María y el pesebre
    const bgBlur = clamp(0.28 + (1 - p) * 0.7 + exitFade * 0.72, 0, 1);
    const subjectBlur = clamp((1 - p) * 0.78 + exitFade * 0.68, 0, 1);

    ctx.save();
    this.applyCamera(ctx, camX, camY, zoom, true);

    // 1. Muro de piedra, ventana derecha y suelo con profundidad de campo simulada
    this.drawWithDoF(
      ctx,
      this.cache.interiorBgLayer,
      this.cache.interiorBgBlur,
      -this.cache.intMarginX,
      -this.cache.intMarginY,
      this.cache.intWorldW,
      this.cache.intWorldH,
      bgBlur,
      alpha
    );

    // 2. María en oración y pesebre de madera iluminado (nítidos en primer plano)
    this.drawWithDoF(
      ctx,
      this.cache.interiorSubjectLayer,
      this.cache.interiorSubjectBlur,
      0,
      0,
      WORLD_W,
      WORLD_H,
      subjectBlur,
      alpha
    );

    // 3. Resplandor cálido respirante del pesebre sobre las manos de María
    const mangerBreath = 0.85 + 0.15 * Math.sin(timeSec * 3.1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * mangerBreath * (1 - exitFade * 0.7);
    ctx.drawImage(this.sprites.candleHalo, 1062 - 260, 680 - 220, 520, 440);
    ctx.restore();

    // 4. Haz de luz diagonal entrando desde la ventana superior derecha con shimmer
    const beamShimmer = 0.72 + 0.28 * Math.sin(timeSec * 1.9 + 0.4);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rayGrad = ctx.createLinearGradient(1480, 120, 560, 820);
    rayGrad.addColorStop(0, `rgba(255, 248, 224, ${(0.56 * beamShimmer * alpha).toFixed(3)})`);
    rayGrad.addColorStop(0.45, `rgba(255, 207, 112, ${(0.28 * beamShimmer * alpha).toFixed(3)})`);
    rayGrad.addColorStop(1, 'rgba(255, 158, 61, 0)');
    ctx.fillStyle = rayGrad;
    ctx.beginPath();
    ctx.moveTo(1285, 58);
    ctx.lineTo(1556, 22);
    ctx.lineTo(1560, 326);
    ctx.lineTo(940, 960);
    ctx.lineTo(380, 920);
    ctx.closePath();
    ctx.fill();

    // Haz secundario estrecho besando el rostro y manos de María
    const narrowGrad = ctx.createLinearGradient(1430, 150, 720, 600);
    narrowGrad.addColorStop(0, `rgba(255, 252, 236, ${(0.42 * beamShimmer * alpha).toFixed(3)})`);
    narrowGrad.addColorStop(1, 'rgba(255, 207, 112, 0)');
    ctx.fillStyle = narrowGrad;
    ctx.beginPath();
    ctx.moveTo(1320, 95);
    ctx.lineTo(1520, 90);
    ctx.lineTo(940, 680);
    ctx.lineTo(660, 580);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  render(dt, timeSec) {
    const { ctx, vw, vh } = this;
    const t = this.t;
    const isMobile = this.quality.isMobile;

    // 1. Limpieza base con cielo estrellado cacheado a pantalla completa
    ctx.drawImage(this.cache.skyLayer, 0, 0, vw, vh);

    // Estrellas dinámicas centelleantes (más protagonistas en Fase 0 y Fase 3)
    const starVis = clamp(1 - smoothstep(TIMELINE.portalPeak - 0.04, TIMELINE.portalEnd, t) + smoothstep(TIMELINE.skyExitStart, TIMELINE.skyExitEnd, t), 0.12, 1);
    this.atmosphere.renderTwinklingStars(ctx, vw, vh, timeSec, starVis);

    // 2. Pesos físicos y continuos entre mundo exterior y mundo interior (envueltos por el bloom)
    const extAlpha = 1 - smoothstep(TIMELINE.portalPeak - 0.025, TIMELINE.portalPeak + 0.035, t);
    const intAlpha = smoothstep(TIMELINE.portalPeak - 0.02, TIMELINE.portalPeak + 0.045, t)
      * (1 - smoothstep(TIMELINE.skyExitStart, TIMELINE.skyExitEnd, t));

    // Render exterior e interior con cámara interpolada + DoF simulado
    this.renderExteriorWorld(ctx, t, timeSec, extAlpha);
    this.renderInteriorWorld(ctx, t, timeSec, intAlpha);

    // 3. Partículas doradas ascendentes (pesebre y calidez interior)
    const emberVis = smoothstep(0.08, 0.25, t) * (1 - smoothstep(TIMELINE.skyExitStart, TIMELINE.skyExitEnd, t) * 0.85);
    this.atmosphere.updateAndRenderEmbers(ctx, vw, vh, dt, timeSec, emberVis);

    // 4. Motas luminosas dentro del haz diagonal (Fase 2)
    this.atmosphere.updateAndRenderDust(ctx, vw, vh, dt, timeSec, intAlpha);

    // 5. Nieve cayendo siempre en todas las fases con densidad adaptativa
    const snowDensity = t < TIMELINE.portalStart
      ? lerp(0.55, 1.0, smoothstep(0.0, 0.2, t))
      : lerp(0.95, 0.58, smoothstep(TIMELINE.portalStart, TIMELINE.portalEnd, t))
      + smoothstep(TIMELINE.skyExitStart, 0.9, t) * 0.25;
    this.atmosphere.updateAndRenderSnow(ctx, vw, vh, dt, timeSec, snowDensity, intAlpha);

    // 6. Bokeh suave de profundidad de campo durante la transición al pesebre
    const portalBloom = bell(t, TIMELINE.portalPeak, 0.095);
    const skyExitBloom = bell(t, (TIMELINE.skyExitStart + TIMELINE.skyExitEnd) * 0.5, 0.085);
    const bloomPeak = Math.max(portalBloom * 0.92, skyExitBloom * 0.72);
    this.atmosphere.renderForegroundBokeh(ctx, vw, vh, dt, timeSec, Math.max(bloomPeak, intAlpha * 0.45));

    // 7. Destello cálido orgánico (bloom) que envuelve la entrada al establo y salida al cielo
    if (bloomPeak > 0.01) {
      const br = Math.max(vw, vh) * (0.72 + bloomPeak * 0.45);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = bloomPeak;
      ctx.drawImage(this.sprites.bloomCore, vw * 0.5 - br, vh * 0.48 - br, br * 2, br * 2);
      ctx.restore();
    }

    // 8. LA ESTRELLA GUÍA UNIFICADA (siempre encima, del inicio al estallido final)
    this.star.render(ctx, vw, vh, t, dt, timeSec, isMobile, () => {
      if (!this.burstSoundPlayed && this.started) {
        this.burstSoundPlayed = true;
        this.sound.playBurst();
      }
    });

    // 9. Viñeta cinematográfica nocturna precalculada (#050a18)
    if (this.vignetteSprite) {
      const vigAlpha = t > TIMELINE.starBurst ? 0.42 : 0.86;
      ctx.save();
      ctx.globalAlpha = vigAlpha;
      ctx.drawImage(this.vignetteSprite, -vw * 0.14, -vh * 0.14, vw * 1.28, vh * 1.28);
      ctx.restore();
    }

    // 10. Mostrar u ocultar overlay final según la línea de tiempo (permite rebobinar)
    if (t >= TIMELINE.finaleReady && !this.finaleShown) {
      this.finaleShown = true;
      this.finaleOverlay.classList.add('is-visible');
      this.finaleOverlay.setAttribute('aria-hidden', 'false');
    } else if (t < TIMELINE.starBurst - 0.02 && this.finaleShown) {
      this.finaleShown = false;
      this.finaleOverlay.classList.remove('is-visible');
      this.finaleOverlay.setAttribute('aria-hidden', 'true');
      this.burstSoundPlayed = false;
    }
  }

  loop(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    const timeSec = nowMs / 1000;

    // Avance automático fluido cuando el usuario no ha movido el scroll en >2.2s
    if (this.started && this.targetT < 1 && nowMs - this.lastScrollInputMs > 2200) {
      this.targetT = Math.min(1, this.targetT + dt / AUTO_DURATION_SEC);
      this.syncScrollPosition(this.targetT);
    }

    // Interpolación amortiguada del reloj normalizado (0 → 1)
    const smooth = this.started ? Math.min(1, dt * 6.5) : 1;
    this.t = lerp(this.t, this.targetT, smooth);

    this.render(dt, timeSec);
    requestAnimationFrame((nextMs) => this.loop(nextMs));
  }
}

/* ============================================================================
   INICIALIZACIÓN
   ============================================================================ */
document.addEventListener('DOMContentLoaded', () => {
  window.showroom = new ShowroomEngine();
});
