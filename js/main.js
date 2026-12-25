/**
 * Nacimiento de Belén — Interactive Responsive HTML5 Canvas Animation
 * 60 FPS requestAnimationFrame loop, smart desktop/portrait/landscape framing,
 * festive "¡Feliz Navidad!" finale with replay, sprite micro-animations,
 * sky particles, warm lantern flicker & touch-friendly Web Audio chimes.
 */
(() => {
  'use strict';

  const STAGE_W = 1600;
  const STAGE_H = 900;
  const FINALE_DELAY_SEC = 3.0; // Appears 5 seconds after the scene loads

  // =========================================================================
  // 1. ASSET MANIFEST (Strict relative paths for GitHub Pages compatibility)
  // =========================================================================
  const ASSET_PATHS = {
    bg_clean: './assets/bg_clean.webp',
    star_bethlehem: './assets/star_bethlehem.webp',
    shooting_star: './assets/shooting_star.webp',
    star_cluster: './assets/star_cluster.webp',
    clouds: './assets/clouds.webp',
    lantern_glow: './assets/lantern_glow.webp',
    jesus_manger: './assets/jesus_manger.webp',
    maria: './assets/maria.webp',
    jose: './assets/jose.webp',
    reyes_magos: './assets/reyes_magos.webp',
    pastores: './assets/pastores.webp',
    burrito: './assets/burrito.webp',
    vaca: './assets/vaca.webp',
    oveja: './assets/oveja.webp'
  };

  const SPRITE_FRAMES = {
    jesus_manger: 3,
    maria: 3,
    jose: 3,
    reyes_magos: 3,
    pastores: 3,
    burrito: 4,
    vaca: 3,
    oveja: 3
  };

  // =========================================================================
  // 2. DOM REFERENCES & STATE
  // =========================================================================
  const canvas = document.getElementById('animationCanvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const stageEl = document.getElementById('stage');
  const preloaderEl = document.getElementById('preloader');
  const preloaderFillEl = document.getElementById('preloaderFill');
  const preloaderTextEl = document.getElementById('preloaderText');
  const hintPillEl = document.getElementById('hintPill');
  const tooltipEl = document.getElementById('characterTooltip');
  const finaleOverlayEl = document.getElementById('finaleOverlay');
  const btnReplay = document.getElementById('btnReplay');
  const btnPlayPause = document.getElementById('btnPlayPause');
  const btnSound = document.getElementById('btnSound');
  const btnFullscreen = document.getElementById('btnFullscreen');

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionQuery.matches;

  const images = {};
  let isPaused = false;
  let isMuted = false;
  let rafId = null;
  let lastTimestamp = 0;
  let elapsed = 0;
  let sequenceTime = 0;
  let finaleVisible = false;
  let finaleSparkleCooldown = 0;
  let hoveredActor = null;
  let hasInteracted = false;

  // Responsive camera transform (maps 1600x900 logical stage -> CSS viewport px)
  const camera = {
    cssW: 1280,
    cssH: 720,
    dpr: 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    isPortrait: false
  };

  // =========================================================================
  // 3. OPTIONAL WEB AUDIO API MUSIC-BOX CHIME (Zero external audio files!)
  // =========================================================================
  let audioCtx = null;

  function playChime(noteFreq = 523.25) {
    if (isMuted) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const notes = [noteFreq, noteFreq * 1.25];
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.065);

        gain.gain.setValueAtTime(0.0001, now + idx * 0.065);
        gain.gain.exponentialRampToValueAtTime(0.075, now + idx * 0.065 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.065 + 0.55);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.065);
        osc.stop(now + idx * 0.065 + 0.6);
      });
    } catch {
      // Gracefully ignore if browser blocks audio
    }
  }

  // =========================================================================
  // 4. SCENE ACTORS (Depth-sorted back-to-front by base Y coordinate)
  // =========================================================================
  const ACTORS = [
    {
      id: 'burrito',
      name: 'Burrito',
      sprite: 'burrito',
      x: 245,
      y: 774,
      scale: 1.08,
      frames: [0, 1, 2, 3],
      frameSpeed: 0.45,
      breathAmp: 0.018,
      breathSpeed: 1.7,
      swayAmp: 0.012,
      phase: 0.4,
      greeting: '✦ ¡I-aaa!',
      note: 392.0
    },
    {
      id: 'vaca_manchada',
      name: 'Vaca',
      sprite: 'vaca',
      x: 1188,
      y: 748,
      scale: 0.92,
      frames: [1],
      frameSpeed: 0,
      breathAmp: 0.017,
      breathSpeed: 1.35,
      swayAmp: 0.01,
      phase: 1.9,
      greeting: '✦ ¡Muuu!',
      note: 329.63
    },
    {
      id: 'jose',
      name: 'San José',
      sprite: 'jose',
      x: 912,
      y: 772,
      scale: 1.14,
      frames: [0, 1, 2, 1],
      frameSpeed: 0.3,
      breathAmp: 0.014,
      breathSpeed: 1.45,
      swayAmp: 0.01,
      phase: 1.1,
      greeting: '✦ Paz y bien',
      note: 440.0
    },
    {
      id: 'maria',
      name: 'Virgen María',
      sprite: 'maria',
      x: 688,
      y: 776,
      scale: 1.14,
      frames: [0, 1, 2, 1],
      frameSpeed: 0.35,
      breathAmp: 0.016,
      breathSpeed: 1.5,
      swayAmp: 0.014,
      phase: 0.2,
      greeting: '💛 Dulce calma',
      note: 523.25
    },
    {
      id: 'vaca_marron',
      name: 'Buey',
      sprite: 'vaca',
      x: 1318,
      y: 772,
      scale: 1.02,
      frames: [0],
      frameSpeed: 0,
      breathAmp: 0.018,
      breathSpeed: 1.25,
      swayAmp: 0.012,
      phase: 2.7,
      greeting: '✦ ¡Muuu!',
      note: 293.66
    },
    {
      id: 'rey_gaspar',
      name: 'Rey Gaspar',
      sprite: 'reyes_magos',
      x: 1036,
      y: 804,
      scale: 1.02,
      frames: [1],
      frameSpeed: 0,
      breathAmp: 0.015,
      breathSpeed: 1.55,
      swayAmp: 0.013,
      phase: 2.2,
      greeting: '✦ Incienso',
      note: 587.33
    },
    {
      id: 'rey_melchor',
      name: 'Rey Melchor',
      sprite: 'reyes_magos',
      x: 528,
      y: 816,
      scale: 1.09,
      frames: [0],
      frameSpeed: 0,
      breathAmp: 0.015,
      breathSpeed: 1.4,
      swayAmp: 0.013,
      phase: 0.8,
      greeting: '✦ Oro puro',
      note: 493.88
    },
    {
      id: 'jesus_manger',
      name: 'Niño Jesús',
      sprite: 'jesus_manger',
      x: 800,
      y: 822,
      scale: 1.24,
      frames: [0, 1, 2, 1],
      frameSpeed: 0.42,
      breathAmp: 0.022,
      breathSpeed: 1.85,
      swayAmp: 0.008,
      phase: 0,
      isJesus: true,
      greeting: '✨ ¡Feliz Navidad!',
      note: 659.25
    },
    {
      id: 'ternero',
      name: 'Ternero',
      sprite: 'vaca',
      x: 1476,
      y: 830,
      scale: 0.96,
      frames: [2],
      frameSpeed: 0,
      breathAmp: 0.022,
      breathSpeed: 2.1,
      swayAmp: 0.018,
      phase: 3.1,
      greeting: '✦ ¡Muu!',
      note: 554.37
    },
    {
      id: 'oveja_izq',
      name: 'Ovejita',
      sprite: 'oveja',
      x: 158,
      y: 836,
      scale: 0.94,
      frames: [0, 1],
      frameSpeed: 0.35,
      breathAmp: 0.02,
      breathSpeed: 1.9,
      swayAmp: 0.012,
      phase: 1.4,
      greeting: '✦ ¡Beee!',
      note: 622.25
    },
    {
      id: 'rey_baltasar',
      name: 'Rey Baltasar',
      sprite: 'reyes_magos',
      x: 1126,
      y: 840,
      scale: 1.09,
      frames: [2],
      frameSpeed: 0,
      breathAmp: 0.015,
      breathSpeed: 1.48,
      swayAmp: 0.013,
      phase: 3.6,
      greeting: '✦ Mirra',
      note: 523.25
    },
    {
      id: 'oveja_der',
      name: 'Ovejita',
      sprite: 'oveja',
      x: 1230,
      y: 848,
      scale: 0.9,
      frames: [2, 1, 2],
      frameSpeed: 0.4,
      breathAmp: 0.02,
      breathSpeed: 2.0,
      swayAmp: 0.016,
      phase: 4.1,
      greeting: '✦ ¡Beee!',
      note: 698.46
    },
    {
      id: 'pastor_izq',
      name: 'Pastor',
      sprite: 'pastores',
      x: 368,
      y: 868,
      scale: 1.12,
      frames: [0],
      frameSpeed: 0,
      breathAmp: 0.016,
      breathSpeed: 1.6,
      swayAmp: 0.014,
      phase: 0.6,
      greeting: '✦ ¡Gloria!',
      note: 440.0
    },
    {
      id: 'pastor_der',
      name: 'Pastor',
      sprite: 'pastores',
      x: 1392,
      y: 870,
      scale: 1.12,
      frames: [1, 2],
      frameSpeed: 0.28,
      breathAmp: 0.016,
      breathSpeed: 1.55,
      swayAmp: 0.014,
      phase: 2.5,
      greeting: '✦ ¡Alegría!',
      note: 493.88
    }
  ];

  ACTORS.forEach((a) => {
    a.reactTime = 0;
    a.reactDuration = 0.95;
    a.bounds = { x: 0, y: 0, w: 0, h: 0 };
  });

  const BETHLEHEM_STAR = {
    x: 810,
    y: 178,
    radius: 78,
    reactTime: 0,
    reactDuration: 1.1
  };

  const LANTERNS = [
    { x: 665, y: 556, radius: 135, phase: 0.0, scale: 0.92 },
    { x: 966, y: 551, radius: 135, phase: 2.1, scale: 0.92 },
    { x: 1114, y: 575, radius: 155, phase: 4.3, scale: 1.05 }
  ];

  const TOWN_WINDOWS = [
    { x: 162, y: 422, p: 0.3 }, { x: 204, y: 416, p: 1.5 }, { x: 230, y: 400, p: 2.8 },
    { x: 256, y: 426, p: 4.1 }, { x: 280, y: 454, p: 0.9 }, { x: 318, y: 438, p: 3.4 },
    { x: 365, y: 448, p: 5.0 }, { x: 402, y: 458, p: 1.9 }
  ];

  // =========================================================================
  // 5. PARTICLE SYSTEMS (Fixed-size pools — zero memory leaks)
  // =========================================================================
  const BG_STARS = Array.from({ length: 56 }, (_, i) => ({
    x: ((i * 197 + 43) % 1560) + 20,
    y: ((i * 89 + 17) % 340) - 70, // extends subtly into upper sky for portrait framing
    size: 1.2 + (i % 4) * 0.75,
    speed: 1.4 + (i % 5) * 0.55,
    phase: i * 1.17
  }));

  const DUST_MOTES = Array.from({ length: 34 }, (_, i) => ({
    x: (i * 137) % STAGE_W,
    y: 80 + ((i * 83) % 730),
    r: 1.3 + (i % 3) * 0.9,
    vx: -6 + (i % 5) * 3,
    vy: -7 - (i % 4) * 2.5,
    phase: i * 0.95
  }));

  const shootingStar = {
    active: false,
    t: 0,
    duration: 2.1,
    cooldown: 2.0,
    startX: 1460,
    startY: 75,
    endX: 760,
    endY: 225,
    ctrlX: 1140,
    ctrlY: 40
  };

  const MAX_SPARKLES = 160;
  const sparkles = [];
  const floatingLabels = [];

  function spawnSparkles(cx, cy, count = 18, spread = 1.0) {
    for (let i = 0; i < count; i++) {
      if (sparkles.length >= MAX_SPARKLES) sparkles.shift();
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = (55 + Math.random() * 115) * spread;
      sparkles.push({
        x: cx + (Math.random() - 0.5) * 26,
        y: cy + (Math.random() - 0.5) * 26,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 3 + Math.random() * 5.5,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.5,
        hue: Math.random() < 0.7 ? 45 : 32
      });
    }
  }

  function spawnFloatingLabel(x, y, text) {
    if (floatingLabels.length > 8) floatingLabels.shift();
    floatingLabels.push({ x, y, text, life: 0, maxLife: 1.25 });
  }

  function triggerShootingStar() {
    shootingStar.active = true;
    shootingStar.t = 0;
    shootingStar.duration = 1.85 + Math.random() * 0.45;
    const fromRight = Math.random() < 0.72;
    if (fromRight) {
      shootingStar.startX = 1360 + Math.random() * 160;
      shootingStar.startY = 42 + Math.random() * 68;
      shootingStar.endX = 620 + Math.random() * 220;
      shootingStar.endY = 190 + Math.random() * 70;
      shootingStar.ctrlX = (shootingStar.startX + shootingStar.endX) * 0.5 + 40;
      shootingStar.ctrlY = Math.min(shootingStar.startY, shootingStar.endY) - 35;
    } else {
      shootingStar.startX = 140 + Math.random() * 160;
      shootingStar.startY = 48 + Math.random() * 60;
      shootingStar.endX = 880 + Math.random() * 200;
      shootingStar.endY = 175 + Math.random() * 65;
      shootingStar.ctrlX = (shootingStar.startX + shootingStar.endX) * 0.5;
      shootingStar.ctrlY = Math.min(shootingStar.startY, shootingStar.endY) - 30;
    }
  }

  // =========================================================================
  // 6. FESTIVE FINALE ("¡Feliz Navidad!" & "Volver a ver")
  // =========================================================================
  function showFinale() {
    if (finaleVisible) return;
    finaleVisible = true;
    finaleOverlayEl.classList.add('is-visible');
    finaleOverlayEl.setAttribute('aria-hidden', 'false');

    // Burst subtle golden sparkles in the sky around the title area
    const titleY = camera.isPortrait ? 40 : 120;
    spawnSparkles(BETHLEHEM_STAR.x - 190, titleY, 10, 0.85);
    spawnSparkles(BETHLEHEM_STAR.x, titleY - 15, 14, 1.0);
    spawnSparkles(BETHLEHEM_STAR.x + 190, titleY, 10, 0.85);
  }

  function replaySequence() {
    finaleVisible = false;
    sequenceTime = 0;
    finaleOverlayEl.classList.remove('is-visible');
    finaleOverlayEl.setAttribute('aria-hidden', 'true');
    shootingStar.active = false;
    shootingStar.cooldown = 1.6;
    BETHLEHEM_STAR.reactTime = BETHLEHEM_STAR.reactDuration;
    spawnSparkles(BETHLEHEM_STAR.x, BETHLEHEM_STAR.y, 20, 1.1);
    playChime(587.33);
    if (isPaused) togglePlayPause();
  }

  // =========================================================================
  // 7. RESPONSIVE CAMERA & CANVAS SIZING (Desktop, Portrait, Landscape)
  // =========================================================================
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    camera.cssW = cssW;
    camera.cssH = cssH;
    camera.dpr = dpr;

    const aspect = cssW / cssH;
    camera.isPortrait = aspect < 1.15;

    if (camera.isPortrait) {
      // Portrait framing: keep core ensemble (Melchior -> Baltasar, Star -> Manger)
      // centered and large (~920px logical width visible) with balanced starry sky above
      // for "¡Feliz Navidad!" and warm ground below for touch controls.
      const focusW = 920;
      const scaleW = cssW / focusW;
      const scaleH = (cssH * 0.62) / STAGE_H;
      camera.scale = Math.min(scaleW, scaleH);
      // Center horizontally on x = 800 (manger & star)
      camera.offsetX = cssW / 2 - 800 * camera.scale;
      // Place scene in lower-middle so top ~28-31% is open starry sky for title + replay button
      const sceneH = STAGE_H * camera.scale;
      camera.offsetY = Math.max(cssH * 0.24, (cssH - sceneH) * 0.56);
    } else {
      // Desktop & mobile landscape: show the full 16:9 composition centered cleanly
      camera.scale = Math.min(cssW / STAGE_W, cssH / STAGE_H);
      camera.offsetX = (cssW - STAGE_W * camera.scale) / 2;
      camera.offsetY = (cssH - STAGE_H * camera.scale) / 2;
    }
  }

  // =========================================================================
  // 8. UPDATE LOOP
  // =========================================================================
  function update(dt) {
    const motionScale = reducedMotion ? 0.15 : 1.0;
    elapsed += dt * motionScale;
    sequenceTime += dt;

    // Trigger "¡Feliz Navidad!" finale after ~6.8 seconds
    if (!finaleVisible && sequenceTime >= FINALE_DELAY_SEC) {
      showFinale();
    }

    // Subtle periodic golden glints around the "¡Feliz Navidad!" banner
    if (finaleVisible && !reducedMotion) {
      finaleSparkleCooldown -= dt;
      if (finaleSparkleCooldown <= 0 && sparkles.length < MAX_SPARKLES - 4) {
        finaleSparkleCooldown = 0.42 + Math.random() * 0.35;
        const glintX = 800 + (Math.random() - 0.5) * (camera.isPortrait ? 560 : 620);
        const glintY = camera.isPortrait ? -110 + Math.random() * 90 : 28 + Math.random() * 78;
        sparkles.push({
          x: glintX,
          y: glintY,
          vx: (Math.random() - 0.5) * 16,
          vy: -12 - Math.random() * 14,
          size: 2.6 + Math.random() * 3.8,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.45,
          hue: Math.random() < 0.75 ? 46 : 36
        });
      }
    }

    if (BETHLEHEM_STAR.reactTime > 0) {
      BETHLEHEM_STAR.reactTime = Math.max(0, BETHLEHEM_STAR.reactTime - dt);
    }

    for (let i = 0; i < ACTORS.length; i++) {
      if (ACTORS[i].reactTime > 0) {
        ACTORS[i].reactTime = Math.max(0, ACTORS[i].reactTime - dt);
      }
    }

    // Periodic shooting star
    if (!reducedMotion) {
      if (shootingStar.active) {
        shootingStar.t += dt / shootingStar.duration;
        if (shootingStar.t >= 1) {
          shootingStar.active = false;
          shootingStar.cooldown = 4.8 + Math.random() * 2.4;
        } else if (Math.random() < 0.6) {
          const u = shootingStar.t;
          const inv = 1 - u;
          const sx = inv * inv * shootingStar.startX + 2 * inv * u * shootingStar.ctrlX + u * u * shootingStar.endX;
          const sy = inv * inv * shootingStar.startY + 2 * inv * u * shootingStar.ctrlY + u * u * shootingStar.endY;
          if (sparkles.length < MAX_SPARKLES) {
            sparkles.push({
              x: sx + (Math.random() - 0.5) * 10,
              y: sy + (Math.random() - 0.5) * 10,
              vx: (Math.random() - 0.5) * 18,
              vy: 10 + Math.random() * 18,
              size: 2 + Math.random() * 3.2,
              life: 0,
              maxLife: 0.45 + Math.random() * 0.35,
              hue: 46
            });
          }
        }
      } else {
        shootingStar.cooldown -= dt;
        if (shootingStar.cooldown <= 0) {
          triggerShootingStar();
        }
      }
    }

    // Floating dust motes
    for (let i = 0; i < DUST_MOTES.length; i++) {
      const m = DUST_MOTES[i];
      m.x += m.vx * dt * motionScale;
      m.y += m.vy * dt * motionScale;
      if (m.y < -60) { m.y = 840; m.x = (m.x + 193) % STAGE_W; }
      if (m.x < -10) m.x = STAGE_W + 10;
      if (m.x > STAGE_W + 10) m.x = -10;
    }

    // Interactive sparkles
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const s = sparkles[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        sparkles.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.96;
      s.vy += 42 * dt;
    }

    // Floating labels
    for (let i = floatingLabels.length - 1; i >= 0; i--) {
      const lbl = floatingLabels[i];
      lbl.life += dt;
      if (lbl.life >= lbl.maxLife) {
        floatingLabels.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // 9. RENDER HELPERS
  // =========================================================================
  function drawFourPointStar(x, y, radius, alpha, color = '#fff7d1') {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.translate(x, y);
    ctx.beginPath();
    const inner = radius * 0.24;
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? radius : inner;
      const a = (i * Math.PI) / 4;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawExtendedBackdrop() {
    // Seamless night-sky-to-straw vertical gradient filling any letterbox/portrait margins
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    const horizonRatio = Math.max(0.25, Math.min(0.88, (camera.offsetY + STAGE_H * 0.82 * camera.scale) / camera.cssH));
    grad.addColorStop(0, '#09152d');
    grad.addColorStop(Math.max(0.05, horizonRatio - 0.15), '#13284f');
    grad.addColorStop(horizonRatio, '#5e462b');
    grad.addColorStop(1, '#3b2b1a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Extra subtle twinkling stars in extended top sky (portrait) & side margins (ultrawide/landscape)
    if (camera.offsetY > 24 || camera.offsetX > 24) {
      ctx.save();
      ctx.scale(camera.dpr, camera.dpr);
      ctx.globalCompositeOperation = 'lighter';
      if (camera.offsetY > 24) {
        for (let i = 0; i < 24; i++) {
          const sx = ((i * 151 + 29) % Math.max(100, Math.floor(camera.cssW - 20))) + 10;
          const sy = ((i * 73 + 15) % Math.max(20, Math.floor(camera.offsetY + 20))) + 8;
          const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(elapsed * (1.3 + (i % 4) * 0.4) + i));
          drawFourPointStar(sx, sy, 1.4 + (i % 3) * 0.9, tw * 0.8);
        }
      }
      if (camera.offsetX > 24) {
        const skyLimit = Math.max(40, Math.floor(camera.cssH * 0.58));
        for (let i = 0; i < 14; i++) {
          const onLeft = i % 2 === 0;
          const marginW = Math.max(16, Math.floor(camera.offsetX - 8));
          const sx = onLeft
            ? 8 + ((i * 37) % marginW)
            : camera.cssW - marginW + ((i * 43) % marginW);
          const sy = 12 + ((i * 61) % skyLimit);
          const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(elapsed * (1.4 + (i % 3) * 0.5) + i * 1.3));
          drawFourPointStar(sx, sy, 1.3 + (i % 3) * 0.8, tw * 0.75);
        }
      }
      ctx.restore();
    }
  }

  function drawSkyAndStars() {
    const cloudsImg = images.clouds;
    if (cloudsImg) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      const drift = (elapsed * 9) % (STAGE_W + cloudsImg.width);
      ctx.drawImage(cloudsImg, drift - cloudsImg.width, 32, cloudsImg.width * 1.15, cloudsImg.height * 0.9);
      ctx.drawImage(cloudsImg, ((drift + 860) % (STAGE_W + cloudsImg.width)) - cloudsImg.width, 82, cloudsImg.width * 0.95, cloudsImg.height * 0.78);
      ctx.restore();
    }

    const clusterImg = images.star_cluster;
    if (clusterImg) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 + 0.28 * Math.sin(elapsed * 1.6);
      ctx.drawImage(clusterImg, 120, 48, 220, 152);
      ctx.globalAlpha = 0.3 + 0.28 * Math.sin(elapsed * 1.9 + 2.2);
      ctx.drawImage(clusterImg, 1210, 62, 230, 160);
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < BG_STARS.length; i++) {
      const st = BG_STARS[i];
      const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(elapsed * st.speed + st.phase));
      drawFourPointStar(st.x, st.y, st.size * (0.85 + 0.45 * tw), tw * 0.85);
    }
    ctx.restore();

    // Shooting star
    if (shootingStar.active && images.shooting_star) {
      const u = shootingStar.t;
      const inv = 1 - u;
      const sx = inv * inv * shootingStar.startX + 2 * inv * u * shootingStar.ctrlX + u * u * shootingStar.endX;
      const sy = inv * inv * shootingStar.startY + 2 * inv * u * shootingStar.ctrlY + u * u * shootingStar.endY;
      const dx = 2 * inv * (shootingStar.ctrlX - shootingStar.startX) + 2 * u * (shootingStar.endX - shootingStar.ctrlX);
      const dy = 2 * inv * (shootingStar.ctrlY - shootingStar.startY) + 2 * u * (shootingStar.endY - shootingStar.ctrlY);
      const angle = Math.atan2(dy, dx);
      const alpha = Math.sin(u * Math.PI);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, alpha * 1.15);
      ctx.translate(sx, sy);
      ctx.rotate(angle - Math.PI + 0.34);
      ctx.drawImage(images.shooting_star, -38, -91, 320, 115);
      ctx.restore();
    }

    // Bethlehem Star + warm beam toward stable
    const starPulse = 0.5 + 0.5 * Math.sin(elapsed * 2.4);
    const starBoost = BETHLEHEM_STAR.reactTime > 0
      ? Math.sin((BETHLEHEM_STAR.reactTime / BETHLEHEM_STAR.reactDuration) * Math.PI) * 0.45
      : 0;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beamGrad = ctx.createRadialGradient(
      BETHLEHEM_STAR.x, BETHLEHEM_STAR.y, 8,
      BETHLEHEM_STAR.x, BETHLEHEM_STAR.y + 230, 320
    );
    beamGrad.addColorStop(0, `rgba(255, 241, 185, ${0.26 + starPulse * 0.1 + starBoost * 0.25})`);
    beamGrad.addColorStop(0.5, `rgba(255, 224, 130, ${0.09 + starPulse * 0.04})`);
    beamGrad.addColorStop(1, 'rgba(255, 215, 110, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(BETHLEHEM_STAR.x - 16, BETHLEHEM_STAR.y);
    ctx.lineTo(BETHLEHEM_STAR.x + 16, BETHLEHEM_STAR.y);
    ctx.lineTo(BETHLEHEM_STAR.x + 250, 770);
    ctx.lineTo(BETHLEHEM_STAR.x - 250, 770);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (images.star_bethlehem) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(BETHLEHEM_STAR.x, BETHLEHEM_STAR.y);
      ctx.rotate(Math.sin(elapsed * 0.9) * 0.06);
      const sc = 1.02 + starPulse * 0.16 + starBoost;
      const w = images.star_bethlehem.width * sc;
      const h = images.star_bethlehem.height * sc;
      ctx.globalAlpha = 0.8 + starPulse * 0.2;
      ctx.drawImage(images.star_bethlehem, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  function drawTownAndLanternGlow() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < TOWN_WINDOWS.length; i++) {
      const tw = TOWN_WINDOWS[i];
      const f = 0.22 + 0.18 * Math.sin(elapsed * 2.8 + tw.p);
      const g = ctx.createRadialGradient(tw.x, tw.y, 1, tw.x, tw.y, 16);
      g.addColorStop(0, `rgba(255, 218, 132, ${f})`);
      g.addColorStop(1, 'rgba(255, 180, 70, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(tw.x, tw.y, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < LANTERNS.length; i++) {
      const l = LANTERNS[i];
      const flicker =
        0.55 * Math.sin(elapsed * 5.2 + l.phase) +
        0.3 * Math.sin(elapsed * 11.7 + l.phase * 1.9) +
        0.15 * Math.sin(elapsed * 19.3 + l.phase * 0.7);
      const intensity = 0.84 + flicker * 0.16;
      const rad = l.radius * (0.94 + flicker * 0.08);

      const grad = ctx.createRadialGradient(l.x, l.y, 6, l.x, l.y, rad);
      grad.addColorStop(0, `rgba(255, 224, 128, ${0.42 * intensity})`);
      grad.addColorStop(0.38, `rgba(255, 174, 62, ${0.22 * intensity})`);
      grad.addColorStop(1, 'rgba(255, 140, 30, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(l.x, l.y, rad, 0, Math.PI * 2);
      ctx.fill();

      if (images.lantern_glow) {
        const lw = images.lantern_glow.width * 0.56 * l.scale * (0.97 + flicker * 0.05);
        const lh = images.lantern_glow.height * 0.56 * l.scale * (0.97 + flicker * 0.05);
        ctx.globalAlpha = 0.52 * intensity;
        ctx.drawImage(images.lantern_glow, l.x - lw / 2, l.y - lh / 2, lw, lh);
        ctx.globalAlpha = 1;
      }
    }

    ctx.restore();
  }

  function drawActors() {
    for (let i = 0; i < ACTORS.length; i++) {
      const a = ACTORS[i];
      const img = images[a.sprite];
      if (!img) continue;

      const totalFrames = SPRITE_FRAMES[a.sprite] || 1;
      const cellW = img.width / totalFrames;
      const cellH = img.height;

      let frameIdx = a.frames[0];
      if (a.frames.length > 1) {
        if (a.reactTime > 0) {
          frameIdx = a.frames[Math.min(a.frames.length - 1, 1)];
        } else if (!reducedMotion) {
          const idx = Math.floor(elapsed * a.frameSpeed + a.phase) % a.frames.length;
          frameIdx = a.frames[idx];
        }
      }

      const breath = Math.sin(elapsed * a.breathSpeed + a.phase);
      let sx = 1 - breath * a.breathAmp * 0.45;
      let sy = 1 + breath * a.breathAmp;
      let rot = Math.sin(elapsed * a.breathSpeed * 0.65 + a.phase) * a.swayAmp;
      let offsetY = 0;

      if (a.reactTime > 0) {
        const p = 1 - a.reactTime / a.reactDuration;
        const bounce = Math.sin(p * Math.PI * 2.5) * Math.exp(-p * 3.0);
        const hop = Math.sin(Math.min(1, p * 2.2) * Math.PI);
        offsetY = -hop * 18;
        sx += bounce * 0.1;
        sy -= bounce * 0.09;
        rot += Math.sin(p * Math.PI * 3) * 0.075 * (1 - p);
      }

      const drawW = cellW * a.scale;
      const drawH = cellH * a.scale;

      a.bounds.x = a.x - drawW * 0.46;
      a.bounds.y = a.y - drawH * 0.96;
      a.bounds.w = drawW * 0.92;
      a.bounds.h = drawH * 0.98;

      // Grounded shadow
      ctx.save();
      ctx.fillStyle = 'rgba(28, 17, 7, 0.34)';
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - 4, drawW * 0.36, Math.max(8, drawW * 0.09), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Baby Jesus pulsing golden halo
      if (a.isJesus) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.1);
        const boost = a.reactTime > 0 ? 0.35 : 0;
        const haloR = 132 + pulse * 26 + boost * 40;
        const hx = a.x;
        const hy = a.y - drawH * 0.58;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const grad = ctx.createRadialGradient(hx, hy, 12, hx, hy, haloR);
        grad.addColorStop(0, `rgba(255, 248, 200, ${0.58 + pulse * 0.16 + boost * 0.2})`);
        grad.addColorStop(0.42, `rgba(255, 212, 105, ${0.28 + pulse * 0.1})`);
        grad.addColorStop(1, 'rgba(255, 190, 75, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hx, hy, haloR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Hover glow
      if (hoveredActor === a) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const hg = ctx.createRadialGradient(a.x, a.y - drawH * 0.48, 10, a.x, a.y - drawH * 0.48, drawW * 0.65);
        hg.addColorStop(0, 'rgba(255, 232, 155, 0.22)');
        hg.addColorStop(1, 'rgba(255, 210, 110, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(a.x, a.y - drawH * 0.48, drawW * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(a.x, a.y + offsetY);
      ctx.rotate(rot);
      ctx.scale(sx, sy);
      ctx.drawImage(
        img,
        frameIdx * cellW, 0, cellW, cellH,
        -drawW / 2, -drawH, drawW, drawH
      );
      ctx.restore();
    }
  }

  function drawAmbientDustAndSparkles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < DUST_MOTES.length; i++) {
      const m = DUST_MOTES[i];
      const alpha = 0.18 + 0.42 * (0.5 + 0.5 * Math.sin(elapsed * 2.2 + m.phase));
      ctx.fillStyle = `rgba(255, 234, 165, ${alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < sparkles.length; i++) {
      const s = sparkles[i];
      const progress = s.life / s.maxLife;
      const alpha = Math.max(0, 1 - progress * progress);
      const r = s.size * (1 - progress * 0.4);
      drawFourPointStar(s.x, s.y, r, alpha, `hsl(${s.hue}, 100%, 84%)`);
    }

    ctx.restore();

    for (let i = 0; i < floatingLabels.length; i++) {
      const lbl = floatingLabels[i];
      const p = lbl.life / lbl.maxLife;
      const alpha = p < 0.18 ? p / 0.18 : Math.max(0, 1 - (p - 0.18) / 0.82);
      const ly = lbl.y - p * 46;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(lbl.text).width;
      const pw = tw + 26;
      const ph = 34;

      ctx.fillStyle = 'rgba(13, 24, 48, 0.82)';
      ctx.strokeStyle = 'rgba(248, 212, 119, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(lbl.x - pw / 2, ly - ph / 2, pw, ph, 17);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fff3c4';
      ctx.fillText(lbl.text, lbl.x, ly + 1);
      ctx.restore();
    }
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawExtendedBackdrop();

    // Transform into logical 1600x900 stage space using responsive camera
    const s = camera.scale * camera.dpr;
    const ox = camera.offsetX * camera.dpr;
    const oy = camera.offsetY * camera.dpr;

    ctx.save();
    ctx.setTransform(s, 0, 0, s, ox, oy);

    // 1. Clean 16:9 background
    if (images.bg_clean) {
      ctx.drawImage(images.bg_clean, 0, 0, STAGE_W, STAGE_H);
      // Soft edge fade at top & bottom of bg_clean when extended sky/ground is visible
      if (camera.offsetY > 2) {
        const topFade = ctx.createLinearGradient(0, -10, 0, 68);
        topFade.addColorStop(0, 'rgba(13, 28, 60, 1)');
        topFade.addColorStop(1, 'rgba(13, 28, 60, 0)');
        ctx.fillStyle = topFade;
        ctx.fillRect(0, -10, STAGE_W, 78);

        const botFade = ctx.createLinearGradient(0, STAGE_H - 55, 0, STAGE_H + 10);
        botFade.addColorStop(0, 'rgba(65, 47, 28, 0)');
        botFade.addColorStop(1, 'rgba(65, 47, 28, 0.95)');
        ctx.fillStyle = botFade;
        ctx.fillRect(0, STAGE_H - 55, STAGE_W, 65);
      }
      // Soft side blend when lateral night-sky margins are visible (ultrawide / mobile landscape)
      if (camera.offsetX > 2) {
        const leftFade = ctx.createLinearGradient(-4, 0, 64, 0);
        leftFade.addColorStop(0, 'rgba(13, 28, 60, 0.88)');
        leftFade.addColorStop(1, 'rgba(13, 28, 60, 0)');
        ctx.fillStyle = leftFade;
        ctx.fillRect(-4, 0, 68, STAGE_H);

        const rightFade = ctx.createLinearGradient(STAGE_W - 64, 0, STAGE_W + 4, 0);
        rightFade.addColorStop(0, 'rgba(13, 28, 60, 0)');
        rightFade.addColorStop(1, 'rgba(13, 28, 60, 0.88)');
        ctx.fillStyle = rightFade;
        ctx.fillRect(STAGE_W - 64, 0, 68, STAGE_H);
      }
    }

    // 2. Sky, clouds, twinkling stars, shooting star & Bethlehem star
    drawSkyAndStars();

    // 3. Warm town windows & flickering lantern glow
    drawTownAndLanternGlow();

    // 4. Depth-sorted characters & animals (with Baby Jesus aura)
    drawActors();

    // 5. Floating stardust, festive sparkles & greeting bubbles
    drawAmbientDustAndSparkles();

    ctx.restore();
  }

  // =========================================================================
  // 10. ANIMATION LOOP (Clean start/stop, zero leaks)
  // =========================================================================
  function loop(timestamp) {
    if (isPaused) {
      rafId = null;
      return;
    }
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;

    update(dt);
    render();
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (rafId !== null) return;
    lastTimestamp = 0;
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // =========================================================================
  // 11. POINTER & TOUCH INTERACTION (Consistent across desktop & mobile)
  // =========================================================================
  function getStageCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    return {
      x: (cssX - camera.offsetX) / camera.scale,
      y: (cssY - camera.offsetY) / camera.scale
    };
  }

  function stageToCss(sx, sy) {
    return {
      x: sx * camera.scale + camera.offsetX,
      y: sy * camera.scale + camera.offsetY
    };
  }

  function hitTestActor(sx, sy, pad = 0) {
    for (let i = ACTORS.length - 1; i >= 0; i--) {
      const a = ACTORS[i];
      const b = a.bounds;
      if (sx >= b.x - pad && sx <= b.x + b.w + pad && sy >= b.y - pad && sy <= b.y + b.h + pad) {
        return a;
      }
    }
    return null;
  }

  function hitTestStar(sx, sy, pad = 0) {
    const dx = sx - BETHLEHEM_STAR.x;
    const dy = sy - BETHLEHEM_STAR.y;
    const r = BETHLEHEM_STAR.radius + pad;
    return dx * dx + dy * dy <= r * r;
  }

  function hideHint() {
    if (!hasInteracted) {
      hasInteracted = true;
      hintPillEl.classList.add('is-hidden');
    }
  }

  function handlePointerMove(e) {
    if (e.pointerType === 'touch') return;
    const { x, y } = getStageCoords(e.clientX, e.clientY);
    const actor = hitTestActor(x, y);
    const onStar = !actor && hitTestStar(x, y);
    hoveredActor = actor;

    if (actor || onStar) {
      canvas.classList.add('is-hovering');
      const label = actor ? actor.name : 'Estrella de Belén';
      const anchor = stageToCss(
        actor ? actor.x : BETHLEHEM_STAR.x,
        actor ? actor.bounds.y - 6 : BETHLEHEM_STAR.y - 54
      );
      tooltipEl.textContent = label;
      tooltipEl.style.left = `${anchor.x}px`;
      tooltipEl.style.top = `${Math.max(36, anchor.y)}px`;
      tooltipEl.classList.add('is-visible');
    } else {
      canvas.classList.remove('is-hovering');
      tooltipEl.classList.remove('is-visible');
    }
  }

  function handlePointerLeave() {
    hoveredActor = null;
    canvas.classList.remove('is-hovering');
    tooltipEl.classList.remove('is-visible');
  }

  function triggerInteractionAt(clientX, clientY, isTouch = false) {
    const { x, y } = getStageCoords(clientX, clientY);
    const touchPad = isTouch ? 18 : 0;
    const actor = hitTestActor(x, y, touchPad);

    if (actor) {
      hideHint();
      actor.reactTime = actor.reactDuration;
      const burstY = actor.y - actor.bounds.h * 0.55;
      spawnSparkles(actor.x, burstY, actor.isJesus ? 26 : 16, actor.isJesus ? 1.25 : 0.95);
      spawnFloatingLabel(actor.x, actor.bounds.y - 10, actor.greeting);
      playChime(actor.note);
      if (isPaused) render();
      return;
    }

    if (hitTestStar(x, y, touchPad)) {
      hideHint();
      BETHLEHEM_STAR.reactTime = BETHLEHEM_STAR.reactDuration;
      spawnSparkles(BETHLEHEM_STAR.x, BETHLEHEM_STAR.y, 28, 1.45);
      spawnFloatingLabel(BETHLEHEM_STAR.x, BETHLEHEM_STAR.y - 60, '✨ Estrella de Belén');
      triggerShootingStar();
      playChime(783.99);
      if (isPaused) render();
      return;
    }

    if (y < 440) {
      hideHint();
      spawnSparkles(x, y, 10, 0.7);
      playChime(880.0);
      if (isPaused) render();
    }
  }

  function handlePointerDown(e) {
    triggerInteractionAt(e.clientX, e.clientY, e.pointerType === 'touch');
  }

  function handleTouchStartFallback(e) {
    if (!e.touches || !e.touches.length) return;
    const t = e.touches[0];
    triggerInteractionAt(t.clientX, t.clientY, true);
  }

  // =========================================================================
  // 12. CONTROLS (Pause/Play, Sound, Fullscreen, Replay, Accessibility)
  // =========================================================================
  function togglePlayPause() {
    isPaused = !isPaused;
    btnPlayPause.classList.toggle('is-paused', isPaused);
    btnPlayPause.setAttribute('aria-pressed', String(isPaused));
    btnPlayPause.setAttribute('aria-label', isPaused ? 'Reproducir animación' : 'Pausar animación');
    const lbl = btnPlayPause.querySelector('.ctrl-label');
    if (lbl) lbl.textContent = isPaused ? 'Reproducir' : 'Pausar';

    if (isPaused) {
      stopLoop();
    } else {
      startLoop();
    }
  }

  function toggleSound() {
    isMuted = !isMuted;
    btnSound.classList.toggle('is-muted', isMuted);
    btnSound.setAttribute('aria-pressed', String(isMuted));
    btnSound.setAttribute('aria-label', isMuted ? 'Activar efectos de sonido' : 'Silenciar efectos de sonido');
  }

  function toggleFullscreen() {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsEl) {
      if (stageEl.requestFullscreen) stageEl.requestFullscreen().catch(() => { });
      else if (stageEl.webkitRequestFullscreen) stageEl.webkitRequestFullscreen();
    } else {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => { });
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
  }

  function syncFullscreenBtn() {
    const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    btnFullscreen.classList.toggle('is-fullscreen', isFs);
    btnFullscreen.setAttribute('aria-pressed', String(isFs));
    btnFullscreen.setAttribute('aria-label', isFs ? 'Salir de pantalla completa' : 'Pantalla completa');
    const lbl = btnFullscreen.querySelector('.ctrl-label');
    if (lbl) lbl.textContent = isFs ? 'Salir' : 'Pantalla Completa';
    requestAnimationFrame(() => {
      resizeCanvas();
      if (isPaused) render();
    });
  }

  // =========================================================================
  // 13. PRELOADER & INITIALIZATION
  // =========================================================================
  async function preloadAssets() {
    const entries = Object.entries(ASSET_PATHS);
    let loaded = 0;

    const updateProgress = () => {
      const pct = Math.round((loaded / entries.length) * 100);
      preloaderFillEl.style.width = `${pct}%`;
      preloaderTextEl.textContent = `Preparando escena... ${pct}%`;
    };

    await Promise.all(
      entries.map(([key, src]) =>
        new Promise((resolve) => {
          const img = new Image();
          img.decoding = 'async';
          img.onload = async () => {
            if (img.decode) {
              try { await img.decode(); } catch { /* ignore */ }
            }
            images[key] = img;
            loaded++;
            updateProgress();
            resolve();
          };
          img.onerror = () => {
            console.error(`Error cargando asset: ${src}`);
            loaded++;
            updateProgress();
            resolve();
          };
          img.src = src;
        })
      )
    );
  }

  async function init() {
    resizeCanvas();
    const handleResize = () => {
      resizeCanvas();
      if (isPaused) render();
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', () => setTimeout(handleResize, 120));
    document.addEventListener('fullscreenchange', syncFullscreenBtn);
    document.addEventListener('webkitfullscreenchange', syncFullscreenBtn);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoop();
      } else if (!isPaused) {
        startLoop();
      }
    });

    if (reducedMotionQuery.addEventListener) {
      reducedMotionQuery.addEventListener('change', (e) => {
        reducedMotion = e.matches;
      });
    }

    if (window.PointerEvent) {
      canvas.addEventListener('pointermove', handlePointerMove);
      canvas.addEventListener('pointerleave', handlePointerLeave);
      canvas.addEventListener('pointerdown', handlePointerDown);
    } else {
      canvas.addEventListener('touchstart', handleTouchStartFallback, { passive: true });
      canvas.addEventListener('mousedown', handlePointerDown);
    }

    btnPlayPause.addEventListener('click', togglePlayPause);
    btnSound.addEventListener('click', toggleSound);
    btnFullscreen.addEventListener('click', toggleFullscreen);
    btnReplay.addEventListener('click', replaySequence);

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault();
        togglePlayPause();
      }
    });

    await preloadAssets();

    render();
    preloaderEl.classList.add('is-done');
    if (new URLSearchParams(window.location.search).get('finale') === '1') {
      showFinale();
    } else {
      // Guaranteed trigger after FINALE_DELAY_SEC even if rAF is throttled
      window.setTimeout(() => {
        if (!isPaused && !finaleVisible) showFinale();
      }, FINALE_DELAY_SEC * 1000);
    }
    startLoop();
  }

  init();
})();
