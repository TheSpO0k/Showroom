/**
 * ============================================================================
 * EXPERIENCIA NAVIDEÑA INMERSIVA — CONTROLADOR PRINCIPAL (script.js)
 * ============================================================================
 * Arquitectura modular en Vanilla JS (sin dependencias ni pasos de compilación):
 *  1. EXPERIENCE_CONFIG   -> Rutas de medios y tiempos personalizables.
 *  2. StarfieldEngine     -> Cielo nocturno estrellado con parpadeo orgánico.
 *  3. SnowEngine          -> Nieve continua en paralelo (3 capas de profundidad).
 *  4. ShootingStarEngine  -> Estrella fugaz parabólica + explosión de luz y chispas.
 *  5. AmbientSoundSynth   -> Destellos sonoros opcionales con Web Audio API.
 *  6. ExperienceController-> Secuencia completa: Inicio -> Imagen -> Video -> Cierre.
 * ============================================================================
 */

'use strict';

/* ============================================================================
   1. CONFIGURACIÓN PRINCIPAL (FÁCIL INTEGRACIÓN DE TUS ARCHIVOS)
   ============================================================================ */
const EXPERIENCE_CONFIG = {
  media: {
    // Reemplaza estos archivos dentro de la carpeta /assets o cambia las rutas aquí:
    nativityImage: 'assets/nacimiento.jpeg',
    nativityVideo: 'assets/nacimiento-veo3.mp4',
  },
  timings: {
    // Tiempo (ms) que permanece visible la imagen del nacimiento antes de iniciar el video
    imageHoldMs: 2200,
    // Duración simulada (ms) si aún no has colocado tu video Veo 3 en assets/
    demoVideoDurationMs: 6500,
    // Tiempo (ms) del desvanecimiento de la escena principal antes de la estrella fugaz
    sceneExitBeforeStarMs: 650,
    // Duración (ms) del recorrido de la estrella fugaz antes de estallar
    shootingStarFlightMs: 1450,
    // Retardo (ms) tras el estallido para revelar "¡Feliz Navidad!" sobre el resplandor
    finaleMessageDelayMs: 420,
  },
  visuals: {
    maxStars: 165,
    maxSnowflakesDesktop: 150,
    maxSnowflakesMobile: 75,
  },
};

/* ============================================================================
   UTILIDADES DE CANVAS (ALTA RESOLUCIÓN / RETINA)
   ============================================================================ */
function resizeCanvasToViewport(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

/* ============================================================================
   2. MOTOR DE CIELO ESTRELLADO (StarfieldEngine)
   ============================================================================ */
class StarfieldEngine {
  constructor(canvas, maxStars) {
    this.canvas = canvas;
    this.maxStars = maxStars;
    this.stars = [];
    this.width = 0;
    this.height = 0;
    this.ctx = null;

    this.resize();
  }

  resize() {
    const { ctx, width, height } = resizeCanvasToViewport(this.canvas);
    this.ctx = ctx;
    this.width = width;
    this.height = height;
    this.populate();
  }

  populate() {
    const areaFactor = Math.min(1, (this.width * this.height) / (1440 * 900));
    const count = Math.max(60, Math.floor(this.maxStars * Math.max(0.55, areaFactor)));
    const palette = [
      '255, 255, 255', // Blanco estrella
      '255, 242, 206', // Dorado suave
      '210, 228, 255', // Azul estelar
    ];

    this.stars = Array.from({ length: count }, () => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      radius: Math.random() * 1.45 + 0.35,
      baseAlpha: Math.random() * 0.55 + 0.2,
      twinkleSpeed: Math.random() * 2.2 + 0.6,
      phase: Math.random() * Math.PI * 2,
      color: palette[Math.floor(Math.random() * palette.length)],
      isBright: Math.random() > 0.9,
    }));
  }

  render(timeSeconds) {
    const { ctx, width, height } = this;
    ctx.clearRect(0, 0, width, height);

    for (const star of this.stars) {
      const wave = 0.5 + 0.5 * Math.sin(timeSeconds * star.twinkleSpeed + star.phase);
      const alpha = Math.min(1, star.baseAlpha + wave * 0.45);

      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${star.color}, ${alpha.toFixed(3)})`;
      ctx.fill();

      // Destello en cruz sutil para las estrellas más luminosas
      if (star.isBright && wave > 0.65) {
        const ray = star.radius * 4.2 * wave;
        ctx.strokeStyle = `rgba(${star.color}, ${(alpha * 0.38).toFixed(3)})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(star.x - ray, star.y);
        ctx.lineTo(star.x + ray, star.y);
        ctx.moveTo(star.x, star.y - ray);
        ctx.lineTo(star.x, star.y + ray);
        ctx.stroke();
      }
    }
  }
}

/* ============================================================================
   3. MOTOR DE NIEVE CONTINUA (SnowEngine)
   Cae ininterrumpidamente sobre toda la experiencia con 3 planos de profundidad.
   ============================================================================ */
class SnowEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.flakes = [];
    this.width = 0;
    this.height = 0;
    this.ctx = null;

    this.resize();
  }

  resize() {
    const { ctx, width, height } = resizeCanvasToViewport(this.canvas);
    this.ctx = ctx;
    this.width = width;
    this.height = height;
    this.populate();
  }

  createFlake(randomY = false) {
    // 0 = fondo lejano, 1 = plano medio, 2 = primer plano suave
    const depth = Math.random();
    const radius = depth < 0.55
      ? 0.9 + Math.random() * 1.1
      : depth < 0.88
        ? 1.9 + Math.random() * 1.4
        : 3.1 + Math.random() * 1.6;

    return {
      x: Math.random() * this.width,
      y: randomY ? Math.random() * this.height : -10 - Math.random() * 40,
      radius,
      speedY: 18 + depth * 46 + Math.random() * 14,
      driftAmp: 10 + depth * 24,
      driftFreq: 0.35 + Math.random() * 0.55,
      wind: -6 + Math.random() * 14,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.28 + depth * 0.58,
      softGlow: depth > 0.82,
    };
  }

  populate() {
    const isMobile = this.width < 768;
    const targetCount = isMobile
      ? EXPERIENCE_CONFIG.visuals.maxSnowflakesMobile
      : EXPERIENCE_CONFIG.visuals.maxSnowflakesDesktop;

    this.flakes = Array.from({ length: targetCount }, () => this.createFlake(true));
  }

  updateAndRender(dt, timeSeconds) {
    const { ctx, width, height } = this;
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < this.flakes.length; i++) {
      const f = this.flakes[i];
      f.y += f.speedY * dt;
      f.x += (f.wind + Math.sin(timeSeconds * f.driftFreq + f.phase) * f.driftAmp * 0.55) * dt;

      // Reciclaje continuo de copos al salir de pantalla
      if (f.y > height + 12) {
        this.flakes[i] = this.createFlake(false);
        continue;
      }
      if (f.x > width + 16) f.x = -12;
      if (f.x < -16) f.x = width + 12;

      if (f.softGlow) {
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius * 2.1);
        grad.addColorStop(0, `rgba(255, 255, 255, ${f.alpha.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(235, 244, 255, ${(f.alpha * 0.45).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * 2.1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(248, 252, 255, ${f.alpha.toFixed(3)})`;
        ctx.fill();
      }
    }
  }
}

/* ============================================================================
   4. MOTOR DE ESTRELLA FUGAZ Y ESTALLIDO FINAL (ShootingStarEngine)
   ============================================================================ */
class ShootingStarEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = null;
    this.width = 0;
    this.height = 0;

    this.mode = 'idle'; // 'idle' | 'flight' | 'burst'
    this.elapsed = 0;
    this.flightDuration = EXPERIENCE_CONFIG.timings.shootingStarFlightMs / 1000;
    this.trail = [];
    this.sparks = [];
    this.shockwave = null;
    this.flashAlpha = 0;
    this.starFlareAlpha = 0;
    this.burstCenter = { x: 0, y: 0 };
    this.onBurstCallback = null;

    this.resize();
  }

  resize() {
    const { ctx, width, height } = resizeCanvasToViewport(this.canvas);
    this.ctx = ctx;
    this.width = width;
    this.height = height;
    this.burstCenter = { x: width * 0.5, y: height * 0.43 };
  }

  reset() {
    this.mode = 'idle';
    this.elapsed = 0;
    this.trail = [];
    this.sparks = [];
    this.shockwave = null;
    this.flashAlpha = 0;
    this.starFlareAlpha = 0;
    this.onBurstCallback = null;
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  launch(onBurstCallback) {
    this.reset();
    this.mode = 'flight';
    this.elapsed = 0;
    this.onBurstCallback = onBurstCallback;
    this.burstCenter = { x: this.width * 0.5, y: this.height * 0.43 };

    // Puntos de control de la trayectoria parabólica (Bézier cuadrática)
    this.p0 = { x: -this.width * 0.06, y: this.height * 0.72 };
    this.p1 = { x: this.width * 0.22, y: this.height * 0.14 };
    this.p2 = { x: this.burstCenter.x, y: this.burstCenter.y };
  }

  getQuadraticPoint(t) {
    const inv = 1 - t;
    return {
      x: inv * inv * this.p0.x + 2 * inv * t * this.p1.x + t * t * this.p2.x,
      y: inv * inv * this.p0.y + 2 * inv * t * this.p1.y + t * t * this.p2.y,
    };
  }

  triggerBurst() {
    this.mode = 'burst';
    this.elapsed = 0;
    this.flashAlpha = 0.95;
    this.starFlareAlpha = 1;
    this.shockwave = {
      radius: 10,
      maxRadius: Math.min(this.width, this.height) * 0.55,
      alpha: 0.9,
    };

    // Generar partículas doradas y blancas que estallan en todas direcciones
    const sparkColors = ['#ffffff', '#fff6d6', '#fce08b', '#f5c24c', '#ffdd99'];
    const totalSparks = this.width < 768 ? 95 : 145;

    for (let i = 0; i < totalSparks; i++) {
      const angle = (Math.PI * 2 * i) / totalSparks + (Math.random() - 0.5) * 0.25;
      const speed = 75 + Math.pow(Math.random(), 0.75) * 360;
      this.sparks.push({
        x: this.burstCenter.x,
        y: this.burstCenter.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 0.965 + Math.random() * 0.02,
        gravity: 22 + Math.random() * 28,
        size: 1.2 + Math.random() * 2.8,
        alpha: 1,
        decay: 0.24 + Math.random() * 0.36,
        color: sparkColors[Math.floor(Math.random() * sparkColors.length)],
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }

    if (typeof this.onBurstCallback === 'function') {
      this.onBurstCallback();
      this.onBurstCallback = null;
    }
  }

  updateAndRender(dt, timeSeconds) {
    if (this.mode === 'idle') return;

    const { ctx, width, height } = this;
    ctx.clearRect(0, 0, width, height);

    // ------------------------------------------------------------------------
    // FASE A: VUELO DE LA ESTRELLA FUGAZ
    // ------------------------------------------------------------------------
    if (this.mode === 'flight') {
      this.elapsed += dt;
      const linearT = Math.min(1, this.elapsed / this.flightDuration);
      // Curva de aceleración suave hacia el centro
      const easedT = 1 - Math.pow(1 - linearT, 2.2);
      const pos = this.getQuadraticPoint(easedT);

      this.trail.push({ x: pos.x, y: pos.y, age: 0 });
      if (this.trail.length > 34) this.trail.shift();

      // Polvo de estrellas que se desprende de la cola
      for (let i = 0; i < 2; i++) {
        this.sparks.push({
          x: pos.x + (Math.random() - 0.5) * 6,
          y: pos.y + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 32 - 18,
          vy: (Math.random() - 0.5) * 32 + 12,
          drag: 0.96,
          gravity: 16,
          size: 0.9 + Math.random() * 1.6,
          alpha: 0.9,
          decay: 1.15 + Math.random() * 0.7,
          color: Math.random() > 0.4 ? '#fff4cf' : '#f5d076',
          twinklePhase: Math.random() * Math.PI * 2,
        });
      }

      // Dibujar estela luminosa continua
      if (this.trail.length > 1) {
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 1; i < this.trail.length; i++) {
          const prev = this.trail[i - 1];
          const curr = this.trail[i];
          const ratio = i / this.trail.length;

          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = `rgba(255, 241, 198, ${(ratio * 0.85).toFixed(3)})`;
          ctx.lineWidth = ratio * 5.2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Cabeza incandescente de la estrella fugaz
      this.drawStarCore(pos.x, pos.y, 26, 1);

      if (linearT >= 1) {
        this.triggerBurst();
      }
    }

    // ------------------------------------------------------------------------
    // FASE B: ESTALLIDO EN RESPLANDOR BRILLANTE
    // ------------------------------------------------------------------------
    if (this.mode === 'burst') {
      this.elapsed += dt;

      // Destello radial inicial que se funde con el resplandor CSS
      if (this.flashAlpha > 0.005) {
        const flashRadius = Math.max(width, height) * 0.65;
        const grad = ctx.createRadialGradient(
          this.burstCenter.x,
          this.burstCenter.y,
          0,
          this.burstCenter.x,
          this.burstCenter.y,
          flashRadius
        );
        grad.addColorStop(0, `rgba(255, 253, 240, ${this.flashAlpha.toFixed(3)})`);
        grad.addColorStop(0.25, `rgba(250, 218, 128, ${(this.flashAlpha * 0.65).toFixed(3)})`);
        grad.addColorStop(0.65, `rgba(218, 158, 52, ${(this.flashAlpha * 0.16).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(218, 158, 52, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        this.flashAlpha *= Math.pow(0.26, dt);
      }

      // Onda expansiva circular de luz
      if (this.shockwave && this.shockwave.alpha > 0.01) {
        this.shockwave.radius += (this.shockwave.maxRadius - this.shockwave.radius) * Math.min(1, dt * 3.4);
        this.shockwave.alpha *= Math.pow(0.18, dt);

        ctx.save();
        ctx.beginPath();
        ctx.arc(this.burstCenter.x, this.burstCenter.y, this.shockwave.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 245, 205, ${this.shockwave.alpha.toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }

      // Cruz de luz (estrella de Belén brillante) que se desvanece suavemente
      if (this.starFlareAlpha > 0.01) {
        this.drawStarFlare(this.burstCenter.x, this.burstCenter.y, this.starFlareAlpha, timeSeconds);
        this.starFlareAlpha *= Math.pow(0.42, dt);
      }
    }

    // ------------------------------------------------------------------------
    // ACTUALIZACIÓN Y RENDER DE TODAS LAS CHISPAS (Estela + Explosión)
    // ------------------------------------------------------------------------
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      const damping = Math.pow(s.drag, dt * 60);
      s.vx *= damping;
      s.vy = s.vy * damping + s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.alpha -= s.decay * dt;

      if (s.alpha <= 0.01) {
        this.sparks.splice(i, 1);
        continue;
      }

      const twinkle = 0.7 + 0.3 * Math.sin(timeSeconds * 11 + s.twinklePhase);
      ctx.globalAlpha = Math.max(0, Math.min(1, s.alpha * twinkle));
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Cuando ya se extinguieron todas las partículas y el destello, volver a reposo
    if (
      this.mode === 'burst' &&
      this.sparks.length === 0 &&
      this.flashAlpha <= 0.006 &&
      this.starFlareAlpha <= 0.012
    ) {
      this.mode = 'idle';
      ctx.clearRect(0, 0, width, height);
    }
  }

  drawStarCore(x, y, radius, alpha) {
    const { ctx } = this;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(0.28, `rgba(255, 242, 195, ${(alpha * 0.9).toFixed(3)})`);
    grad.addColorStop(0.65, `rgba(245, 200, 95, ${(alpha * 0.35).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(245, 200, 95, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  drawStarFlare(x, y, alpha, timeSeconds) {
    const { ctx } = this;
    const mainRay = Math.min(this.width, this.height) * 0.24 * (0.65 + (1 - alpha) * 0.6);
    const minorRay = mainRay * 0.45;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(timeSeconds * 0.15);
    ctx.globalCompositeOperation = 'lighter';

    // Rayos principales en cruz
    const drawCross = (length, thickness, opacity) => {
      const gradH = ctx.createLinearGradient(-length, 0, length, 0);
      gradH.addColorStop(0, 'rgba(255, 245, 210, 0)');
      gradH.addColorStop(0.5, `rgba(255, 252, 235, ${opacity.toFixed(3)})`);
      gradH.addColorStop(1, 'rgba(255, 245, 210, 0)');

      ctx.fillStyle = gradH;
      ctx.beginPath();
      ctx.ellipse(0, 0, length, thickness, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, length, thickness, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(-Math.PI / 2);
    };

    drawCross(mainRay, 3.5, alpha * 0.9);
    ctx.rotate(Math.PI / 4);
    drawCross(minorRay, 2, alpha * 0.55);

    ctx.restore();
  }
}

/* ============================================================================
   5. DESTELLOS SONOROS SUTILES (Web Audio API — Sin archivos externos)
   ============================================================================ */
class AmbientSoundSynth {
  constructor() {
    this.ctx = null;
    this.isMuted = false;
  }

  ensureContext() {
    if (this.isMuted) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => { });
    }
    return this.ctx;
  }

  playTone(freq, startOffset, duration, volume = 0.045) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  // Acorde cálido al iniciar la experiencia
  playIntroChime() {
    if (this.isMuted) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      this.playTone(freq, idx * 0.11, 2.2, 0.032);
    });
  }

  // Destello cristalino al estallar la estrella fugaz
  playStarburstChime() {
    if (this.isMuted) return;
    [783.99, 987.77, 1174.66, 1567.98, 2093.0].forEach((freq, idx) => {
      this.playTone(freq, idx * 0.075, 2.6, 0.028);
    });
  }
}

/* ============================================================================
   6. CONTROLADOR DE LA EXPERIENCIA COMPLETA (ExperienceController)
   ============================================================================ */
class ExperienceController {
  constructor() {
    // Referencias del DOM
    this.dom = {
      screenStart: document.getElementById('screen-start'),
      screenFinale: document.getElementById('screen-finale'),
      sceneMain: document.getElementById('scene-main'),
      nativityImage: document.getElementById('nativity-image'),
      nativityFallback: document.getElementById('nativity-fallback'),
      nativityVideo: document.getElementById('nativity-video'),
      candleGlow: document.getElementById('candle-glow-overlay'),
      burstGlow: document.getElementById('burst-glow'),
      btnPlay: document.getElementById('btn-play'),
      btnReplay: document.getElementById('btn-replay'),
      btnSound: document.getElementById('btn-sound'),
      iconSoundOn: document.getElementById('icon-sound-on'),
      iconSoundOff: document.getElementById('icon-sound-off'),
      progressContainer: document.getElementById('progress-container'),
      progressBar: document.getElementById('progress-bar'),
    };

    // Motores gráficos y sonoros
    this.starfield = new StarfieldEngine(
      document.getElementById('starfield-canvas'),
      EXPERIENCE_CONFIG.visuals.maxStars
    );
    this.snow = new SnowEngine(document.getElementById('snow-canvas'));
    this.shootingStar = new ShootingStarEngine(document.getElementById('finale-canvas'));
    this.sound = new AmbientSoundSynth();

    // Estado interno
    this.state = 'IDLE'; // IDLE | INTRO_IMAGE | PLAYING_VIDEO | FINALE_STAR | FINALE_MESSAGE
    this.hasCustomVideo = false;
    this.hasCustomImage = false;
    this.timers = [];
    this.progressAnimId = null;
    this.lastFrameTime = performance.now();

    this.setupMediaSources();
    this.bindEvents();
    this.startRenderLoop();
  }

  /**
   * Configura las rutas desde EXPERIENCE_CONFIG y detecta automáticamente
   * si el usuario ya colocó su imagen y su video en /assets.
   */
  setupMediaSources() {
    const { nativityImage, nativityVideo, nativityFallback } = this.dom;

    // 1. Detección automática de la imagen del nacimiento
    const onImageReady = () => {
      if (nativityImage.naturalWidth > 0) {
        this.hasCustomImage = true;
        nativityImage.classList.add('is-loaded');
        nativityFallback.classList.add('hidden');
      }
    };

    nativityImage.addEventListener('load', onImageReady);
    nativityImage.addEventListener('error', () => {
      this.hasCustomImage = false;
      nativityImage.classList.remove('is-loaded');
      nativityFallback.classList.remove('hidden');
    });

    if (nativityImage.getAttribute('src') !== EXPERIENCE_CONFIG.media.nativityImage) {
      nativityImage.src = EXPERIENCE_CONFIG.media.nativityImage;
    } else if (nativityImage.complete && nativityImage.naturalWidth > 0) {
      onImageReady();
    }

    // 2. Detección automática del video Veo 3 (incluye verificación inmediata por si ya cargó en caché)
    const markVideoReady = () => {
      if (nativityVideo.readyState >= 1 && isFinite(nativityVideo.duration) && nativityVideo.duration > 0) {
        this.hasCustomVideo = true;
      }
    };

    const sourceEl = nativityVideo.querySelector('source');
    if (sourceEl && sourceEl.getAttribute('src') !== EXPERIENCE_CONFIG.media.nativityVideo) {
      sourceEl.src = EXPERIENCE_CONFIG.media.nativityVideo;
      nativityVideo.load();
    } else {
      markVideoReady();
    }

    nativityVideo.addEventListener('loadedmetadata', markVideoReady);
    nativityVideo.addEventListener('canplay', markVideoReady);

    nativityVideo.addEventListener('error', () => {
      this.hasCustomVideo = false;
    });
    if (sourceEl) {
      sourceEl.addEventListener('error', () => {
        this.hasCustomVideo = false;
      });
    }

    // Transición al cierre exactamente cuando termina el video
    nativityVideo.addEventListener('ended', () => {
      if (this.state === 'PLAYING_VIDEO') {
        this.transitionToFinale();
      }
    });
  }

  bindEvents() {
    this.dom.btnPlay.addEventListener('click', () => this.startExperience());
    this.dom.btnReplay.addEventListener('click', () => this.replayExperience());
    this.dom.btnSound.addEventListener('click', () => this.toggleSound());

    // Adaptación responsive de los 3 lienzos Canvas
    let resizeDebounce = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeDebounce);
      resizeDebounce = setTimeout(() => {
        this.starfield.resize();
        this.snow.resize();
        this.shootingStar.resize();
      }, 120);
    });
  }

  toggleSound() {
    this.sound.isMuted = !this.sound.isMuted;
    this.dom.nativityVideo.muted = this.sound.isMuted;
    this.dom.iconSoundOn.classList.toggle('hidden', this.sound.isMuted);
    this.dom.iconSoundOff.classList.toggle('hidden', !this.sound.isMuted);
  }

  schedule(fn, delayMs) {
    const id = window.setTimeout(fn, delayMs);
    this.timers.push(id);
    return id;
  }

  clearAllTimers() {
    while (this.timers.length > 0) {
      clearTimeout(this.timers.pop());
    }
    if (this.progressAnimId) {
      cancelAnimationFrame(this.progressAnimId);
      this.progressAnimId = null;
    }
  }

  /**
   * PASO 1: Al hacer clic en "Play", oculta el inicio y hace fade-in al nacimiento.
   */
  startExperience() {
    if (this.state !== 'IDLE') return;
    this.sound.playIntroChime();

    // Ocultar pantalla de inicio suavemente
    this.dom.screenStart.classList.add('is-hidden');
    this.dom.screenStart.setAttribute('aria-hidden', 'true');

    this.runMainSceneSequence();
  }

  /**
   * Ejecuta la secuencia principal:
   * Imagen del nacimiento (fade-in) -> Video Veo 3 (o animación cálida de vista previa) -> Estrella fugaz.
   */
  runMainSceneSequence() {
    this.clearAllTimers();
    this.state = 'INTRO_IMAGE';

    const { sceneMain, nativityVideo, candleGlow, progressContainer, progressBar } = this.dom;

    // Reiniciar video por si viene de "Volver a ver"
    nativityVideo.pause();
    try {
      nativityVideo.currentTime = 0;
    } catch (_) {
      // Ignorar si aún no hay metadata cargada
    }
    nativityVideo.classList.remove('is-playing');
    nativityVideo.muted = this.sound.isMuted;

    // Mostrar escena principal con transición suave (fade-in)
    sceneMain.classList.add('is-visible', 'is-breathing');
    sceneMain.setAttribute('aria-hidden', 'false');
    candleGlow.classList.add('is-active');

    // Calcular duración total estimada para la barra de progreso cinematográfica
    const videoDurationMs = this.hasCustomVideo && isFinite(nativityVideo.duration)
      ? nativityVideo.duration * 1000
      : EXPERIENCE_CONFIG.timings.demoVideoDurationMs;
    const totalSceneMs = EXPERIENCE_CONFIG.timings.imageHoldMs + videoDurationMs;

    progressContainer.style.opacity = '1';
    this.animateProgressBar(totalSceneMs);

    // PASO 2: Tras mostrar la imagen fija, reproducir el video Veo 3 automáticamente
    this.schedule(() => {
      this.playNativityVideo();
    }, EXPERIENCE_CONFIG.timings.imageHoldMs);
  }

  playNativityVideo() {
    this.state = 'PLAYING_VIDEO';
    const { nativityVideo } = this.dom;

    if (!this.hasCustomVideo && nativityVideo.readyState >= 1 && nativityVideo.duration > 0) {
      this.hasCustomVideo = true;
    }

    if (this.hasCustomVideo) {
      nativityVideo.classList.add('is-playing');
      const playPromise = nativityVideo.play();

      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Si el navegador exige silencio para autoplay, reintentar en silencio
          nativityVideo.muted = true;
          nativityVideo.play().catch(() => {
            this.runDemoVideoFallback();
          });
        });
      }
    } else {
      // Modo vista previa automático mientras se agregan tus archivos en /assets
      this.runDemoVideoFallback();
    }
  }

  runDemoVideoFallback() {
    this.schedule(() => {
      if (this.state === 'PLAYING_VIDEO') {
        this.transitionToFinale();
      }
    }, EXPERIENCE_CONFIG.timings.demoVideoDurationMs);
  }

  animateProgressBar(totalDurationMs) {
    const startTime = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - startTime) / totalDurationMs);
      this.dom.progressBar.style.width = `${(progress * 100).toFixed(2)}%`;

      if (progress < 1 && (this.state === 'INTRO_IMAGE' || this.state === 'PLAYING_VIDEO')) {
        this.progressAnimId = requestAnimationFrame(step);
      }
    };
    this.progressAnimId = requestAnimationFrame(step);
  }

  /**
   * PASO 4: Transición suave al cielo nocturno y lanzamiento de la estrella fugaz.
   */
  transitionToFinale() {
    this.clearAllTimers();
    this.state = 'FINALE_STAR';

    const { sceneMain, candleGlow, progressContainer, progressBar } = this.dom;

    // Desvanecer la escena del nacimiento y ocultar barra de progreso
    sceneMain.classList.remove('is-visible');
    candleGlow.classList.remove('is-active');
    progressBar.style.width = '100%';
    progressContainer.style.opacity = '0';

    this.schedule(() => {
      sceneMain.classList.remove('is-breathing');
      sceneMain.setAttribute('aria-hidden', 'true');
      this.dom.nativityVideo.pause();
      this.dom.nativityVideo.classList.remove('is-playing');

      // Lanzar la estrella fugaz que cruza el cielo y estalla en resplandor
      this.shootingStar.launch(() => this.onStarburstPeak());
    }, EXPERIENCE_CONFIG.timings.sceneExitBeforeStarMs);
  }

  /**
   * PASO 5: Al estallar la estrella, encender el resplandor y mostrar "¡Feliz Navidad!".
   */
  onStarburstPeak() {
    this.sound.playStarburstChime();

    // Encender halo dorado máximo en el cielo
    const { burstGlow, screenFinale } = this.dom;
    burstGlow.classList.remove('is-ambient');
    burstGlow.classList.add('is-exploding');

    // Asentar el resplandor en un brillo cálido constante y revelar el texto final
    this.schedule(() => {
      this.state = 'FINALE_MESSAGE';
      burstGlow.classList.remove('is-exploding');
      burstGlow.classList.add('is-ambient');

      screenFinale.classList.add('is-visible');
      screenFinale.setAttribute('aria-hidden', 'false');
    }, EXPERIENCE_CONFIG.timings.finaleMessageDelayMs);
  }

  /**
   * Reinicia limpiamente toda la experiencia al pulsar "Volver a ver".
   */
  replayExperience() {
    if (this.state !== 'FINALE_MESSAGE') return;
    this.state = 'REPLAYING';
    this.clearAllTimers();
    this.sound.playIntroChime();

    const { screenFinale, burstGlow, progressBar } = this.dom;

    // Ocultar mensaje final y resplandor
    screenFinale.classList.remove('is-visible');
    screenFinale.setAttribute('aria-hidden', 'true');
    burstGlow.classList.remove('is-exploding', 'is-ambient');
    progressBar.style.width = '0%';
    this.shootingStar.reset();

    // Esperar un breve instante de transición antes de reabrir el nacimiento
    this.schedule(() => {
      this.runMainSceneSequence();
    }, 550);
  }

  /**
   * Bucle de renderizado unificado a 60fps para estrellas, nieve y estrella fugaz.
   */
  startRenderLoop() {
    const loop = (now) => {
      const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;
      const timeSeconds = now / 1000;

      if (!document.hidden) {
        this.starfield.render(timeSeconds);
        this.snow.updateAndRender(dt, timeSeconds);
        this.shootingStar.updateAndRender(dt, timeSeconds);
      }

      requestAnimationFrame(loop);
    };

    requestAnimationFrame(loop);
  }
}

/* ============================================================================
   INICIALIZACIÓN AL CARGAR EL DOCUMENTO
   ============================================================================ */
document.addEventListener('DOMContentLoaded', () => {
  window.christmasShowroom = new ExperienceController();
});
