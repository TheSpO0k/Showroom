/**
 * ============================================================================
 * NOCHE DE LUZ — SHOWROOM NAVIDEÑO INMERSIVO (script.js)
 * ============================================================================
 * Animación 100% procedural (sin etiquetas <video> ni videos externos).
 *
 * Módulos incluidos:
 *  1. CONFIG                  -> Rutas de imágenes, tiempos y parámetros responsive.
 *  2. ProgressiveImageLoader  -> Carga progresiva + decode() para cero parpadeos.
 *  3. StarfieldEngine         -> Cielo estrellado profundo (#050a18) con parallax.
 *  4. BethlehemStar           -> Un ÚNICO objeto Estrella que evoluciona de la
 *                                Escena 1 -> Escena 2 -> Ventana Escena 3 ->
 *                                Estrella fugaz y estallido dorado del Cierre.
 *  5. AtmosphericFXEngine     -> Nieve con física de viento y parallax propio,
 *                                partículas doradas ascendentes y motas de luz.
 *  6. AmbientSoundSynth       -> Destellos sonoros opcionales con Web Audio API.
 *  7. ShowroomController      -> Narrativa híbrida controlada por scroll y tiempo,
 *                                máscaras Light Leak / Bloom y reinicio suave.
 * ============================================================================
 */

'use strict';

/* ============================================================================
   1. CONFIGURACIÓN CENTRALIZADA (Fácil reemplazo de imágenes y tiempos)
   ============================================================================ */
const CONFIG = {
  images: {
    scene1: 'assets/escena1.jpeg',
    scene2: 'assets/escena2.jpeg',
    scene3: 'assets/escena3.jpeg',
  },
  // Hitos normalizados del recorrido (0.00 a 1.00)
  timeline: {
    scene2CrossfadeStart: 0.18,
    scene2CrossfadeEnd: 0.36,
    scene3TransitionCenter: 0.53,
    scene3CrossfadeStart: 0.49,
    scene3CrossfadeEnd: 0.58,
    finaleTransitionCenter: 0.855,
    finaleTrigger: 0.87,
  },
  // Duraciones en modo automático (cuando el usuario pulsa Play sin hacer scroll)
  durationsMs: {
    nativityAct: 10000, // Escena 1 + Escena 2 (~10s según especificación)
    interiorAct: 7000,  // Escena 3 María y pesebre (~7s, rango 6-8s)
    shootingStarFlight: 1380,
    finaleRevealDelay: 380,
  },
  // Límites de partículas adaptados para alto rendimiento en móvil
  performance: {
    mobileBreakpoint: 768,
    starsDesktop: 145,
    starsMobile: 72,
    snowDesktop: 120,
    snowMobile: 54,
    embersDesktop: 46,
    embersMobile: 20,
    dustMotesDesktop: 34,
    dustMotesMobile: 16,
    burstSparksDesktop: 130,
    burstSparksMobile: 72,
  },
};

/* ============================================================================
   UTILIDADES MATEMÁTICAS Y DE CANVAS
   ============================================================================ */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Curva en campana suave (0 en bordes, 1 en center) para picos de bloom */
function bellCurve(x, center, halfWidth) {
  const dist = Math.abs(x - center) / halfWidth;
  if (dist >= 1) return 0;
  const inv = 1 - dist;
  return inv * inv * (3 - 2 * inv);
}

function isLowPowerViewport() {
  const cores = navigator.hardwareConcurrency || 4;
  return window.innerWidth < CONFIG.performance.mobileBreakpoint || cores <= 4;
}

function resizeHiDPICanvas(canvas) {
  const mobile = window.innerWidth < CONFIG.performance.mobileBreakpoint;
  const maxDpr = mobile ? 1.5 : 2;
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const width = window.innerWidth;
  const height = window.innerHeight;

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height, mobile };
}

/* ============================================================================
   2. CARGADOR PROGRESIVO DE IMÁGENES (Evita parpadeos en transiciones)
   ============================================================================ */
class ProgressiveImageLoader {
  constructor(imageElements, onProgress) {
    this.imageElements = imageElements;
    this.onProgress = onProgress;
    this.loadedCount = 0;
    this.totalCount = imageElements.length;
  }

  preloadAll() {
    const tasks = this.imageElements.map(({ el, src }) => this.loadSingle(el, src));
    return Promise.all(tasks);
  }

  loadSingle(imgEl, src) {
    return new Promise((resolve) => {
      const finalize = () => {
        imgEl.classList.add('is-ready');
        this.loadedCount += 1;
        if (typeof this.onProgress === 'function') {
          this.onProgress(this.loadedCount, this.totalCount);
        }
        resolve(true);
      };

      const preloader = new Image();
      preloader.decoding = 'async';

      preloader.onload = () => {
        if (imgEl.getAttribute('src') !== src) {
          imgEl.src = src;
        }
        if (typeof imgEl.decode === 'function') {
          imgEl.decode().then(finalize).catch(finalize);
        } else {
          finalize();
        }
      };

      preloader.onerror = () => {
        // Incluso si falta una imagen, resolvemos sin bloquear la experiencia
        finalize();
      };

      preloader.src = src;
    });
  }
}

/* ============================================================================
   3. MOTOR DE CIELO ESTRELLADO (#050a18 + Parallax lejano)
   ============================================================================ */
class StarfieldEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = null;
    this.width = 0;
    this.height = 0;
    this.stars = [];
    this.resize();
  }

  resize() {
    const { ctx, width, height, mobile } = resizeHiDPICanvas(this.canvas);
    this.ctx = ctx;
    this.width = width;
    this.height = height;

    const count = mobile || isLowPowerViewport()
      ? CONFIG.performance.starsMobile
      : CONFIG.performance.starsDesktop;

    const palette = [
      '255, 255, 255',  // Blanco estelar
      '255, 207, 112',  // Dorado cálido (#ffcf70)
      '204, 224, 255',  // Azul nocturno frío
    ];

    this.stars = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: 0.4 + Math.random() * 1.45,
      baseAlpha: 0.2 + Math.random() * 0.55,
      speed: 0.6 + Math.random() * 2.1,
      phase: Math.random() * Math.PI * 2,
      color: palette[Math.floor(Math.random() * palette.length)],
      isBright: Math.random() > 0.88,
      depth: 0.2 + Math.random() * 0.8,
    }));
  }

  render(timeSec, scrollProgress) {
    const { ctx, width, height } = this;
    ctx.clearRect(0, 0, width, height);

    for (const s of this.stars) {
      const twinkle = 0.5 + 0.5 * Math.sin(timeSec * s.speed + s.phase);
      const alpha = Math.min(1, s.baseAlpha + twinkle * 0.44);

      // Parallax sutil del firmamento respecto al scroll
      let drawY = s.y - scrollProgress * 42 * s.depth;
      if (drawY < -4) drawY += height + 8;

      ctx.beginPath();
      ctx.arc(s.x, drawY, s.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${s.color}, ${alpha.toFixed(3)})`;
      ctx.fill();

      if (s.isBright && twinkle > 0.66) {
        const ray = s.radius * 4.2 * twinkle;
        ctx.strokeStyle = `rgba(${s.color}, ${(alpha * 0.36).toFixed(3)})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(s.x - ray, drawY);
        ctx.lineTo(s.x + ray, drawY);
        ctx.moveTo(s.x, drawY - ray);
        ctx.lineTo(s.x, drawY + ray);
        ctx.stroke();
      }
    }
  }
}

/* ============================================================================
   4. LA ESTRELLA CONECTADA AL RELATO (BethlehemStar)
   Un único objeto Canvas que nace en el Hero/Escena 1, crece en la Escena 2,
   brilla por la ventana de la Escena 3 y se convierte en la estrella fugaz y
   estallido dorado del Cierre.
   ============================================================================ */
class BethlehemStar {
  constructor() {
    this.mode = 'HERO'; // 'HERO' | 'JOURNEY' | 'SHOOTING' | 'BURST'
    this.x = 0;
    this.y = 0;
    this.targetX = 0;
    this.targetY = 0;
    this.glowRadius = 70;
    this.rayLength = 34;
    this.intensity = 0.75;
    this.downwardBeamAlpha = 0;

    // Estado de estrella fugaz y estallido final
    this.flightElapsed = 0;
    this.flightDuration = CONFIG.durationsMs.shootingStarFlight / 1000;
    this.p0 = { x: 0, y: 0 };
    this.p1 = { x: 0, y: 0 };
    this.p2 = { x: 0, y: 0 };
    this.trail = [];
    this.sparks = [];
    this.shockwave = null;
    this.burstFlashAlpha = 0;
    this.burstFlareAlpha = 0;
    this.onBurstCallback = null;
  }

  /** Calcula las coordenadas narrativas de la estrella según escena y pantalla */
  computeAnchorForProgress(width, height, progress, isHero) {
    const mobile = width < CONFIG.performance.mobileBreakpoint;

    if (isHero) {
      return {
        x: width * 0.5,
        y: height * (mobile ? 0.19 : 0.17),
        glowRadius: mobile ? 66 : 86,
        rayLength: mobile ? 30 : 42,
        intensity: 0.78,
        downwardBeamAlpha: 0,
      };
    }

    // Hito 1 (Escena 1): alineada sobre la estrella en assets/escena1.jpeg
    const s1 = {
      x: width * (mobile ? 0.44 : 0.45),
      y: height * (mobile ? 0.27 : 0.21),
      glowRadius: mobile ? 78 : 112,
      rayLength: mobile ? 36 : 54,
      intensity: 0.85,
      downwardBeamAlpha: 0.04,
    };

    // Hito 2 (Escena 2): asciende al cenit radiante sobre el pesebre
    const s2 = {
      x: width * 0.5,
      y: height * (mobile ? 0.19 : 0.16),
      glowRadius: mobile ? 132 : 195,
      rayLength: mobile ? 76 : 118,
      intensity: 1.32,
      downwardBeamAlpha: 0.36,
    };

    // Hito 3 (Escena 3): se desplaza hacia la ventana superior derecha
    const s3 = {
      x: width * (mobile ? 0.9 : 0.91),
      y: height * (mobile ? 0.16 : 0.14),
      glowRadius: mobile ? 96 : 138,
      rayLength: mobile ? 46 : 68,
      intensity: 0.96,
      downwardBeamAlpha: 0,
    };

    if (progress < 0.36) {
      const t = smoothstep(0.06, 0.34, progress);
      return {
        x: lerp(s1.x, s2.x, t),
        y: lerp(s1.y, s2.y, t),
        glowRadius: lerp(s1.glowRadius, s2.glowRadius, t),
        rayLength: lerp(s1.rayLength, s2.rayLength, t),
        intensity: lerp(s1.intensity, s2.intensity, t) + progress * 0.22,
        downwardBeamAlpha: lerp(s1.downwardBeamAlpha, s2.downwardBeamAlpha, t),
      };
    }

    if (progress < 0.62) {
      const t = smoothstep(0.45, 0.6, progress);
      return {
        x: lerp(s2.x, s3.x, t),
        y: lerp(s2.y, s3.y, t),
        glowRadius: lerp(s2.glowRadius, s3.glowRadius, t),
        rayLength: lerp(s2.rayLength, s3.rayLength, t),
        intensity: lerp(s2.intensity, s3.intensity, t),
        downwardBeamAlpha: lerp(s2.downwardBeamAlpha, 0, t),
      };
    }

    // Durante la Escena 3 la estrella se prepara en la esquina superior derecha
    const preLaunch = smoothstep(0.62, 0.86, progress);
    return {
      x: lerp(s3.x, width * 0.93, preLaunch),
      y: lerp(s3.y, height * 0.12, preLaunch),
      glowRadius: lerp(s3.glowRadius, s3.glowRadius * 1.18, preLaunch),
      rayLength: lerp(s3.rayLength, s3.rayLength * 1.25, preLaunch),
      intensity: lerp(s3.intensity, 1.22, preLaunch),
      downwardBeamAlpha: 0,
    };
  }

  snapToHero(width, height) {
    this.mode = 'HERO';
    const anchor = this.computeAnchorForProgress(width, height, 0, true);
    this.x = anchor.x;
    this.y = anchor.y;
    this.glowRadius = anchor.glowRadius;
    this.rayLength = anchor.rayLength;
    this.intensity = anchor.intensity;
    this.downwardBeamAlpha = 0;
    this.trail = [];
    this.sparks = [];
    this.shockwave = null;
    this.burstFlashAlpha = 0;
    this.burstFlareAlpha = 0;
    this.onBurstCallback = null;
  }

  enterJourneyMode() {
    if (this.mode === 'HERO' || this.mode === 'BURST' || this.mode === 'SHOOTING') {
      this.mode = 'JOURNEY';
      this.trail = [];
      this.shockwave = null;
      this.burstFlashAlpha = 0;
      this.burstFlareAlpha = 0;
      this.onBurstCallback = null;
    }
  }

  /**
   * Transforma ESTA MISMA estrella en la estrella fugaz diagonal desde la
   * esquina superior derecha hacia el centro de la pantalla.
   */
  launchShootingStar(width, height, onBurstCallback) {
    if (this.mode === 'SHOOTING' || this.mode === 'BURST') return;

    this.mode = 'SHOOTING';
    this.flightElapsed = 0;
    this.trail = [];
    this.shockwave = null;
    this.burstFlashAlpha = 0;
    this.burstFlareAlpha = 0;
    this.onBurstCallback = onBurstCallback;

    // Parte desde su posición real actual (esquina superior derecha) hacia el centro
    const startX = clamp(this.x || width * 0.91, width * 0.78, width * 0.96);
    const startY = clamp(this.y || height * 0.13, height * 0.08, height * 0.24);
    const centerX = width * 0.5;
    const centerY = height * 0.43;

    this.p0 = { x: startX, y: startY };
    // Curva elegante hacia arriba-izquierda antes de caer suavemente al centro
    this.p1 = { x: width * 0.74, y: height * 0.18 };
    this.p2 = { x: centerX, y: centerY };
  }

  triggerBurst(width, height) {
    this.mode = 'BURST';
    this.x = this.p2.x;
    this.y = this.p2.y;
    this.burstFlashAlpha = 0.96;
    this.burstFlareAlpha = 1;
    this.shockwave = {
      radius: 12,
      maxRadius: Math.min(width, height) * 0.56,
      alpha: 0.92,
    };

    const mobile = width < CONFIG.performance.mobileBreakpoint || isLowPowerViewport();
    const totalSparks = mobile
      ? CONFIG.performance.burstSparksMobile
      : CONFIG.performance.burstSparksDesktop;

    const palette = ['#ffffff', '#fff8e6', '#ffcf70', '#f6ba49', '#ffe8b6'];

    for (let i = 0; i < totalSparks; i++) {
      const angle = (Math.PI * 2 * i) / totalSparks + (Math.random() - 0.5) * 0.22;
      const speed = 65 + Math.pow(Math.random(), 0.72) * (mobile ? 260 : 370);
      this.sparks.push({
        x: this.x,
        y: this.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 0.964 + Math.random() * 0.02,
        gravity: 18 + Math.random() * 24,
        size: 1.1 + Math.random() * 2.5,
        alpha: 1,
        decay: 0.22 + Math.random() * 0.34,
        color: palette[Math.floor(Math.random() * palette.length)],
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }

    if (typeof this.onBurstCallback === 'function') {
      this.onBurstCallback();
      this.onBurstCallback = null;
    }
  }

  getQuadraticPoint(t) {
    const inv = 1 - t;
    return {
      x: inv * inv * this.p0.x + 2 * inv * t * this.p1.x + t * t * this.p2.x,
      y: inv * inv * this.p0.y + 2 * inv * t * this.p1.y + t * t * this.p2.y,
    };
  }

  updateAndRender(ctx, width, height, dt, timeSec, scrollProgress) {
    const pulse = 0.88 + 0.12 * Math.sin(timeSec * 2.6);

    // 1. MODO HERO / RECORRIDO: estrella viva conectada al scroll
    if (this.mode === 'HERO' || this.mode === 'JOURNEY') {
      const anchor = this.computeAnchorForProgress(
        width,
        height,
        scrollProgress,
        this.mode === 'HERO'
      );

      const followRate = Math.min(1, dt * 6.5);
      this.x = lerp(this.x || anchor.x, anchor.x, followRate);
      this.y = lerp(this.y || anchor.y, anchor.y, followRate);
      this.glowRadius = lerp(this.glowRadius, anchor.glowRadius, followRate);
      this.rayLength = lerp(this.rayLength, anchor.rayLength, followRate);
      this.intensity = lerp(this.intensity, anchor.intensity, followRate);
      this.downwardBeamAlpha = lerp(this.downwardBeamAlpha, anchor.downwardBeamAlpha, followRate);

      // Haz suave descendente en Escena 2 reforzando la luz hacia el pesebre
      if (this.downwardBeamAlpha > 0.01) {
        this.drawDownwardLightShaft(ctx, width, height, this.downwardBeamAlpha * pulse);
      }

      // Halo + cruz de difracción pulsante
      this.drawLuminousStar(
        ctx,
        this.x,
        this.y,
        this.glowRadius * pulse,
        this.rayLength * (0.94 + 0.12 * Math.sin(timeSec * 3.1)),
        clamp(this.intensity * pulse, 0.35, 1.35),
        timeSec
      );
    }

    // 2. MODO ESTRELLA FUGAZ: cruza en diagonal desde superior derecha al centro
    if (this.mode === 'SHOOTING') {
      this.flightElapsed += dt;
      const linearT = Math.min(1, this.flightElapsed / this.flightDuration);
      const easedT = 1 - Math.pow(1 - linearT, 2.15);
      const pos = this.getQuadraticPoint(easedT);

      this.x = pos.x;
      this.y = pos.y;
      this.trail.push({ x: pos.x, y: pos.y });
      if (this.trail.length > 38) this.trail.shift();

      // Partículas luminosas que se desprenden de la estela
      const dustPerFrame = width < CONFIG.performance.mobileBreakpoint ? 2 : 3;
      for (let i = 0; i < dustPerFrame; i++) {
        this.sparks.push({
          x: pos.x + (Math.random() - 0.5) * 7,
          y: pos.y + (Math.random() - 0.5) * 7,
          vx: 16 + (Math.random() - 0.5) * 34,
          vy: -10 + (Math.random() - 0.5) * 30,
          drag: 0.96,
          gravity: 14,
          size: 0.9 + Math.random() * 1.7,
          alpha: 0.92,
          decay: 1.05 + Math.random() * 0.65,
          color: Math.random() > 0.35 ? '#fff4d2' : '#ffcf70',
          twinklePhase: Math.random() * Math.PI * 2,
        });
      }

      // Rastro luminoso con gradiente dorado-blanco
      if (this.trail.length > 1) {
        const tailStart = this.trail[0];
        const tailEnd = this.trail[this.trail.length - 1];
        const grad = ctx.createLinearGradient(tailStart.x, tailStart.y, tailEnd.x, tailEnd.y);
        grad.addColorStop(0, 'rgba(255, 207, 112, 0)');
        grad.addColorStop(0.55, 'rgba(255, 207, 112, 0.45)');
        grad.addColorStop(1, 'rgba(255, 252, 240, 0.98)');

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';

        for (let i = 1; i < this.trail.length; i++) {
          const prev = this.trail[i - 1];
          const curr = this.trail[i];
          const ratio = i / this.trail.length;

          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = grad;
          ctx.lineWidth = ratio * 6.5;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Cabeza incandescente de la misma estrella
      this.drawLuminousStar(ctx, pos.x, pos.y, 44, 28, 1.25, timeSec);

      if (linearT >= 1) {
        this.triggerBurst(width, height);
      }
    }

    // 3. MODO ESTALLIDO: bloom radial dorado + onda expansiva + destello de Belén
    if (this.mode === 'BURST') {
      if (this.burstFlashAlpha > 0.005) {
        const flashRadius = Math.max(width, height) * 0.68;
        const grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, flashRadius);
        grad.addColorStop(0, `rgba(255, 253, 242, ${this.burstFlashAlpha.toFixed(3)})`);
        grad.addColorStop(0.24, `rgba(255, 207, 112, ${(this.burstFlashAlpha * 0.68).toFixed(3)})`);
        grad.addColorStop(0.62, `rgba(218, 146, 40, ${(this.burstFlashAlpha * 0.18).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(218, 146, 40, 0)');

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();

        this.burstFlashAlpha *= Math.pow(0.25, dt);
      }

      if (this.shockwave && this.shockwave.alpha > 0.01) {
        this.shockwave.radius +=
          (this.shockwave.maxRadius - this.shockwave.radius) * Math.min(1, dt * 3.3);
        this.shockwave.alpha *= Math.pow(0.18, dt);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.shockwave.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 240, 198, ${this.shockwave.alpha.toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }

      if (this.burstFlareAlpha > 0.01) {
        const raySize = Math.min(width, height) * 0.25 * (0.7 + (1 - this.burstFlareAlpha) * 0.55);
        this.drawLuminousStar(
          ctx,
          this.x,
          this.y,
          raySize * 0.85,
          raySize,
          this.burstFlareAlpha * 1.15,
          timeSec
        );
        this.burstFlareAlpha *= Math.pow(0.42, dt);
      }
    }

    // 4. CHISPAS ACTIVAS (cola de la estrella fugaz + explosión)
    if (this.sparks.length > 0) {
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

        const twinkle = 0.72 + 0.28 * Math.sin(timeSec * 12 + s.twinklePhase);
        ctx.globalAlpha = clamp(s.alpha * twinkle, 0, 1);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawDownwardLightShaft(ctx, width, height, alpha) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const spreadTop = Math.min(width, height) * 0.05;
    const spreadBottom = Math.min(width, height) * 0.42;
    const targetY = height * 0.88;

    const grad = ctx.createLinearGradient(this.x, this.y, this.x, targetY);
    grad.addColorStop(0, `rgba(255, 248, 224, ${(alpha * 0.75).toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(255, 207, 112, ${(alpha * 0.34).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255, 207, 112, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(this.x - spreadTop, this.y);
    ctx.lineTo(this.x + spreadTop, this.y);
    ctx.lineTo(this.x + spreadBottom, targetY);
    ctx.lineTo(this.x - spreadBottom, targetY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawLuminousStar(ctx, x, y, glowRadius, rayLength, intensity, timeSec) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Halo radial dorado y blanco
    const halo = ctx.createRadialGradient(x, y, 0, x, y, glowRadius);
    halo.addColorStop(0, `rgba(255, 255, 255, ${clamp(intensity, 0, 1).toFixed(3)})`);
    halo.addColorStop(0.18, `rgba(255, 244, 210, ${clamp(intensity * 0.78, 0, 0.95).toFixed(3)})`);
    halo.addColorStop(0.48, `rgba(255, 207, 112, ${clamp(intensity * 0.32, 0, 0.65).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(255, 207, 112, 0)');

    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Cruz de difracción principal y secundaria con suave rotación
    ctx.translate(x, y);
    ctx.rotate(Math.sin(timeSec * 0.35) * 0.06);

    const drawCross = (length, thickness, opacity) => {
      const g = ctx.createLinearGradient(-length, 0, length, 0);
      g.addColorStop(0, 'rgba(255, 232, 174, 0)');
      g.addColorStop(0.5, `rgba(255, 252, 238, ${clamp(opacity, 0, 1).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 232, 174, 0)');

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, length, thickness, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, length, thickness, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(-Math.PI / 2);
    };

    drawCross(rayLength, 2.2, intensity * 0.85);
    ctx.rotate(Math.PI / 4);
    drawCross(rayLength * 0.52, 1.35, intensity * 0.52);

    ctx.restore();
  }
}

/* ============================================================================
   5. MOTOR ATMOSFÉRICO PROCEDURAL (AtmosphericFXEngine)
   Dibuja nieve con viento lateral y parallax independiente, partículas doradas
   ascendentes (velas/pesebre), motas en el haz de luz y la BethlehemStar.
   ============================================================================ */
class AtmosphericFXEngine {
  constructor(canvas, star) {
    this.canvas = canvas;
    this.star = star;
    this.ctx = null;
    this.width = 0;
    this.height = 0;
    this.mobile = false;

    this.flakes = [];
    this.embers = [];
    this.dustMotes = [];
    this.prevScrollProgress = 0;

    this.resize();
  }

  resize() {
    const { ctx, width, height, mobile } = resizeHiDPICanvas(this.canvas);
    this.ctx = ctx;
    this.width = width;
    this.height = height;
    this.mobile = mobile || isLowPowerViewport();

    this.populateSnow();
    this.populateEmbers();
    this.populateDustMotes();
  }

  createFlake(randomY = false) {
    const depth = Math.random(); // 0 = fondo, 1 = primer plano
    const radius = depth < 0.52
      ? 0.9 + Math.random() * 1.1
      : depth < 0.86
        ? 1.9 + Math.random() * 1.3
        : 3.0 + Math.random() * 1.6;

    // Paleta fría/dorada concordante con las escenas nocturnas
    const warmTint = Math.random() < 0.28;

    return {
      x: Math.random() * this.width,
      y: randomY ? Math.random() * this.height : -10 - Math.random() * 45,
      depth,
      radius,
      speedY: 16 + depth * 44 + Math.random() * 14,
      windBase: -8 + Math.random() * 18,
      swayAmp: 10 + depth * 24,
      swayFreq: 0.35 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.24 + depth * 0.56,
      warmTint,
      softBokeh: depth > 0.8,
    };
  }

  populateSnow() {
    const count = this.mobile
      ? CONFIG.performance.snowMobile
      : CONFIG.performance.snowDesktop;
    this.flakes = Array.from({ length: count }, () => this.createFlake(true));
  }

  createEmber(randomY = false) {
    // Partículas doradas que nacen en la zona del pesebre y velas
    const spreadX = this.width * (this.mobile ? 0.65 : 0.48);
    return {
      x: this.width * 0.5 + (Math.random() - 0.5) * spreadX,
      y: randomY
        ? this.height * (0.45 + Math.random() * 0.55)
        : this.height * (0.82 + Math.random() * 0.22),
      radius: 1.0 + Math.random() * 2.3,
      speedY: 16 + Math.random() * 34,
      swayAmp: 12 + Math.random() * 26,
      swayFreq: 0.7 + Math.random() * 1.1,
      phase: Math.random() * Math.PI * 2,
      life: randomY ? Math.random() : 0,
      lifeSpeed: 0.14 + Math.random() * 0.18,
      maxAlpha: 0.38 + Math.random() * 0.52,
    };
  }

  populateEmbers() {
    const count = this.mobile
      ? CONFIG.performance.embersMobile
      : CONFIG.performance.embersDesktop;
    this.embers = Array.from({ length: count }, () => this.createEmber(true));
  }

  createDustMote() {
    // Motas flotantes a lo largo del haz diagonal de la ventana superior derecha
    const t = Math.random();
    const baseX = lerp(this.width * 0.96, this.width * 0.24, t);
    const baseY = lerp(this.height * 0.08, this.height * 0.88, t);
    return {
      x: baseX + (Math.random() - 0.5) * (this.width * 0.22),
      y: baseY + (Math.random() - 0.5) * (this.height * 0.18),
      vx: -6 - Math.random() * 10,
      vy: 4 + Math.random() * 9,
      radius: 0.8 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.22 + Math.random() * 0.48,
    };
  }

  populateDustMotes() {
    const count = this.mobile
      ? CONFIG.performance.dustMotesMobile
      : CONFIG.performance.dustMotesDesktop;
    this.dustMotes = Array.from({ length: count }, () => this.createDustMote());
  }

  updateAndRender(dt, timeSec, state) {
    const { ctx, width, height } = this;
    ctx.clearRect(0, 0, width, height);

    const {
      scrollProgress,
      nativityVisibility,
      interiorVisibility,
    } = state;

    // Delta de scroll para parallax vertical diferenciado en la capa de nieve
    const scrollDelta = scrollProgress - this.prevScrollProgress;
    this.prevScrollProgress = scrollProgress;

    // Viento lateral suave que varía orgánicamente
    const globalWind = Math.sin(timeSec * 0.32) * 14 + Math.cos(timeSec * 0.17) * 6;

    // ------------------------------------------------------------------------
    // 1. NIEVE CAYENDO CON FÍSICA SUAVE Y PARALLAX 3D INDEPENDIENTE
    // ------------------------------------------------------------------------
    for (let i = 0; i < this.flakes.length; i++) {
      const f = this.flakes[i];

      // La nieve reacciona al scroll a distinta velocidad que el fondo (profundidad 3D)
      const parallaxShiftY = -scrollDelta * height * (0.28 + f.depth * 0.65);

      f.y += f.speedY * dt + parallaxShiftY;
      f.x +=
        (f.windBase + globalWind * (0.35 + f.depth * 0.65) +
          Math.sin(timeSec * f.swayFreq + f.phase) * f.swayAmp * 0.5) * dt;

      // Reciclaje continuo arriba/abajo y laterales
      if (f.y > height + 16) {
        this.flakes[i] = this.createFlake(false);
        continue;
      }
      if (f.y < -48) {
        f.y = height + 10;
      }
      if (f.x > width + 18) f.x = -14;
      if (f.x < -18) f.x = width + 14;

      const rgb = f.warmTint ? '255, 224, 158' : '236, 245, 255';

      if (f.softBokeh) {
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius * 2.1);
        g.addColorStop(0, `rgba(${rgb}, ${f.alpha.toFixed(3)})`);
        g.addColorStop(0.52, `rgba(${rgb}, ${(f.alpha * 0.4).toFixed(3)})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * 2.1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${f.alpha.toFixed(3)})`;
        ctx.fill();
      }
    }

    // ------------------------------------------------------------------------
    // 2. PARTÍCULAS DORADAS ASCENDENTES (Brillo de velas y luz del pesebre)
    // ------------------------------------------------------------------------
    const emberVisibility = Math.max(nativityVisibility, interiorVisibility * 0.72);
    if (emberVisibility > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < this.embers.length; i++) {
        const e = this.embers[i];
        e.life += e.lifeSpeed * dt;
        e.y -= e.speedY * dt;
        e.x += Math.sin(timeSec * e.swayFreq + e.phase) * e.swayAmp * dt;

        if (e.life >= 1 || e.y < height * 0.12) {
          this.embers[i] = this.createEmber(false);
          continue;
        }

        // Entrada y salida suave en curva senoidal
        const fade = Math.sin(e.life * Math.PI);
        const flicker = 0.72 + 0.28 * Math.sin(timeSec * 6.5 + e.phase);
        const alpha = e.maxAlpha * fade * flicker * emberVisibility;

        const r = e.radius * 3.2;
        const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
        grad.addColorStop(0, `rgba(255, 250, 224, ${alpha.toFixed(3)})`);
        grad.addColorStop(0.4, `rgba(255, 207, 112, ${(alpha * 0.65).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 168, 56, 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------------
    // 3. MOTAS LUMINOSAS DENTRO DEL HAZ DIAGONAL (Escena 3)
    // ------------------------------------------------------------------------
    if (interiorVisibility > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const m of this.dustMotes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt + Math.sin(timeSec * 1.4 + m.phase) * 4 * dt;

        if (m.x < width * 0.1 || m.y > height * 0.96) {
          const fresh = this.createDustMote();
          m.x = fresh.x;
          m.y = fresh.y;
        }

        const shimmer = 0.55 + 0.45 * Math.sin(timeSec * 3.8 + m.phase);
        const a = m.alpha * shimmer * interiorVisibility;

        ctx.beginPath();
        ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 232, 174, ${a.toFixed(3)})`;
        ctx.fill();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------------
    // 4. LA ESTRELLA NARRATIVA UNIFICADA (Escena 1 -> 2 -> 3 -> Estrella fugaz)
    // ------------------------------------------------------------------------
    this.star.updateAndRender(ctx, width, height, dt, timeSec, scrollProgress);
  }
}

/* ============================================================================
   6. DESTELLOS SONOROS SUTILES (Web Audio API — 100% Procedural)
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
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq, delaySec, durationSec, volume = 0.035) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.06);
  }

  playIntroBloom() {
    if (this.isMuted) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this.playTone(freq, i * 0.1, 2.3, 0.028);
    });
  }

  playSceneTransition() {
    if (this.isMuted) return;
    [587.33, 880.0, 1174.66].forEach((freq, i) => {
      this.playTone(freq, i * 0.09, 1.9, 0.02);
    });
  }

  playStarburst() {
    if (this.isMuted) return;
    [783.99, 987.77, 1174.66, 1567.98, 2093.0].forEach((freq, i) => {
      this.playTone(freq, i * 0.075, 2.8, 0.026);
    });
  }
}

/* ============================================================================
   7. CONTROLADOR PRINCIPAL DE LA EXPERIENCIA (Scroll + Tiempo + Transiciones)
   ============================================================================ */
class ShowroomController {
  constructor() {
    this.dom = {
      root: document.documentElement,
      body: document.body,
      scrollTrack: document.getElementById('scroll-track'),
      scenesLayer: document.getElementById('scenes-layer'),
      scene1: document.getElementById('scene-1'),
      scene2: document.getElementById('scene-2'),
      scene3: document.getElementById('scene-3'),
      parallax1: document.querySelector('#scene-1 .scene-parallax-wrap'),
      parallax2: document.querySelector('#scene-2 .scene-parallax-wrap'),
      parallax3: document.querySelector('#scene-3 .scene-parallax-wrap'),
      img1: document.getElementById('img-scene-1'),
      img2: document.getElementById('img-scene-2'),
      img3: document.getElementById('img-scene-3'),
      windowLightRay: document.getElementById('window-light-ray'),
      lightLeakMask: document.getElementById('light-leak-mask'),
      finaleBloomHalo: document.getElementById('finale-bloom-halo'),
      screenHero: document.getElementById('screen-hero'),
      screenFinale: document.getElementById('screen-finale'),
      btnPlay: document.getElementById('btn-play'),
      btnReplay: document.getElementById('btn-replay'),
      btnSound: document.getElementById('btn-sound'),
      btnAutoplay: document.getElementById('btn-autoplay'),
      autoplayDot: document.getElementById('autoplay-dot'),
      autoplayLabel: document.getElementById('autoplay-label'),
      iconSoundOn: document.getElementById('icon-sound-on'),
      iconSoundOff: document.getElementById('icon-sound-off'),
      hudBottom: document.getElementById('hud-bottom'),
      sceneCaption: document.getElementById('scene-caption'),
      progressTrack: document.getElementById('progress-track'),
      progressFill: document.getElementById('progress-fill'),
      preloadStatus: document.getElementById('preload-status'),
      preloadLabel: document.getElementById('preload-label'),
    };

    // Motores gráficos y sonoros
    this.starfield = new StarfieldEngine(document.getElementById('sky-canvas'));
    this.bethlehemStar = new BethlehemStar();
    this.fx = new AtmosphericFXEngine(document.getElementById('fx-canvas'), this.bethlehemStar);
    this.sound = new AmbientSoundSynth();

    // Posicionar la estrella inicial en modo Hero
    this.bethlehemStar.snapToHero(window.innerWidth, window.innerHeight);

    // Estado narrativo
    this.phase = 'HERO'; // 'HERO' | 'JOURNEY' | 'FINALE'
    this.autoPlay = false;
    this.targetProgress = 0;
    this.currentProgress = 0;
    this.sceneIntroAlpha = 0;
    this.lastSceneIndex = 1;
    this.finaleTriggered = false;
    this.finaleTimers = [];
    this.lastFrameMs = performance.now();

    this.initProgressiveLoading();
    this.bindEvents();
    this.startLoop();
  }

  initProgressiveLoading() {
    const loader = new ProgressiveImageLoader(
      [
        { el: this.dom.img1, src: CONFIG.images.scene1 },
        { el: this.dom.img2, src: CONFIG.images.scene2 },
        { el: this.dom.img3, src: CONFIG.images.scene3 },
      ],
      (loaded, total) => {
        if (loaded < total) {
          this.dom.preloadLabel.textContent = `Cargando escenas (${loaded}/${total})...`;
        } else {
          this.dom.preloadLabel.textContent = 'Experiencia lista · Pulsa Play';
          window.setTimeout(() => {
            if (this.dom.preloadStatus) {
              this.dom.preloadStatus.style.opacity = '0.55';
            }
          }, 900);
        }
      }
    );

    loader.preloadAll();
  }

  bindEvents() {
    this.dom.btnPlay.addEventListener('click', () => this.startExperience());
    this.dom.btnReplay.addEventListener('click', () => this.replayExperience());
    this.dom.btnSound.addEventListener('click', () => this.toggleSound());
    this.dom.btnAutoplay.addEventListener('click', () => this.toggleAutoPlay());

    // Al finalizar una animación @keyframes de Light Leak, devolvemos el control a --bloom-scroll
    this.dom.lightLeakMask.addEventListener('animationend', () => {
      this.dom.lightLeakMask.classList.remove(
        'is-bloom-play',
        'is-bloom-transition',
        'is-bloom-finale'
      );
    });

    // Listener pasivo de scroll para respuesta fluida en móvil y escritorio
    window.addEventListener(
      'scroll',
      () => {
        if (this.phase === 'HERO' || this.autoPlay) return;
        this.syncProgressFromScroll();
      },
      { passive: true }
    );

    // Detectar intención real del usuario para ceder el control de Auto -> Manual
    const yieldToUserScroll = (event) => {
      if (this.phase === 'HERO' || !this.autoPlay) return;
      if (event.target && event.target.closest('#hud-top, #btn-replay')) return;
      this.setAutoPlay(false);
    };

    window.addEventListener('wheel', yieldToUserScroll, { passive: true });
    window.addEventListener('touchstart', yieldToUserScroll, { passive: true });
    window.addEventListener('keydown', (e) => {
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Space', ' '].includes(e.key)) {
        yieldToUserScroll(e);
      }
    });

    // Adaptación responsive de lienzos al cambiar orientación o tamaño
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        this.starfield.resize();
        this.fx.resize();
        if (this.phase === 'HERO') {
          this.bethlehemStar.snapToHero(window.innerWidth, window.innerHeight);
        }
      }, 120);
    });
  }

  getMaxScroll() {
    return Math.max(1, this.dom.scrollTrack.offsetHeight - window.innerHeight);
  }

  syncProgressFromScroll() {
    const maxScroll = this.getMaxScroll();
    this.targetProgress = clamp(window.scrollY / maxScroll, 0, 1);
  }

  setScrollFromProgress(progress) {
    const maxScroll = this.getMaxScroll();
    const targetY = Math.round(clamp(progress, 0, 1) * maxScroll);
    if (Math.abs(window.scrollY - targetY) >= 1) {
      window.scrollTo(0, targetY);
    }
  }

  toggleSound() {
    this.sound.isMuted = !this.sound.isMuted;
    this.dom.iconSoundOn.classList.toggle('hidden', this.sound.isMuted);
    this.dom.iconSoundOff.classList.toggle('hidden', !this.sound.isMuted);
  }

  toggleAutoPlay() {
    if (this.phase === 'HERO') return;
    if (this.phase === 'FINALE') {
      this.replayExperience();
      return;
    }
    this.setAutoPlay(!this.autoPlay);
  }

  setAutoPlay(enabled) {
    this.autoPlay = enabled;
    this.dom.autoplayLabel.textContent = enabled ? 'Auto' : 'Manual';
    this.dom.autoplayDot.classList.toggle('bg-gold-300', enabled);
    this.dom.autoplayDot.classList.toggle('bg-slate-400', !enabled);
    this.dom.autoplayDot.classList.toggle('shadow-[0_0_8px_#ffcf70]', enabled);
  }

  /** Dispara una máscara de luz dorada (@keyframes) sobre el cambio de escena */
  triggerLightLeak(type = 'transition') {
    const mask = this.dom.lightLeakMask;
    mask.classList.remove('is-bloom-play', 'is-bloom-transition', 'is-bloom-finale');
    // Reflow controlado para reiniciar la animación CSS limpiamente
    void mask.offsetWidth;
    if (type === 'play') {
      mask.classList.add('is-bloom-play');
    } else if (type === 'finale') {
      mask.classList.add('is-bloom-finale');
    } else {
      mask.classList.add('is-bloom-transition');
    }
  }

  clearFinaleTimers() {
    while (this.finaleTimers.length > 0) {
      clearTimeout(this.finaleTimers.pop());
    }
  }

  /**
   * PASO 1: Al hacer clic en Play, desencadena el bloom dorado y abre el viaje.
   */
  startExperience() {
    if (this.phase !== 'HERO') return;

    this.phase = 'JOURNEY';
    this.finaleTriggered = false;
    this.lastSceneIndex = 1;
    this.targetProgress = 0;
    this.currentProgress = 0;
    this.sceneIntroAlpha = 0;

    this.sound.playIntroBloom();
    this.triggerLightLeak('play');

    // Desbloquear la pista de scroll manteniendo posición 0
    this.dom.body.classList.remove('is-locked');
    window.scrollTo(0, 0);

    // Difuminar la pantalla de inicio con luz dorada
    this.dom.screenHero.classList.add('is-exiting');
    this.dom.screenHero.setAttribute('aria-hidden', 'true');

    // Mostrar capas de escena y HUD minimalista
    this.dom.scenesLayer.classList.add('is-active');
    this.dom.btnAutoplay.classList.remove('hidden');
    this.dom.btnAutoplay.classList.add('inline-flex');
    this.dom.hudBottom.style.opacity = '1';
    this.dom.progressTrack.style.opacity = '1';

    this.bethlehemStar.enterJourneyMode();
    this.setAutoPlay(true);
  }

  /**
   * PASO 4: Dispara la evolución final de la misma estrella en estrella fugaz,
   * estallido dorado radial y revelación de "¡Feliz Navidad!".
   */
  triggerFinaleSequence() {
    if (this.finaleTriggered) return;
    this.finaleTriggered = true;
    this.phase = 'FINALE';
    this.setAutoPlay(false);
    this.clearFinaleTimers();

    // Destello dorado que envuelve la salida de la Escena 3
    this.triggerLightLeak('finale');
    this.dom.hudBottom.style.opacity = '0';

    // Lanzar la MISMA estrella en diagonal desde la esquina superior derecha al centro
    this.finaleTimers.push(
      window.setTimeout(() => {
        if (!this.finaleTriggered) return;
        this.bethlehemStar.launchShootingStar(
          window.innerWidth,
          window.innerHeight,
          () => {
            // Al llegar al centro: estallido radial dorado + audio + revelación de texto
            this.sound.playStarburst();
            this.dom.finaleBloomHalo.classList.remove('is-ambient');
            this.dom.finaleBloomHalo.classList.add('is-burst');

            this.finaleTimers.push(
              window.setTimeout(() => {
                if (!this.finaleTriggered) return;
                this.dom.finaleBloomHalo.classList.remove('is-burst');
                this.dom.finaleBloomHalo.classList.add('is-ambient');
                this.dom.screenFinale.classList.add('is-visible');
                this.dom.screenFinale.setAttribute('aria-hidden', 'false');
              }, CONFIG.durationsMs.finaleRevealDelay)
            );
          }
        );
      }, 360)
    );
  }

  /** Si el usuario hace scroll hacia arriba desde el cierre, vuelve suavemente a las escenas */
  exitFinaleToJourney() {
    if (!this.finaleTriggered) return;
    this.clearFinaleTimers();
    this.finaleTriggered = false;
    this.phase = 'JOURNEY';

    this.dom.screenFinale.classList.remove('is-visible');
    this.dom.screenFinale.setAttribute('aria-hidden', 'true');
    this.dom.finaleBloomHalo.classList.remove('is-burst', 'is-ambient');
    this.dom.hudBottom.style.opacity = '1';
    this.bethlehemStar.enterJourneyMode();
  }

  /**
   * Botón "Volver a ver": reinicia toda la experiencia con un fade dorado suave.
   */
  replayExperience() {
    this.clearFinaleTimers();
    this.sound.playIntroBloom();
    this.triggerLightLeak('play');

    // Ocultar suavemente el cierre
    this.dom.screenFinale.classList.remove('is-visible');
    this.dom.screenFinale.setAttribute('aria-hidden', 'true');
    this.dom.finaleBloomHalo.classList.remove('is-burst', 'is-ambient');

    window.setTimeout(() => {
      this.finaleTriggered = false;
      this.phase = 'JOURNEY';
      this.lastSceneIndex = 1;
      this.targetProgress = 0;
      this.currentProgress = 0;
      this.sceneIntroAlpha = 0;
      this.setScrollFromProgress(0);

      this.bethlehemStar.enterJourneyMode();
      this.dom.scenesLayer.classList.add('is-active');
      this.dom.hudBottom.style.opacity = '1';
      this.dom.progressTrack.style.opacity = '1';
      this.setAutoPlay(true);
    }, 520);
  }

  /**
   * Actualiza todas las capas visuales en función del progreso continuo p ∈ [0, 1].
   * Garantiza cero cortes secos: solo opacidades, brillo, escala y parallax fluido.
   */
  applyVisualTimeline(p) {
    const { timeline } = CONFIG;
    const isMobile = window.innerWidth < CONFIG.performance.mobileBreakpoint;

    // 1. Pesos continuos de cada escena
    const scene2Weight = smoothstep(timeline.scene2CrossfadeStart, timeline.scene2CrossfadeEnd, p);
    const scene3Weight = smoothstep(timeline.scene3CrossfadeStart, timeline.scene3CrossfadeEnd, p);
    const finaleFadeOut = smoothstep(0.81, 0.9, p);

    const overallSceneAlpha = this.phase === 'HERO'
      ? 0
      : this.sceneIntroAlpha * (1 - finaleFadeOut);
    const scene1Alpha = overallSceneAlpha * (1 - scene3Weight * 0.96);
    const scene2Alpha = overallSceneAlpha * scene2Weight * (1 - scene3Weight);
    const scene3Alpha = overallSceneAlpha * scene3Weight;

    this.dom.scenesLayer.style.opacity = overallSceneAlpha.toFixed(4);
    this.dom.scene1.style.opacity = scene1Alpha.toFixed(4);
    this.dom.scene2.style.opacity = scene2Alpha.toFixed(4);
    this.dom.scene3.style.opacity = scene3Alpha.toFixed(4);

    // 2. Zoom suave de cámara hacia el pesebre en Escenas 1 y 2 + respiración en Escena 3
    const nativityZoomProgress = clamp(p / 0.54, 0, 1);
    const nativityScale = 1 + nativityZoomProgress * (isMobile ? 0.14 : 0.19);
    const nativityFocusY = -nativityZoomProgress * (isMobile ? 16 : 26);

    const interiorProgress = clamp((p - 0.5) / 0.36, 0, 1);
    const interiorScale = 1.02 + interiorProgress * (isMobile ? 0.08 : 0.11);

    // 3. Parallax vertical sutil de fondo (seguro dentro del margen de 114% del contenedor)
    const bgParallaxRange = isMobile ? 22 : 34;
    const bgOffset12 = (0.5 - nativityZoomProgress) * bgParallaxRange + nativityFocusY;
    const bgOffset3 = (0.5 - interiorProgress) * bgParallaxRange;

    this.dom.parallax1.style.transform =
      `translate3d(0, ${bgOffset12.toFixed(2)}px, 0) scale(${nativityScale.toFixed(4)})`;
    this.dom.parallax2.style.transform =
      `translate3d(0, ${bgOffset12.toFixed(2)}px, 0) scale(${nativityScale.toFixed(4)})`;
    this.dom.parallax3.style.transform =
      `translate3d(0, ${bgOffset3.toFixed(2)}px, 0) scale(${interiorScale.toFixed(4)})`;

    // 4. Máscaras de luz dorada continuas (Light Leak / Bloom al hacer scroll)
    const bloom12 = bellCurve(p, 0.27, 0.11) * 0.34;
    const bloom23 = bellCurve(p, timeline.scene3TransitionCenter, 0.075) * 0.88;
    const bloom34 = bellCurve(p, timeline.finaleTransitionCenter, 0.075) * 0.94;
    const totalScrollBloom = this.phase === 'HERO' ? 0 : clamp(Math.max(bloom12, bloom23, bloom34), 0, 0.95);

    this.dom.root.style.setProperty('--bloom-scroll', totalScrollBloom.toFixed(3));

    // Aumento sutil de brillo sobre las imágenes dentro de cada destello dorado
    const b1 = 0.95 + bloom12 * 0.45 + bloom23 * 0.3;
    const b2 = 0.95 + bloom12 * 0.32 + bloom23 * 0.42;
    const b3 = 0.95 + bloom23 * 0.28 + bloom34 * 0.48;
    this.dom.root.style.setProperty('--scene1-brightness', b1.toFixed(3));
    this.dom.root.style.setProperty('--scene2-brightness', b2.toFixed(3));
    this.dom.root.style.setProperty('--scene3-brightness', b3.toFixed(3));

    // Intensidad del haz de luz de la ventana en Escena 3
    if (this.dom.windowLightRay) {
      this.dom.windowLightRay.style.opacity = clamp(scene3Alpha * 1.05, 0, 1).toFixed(3);
    }

    // Intensidad de velas cálidas
    const candleIntensity = overallSceneAlpha * (0.62 + scene2Weight * 0.28 - scene3Weight * 0.18);
    this.dom.root.style.setProperty('--candle-intensity', clamp(candleIntensity, 0, 0.95).toFixed(3));

    // 5. Detectar cambios de capítulo para disparar @keyframes Light Leak y actualizar subtítulo
    const currentSceneIndex = p < 0.25 ? 1 : p < 0.51 ? 2 : p < 0.85 ? 3 : 4;
    if (this.phase !== 'HERO' && currentSceneIndex !== this.lastSceneIndex) {
      if (currentSceneIndex === 3 && this.lastSceneIndex < 3) {
        this.triggerLightLeak('transition');
        this.sound.playSceneTransition();
      }
      this.lastSceneIndex = currentSceneIndex;
    }

    const captions = {
      1: 'El Nacimiento',
      2: 'La Estrella de Belén',
      3: 'María y el Pesebre',
      4: 'Estrella de Navidad',
    };
    this.dom.sceneCaption.textContent = captions[currentSceneIndex];

    // 6. Barra de progreso inferior
    this.dom.progressFill.style.width = `${(clamp(p, 0, 1) * 100).toFixed(2)}%`;

    // 7. Disparo y retorno reversible del cierre por scroll o por tiempo
    if (this.phase === 'JOURNEY' && p >= timeline.finaleTrigger) {
      this.triggerFinaleSequence();
    } else if (this.phase === 'FINALE' && !this.autoPlay && p < 0.78) {
      this.exitFinaleToJourney();
    }

    return {
      scrollProgress: p,
      nativityVisibility: overallSceneAlpha * (1 - scene3Weight),
      interiorVisibility: scene3Alpha,
    };
  }

  startLoop() {
    const tick = (nowMs) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;
      const timeSec = nowMs / 1000;

      // Avance automático por tiempo si el usuario no ha tomado el control del scroll
      if (this.phase === 'JOURNEY' && this.autoPlay) {
        const rate = this.targetProgress < 0.54
          ? 0.54 / (CONFIG.durationsMs.nativityAct / 1000)   // ~10s para Escena 1 + 2
          : (CONFIG.timeline.finaleTrigger - 0.54) / (CONFIG.durationsMs.interiorAct / 1000); // ~7s para Escena 3

        this.targetProgress = Math.min(1, this.targetProgress + rate * dt);
        this.setScrollFromProgress(this.targetProgress);
      }

      // Interpolación amortiguada (damping) para suavidad total en scroll táctil y rueda
      const smoothRate = this.autoPlay ? 1 : Math.min(1, dt * 7.5);
      this.currentProgress = lerp(this.currentProgress, this.targetProgress, smoothRate);

      // Fade-in progresivo y fluido al entrar desde Hero o Reinicio (sin cortes secos)
      const introTarget = this.phase === 'HERO' ? 0 : 1;
      this.sceneIntroAlpha = lerp(this.sceneIntroAlpha, introTarget, Math.min(1, dt * 3.2));

      // Aplicar timeline a las escenas CSS y obtener estado para los Canvas
      const fxState = this.applyVisualTimeline(this.currentProgress);

      // Render de ambos lienzos Canvas sincronizados a 60fps
      this.starfield.render(timeSec, this.currentProgress);
      this.fx.updateAndRender(dt, timeSec, fxState);

      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  }
}

/* ============================================================================
   INICIALIZACIÓN AL CARGAR EL DOCUMENTO
   ============================================================================ */
document.addEventListener('DOMContentLoaded', () => {
  window.christmasShowroom = new ShowroomController();
});
