# Noche de Luz — Showroom Navideño Procedural

Experiencia web inmersiva *one-page* **100% procedural**, dibujada íntegramente por código en un único `<canvas>` fijo a pantalla completa (`position: fixed; inset: 0`). Sin etiquetas `<img>`, sin `background-image`, sin videos y sin cargas de texturas externas.

---

## Estructura del proyecto

```text
Showroom/
├── index.html          # HTML minimalista: pista invisible de scroll, <canvas>, Play y cierre
├── styles.css          # Posicionamiento del canvas fijo y estilos de los overlays
├── script.js           # Motor Canvas 2D con capas cacheadas, cámara continua y partículas
├── README.md           # Documentación y guía de uso
└── assets/             # Referencia visual y de paleta (no se carga en ejecución)
```

---

## Arquitectura de renderizado

- **Lienzo único (`#showroom-canvas`):** `devicePixelRatio` limitado a `2` (`1.5` en móvil) para rendimiento fluido.
- **Capas offscreen cacheadas (`OffscreenSceneCache`):**
  - Cielo nocturno profundo (`#050a18`, `#0b1a33`) con Vía Láctea y micro-estrellas deterministas.
  - Colinas de Judea, ciudad de Belén con ventanas cálidas y olivos.
  - Establo rústico de piedra y madera, Sagrada Familia, Reyes/pastores y animales con *rim light*.
  - Interior del establo (muro de piedra, ventana superior derecha, suelo de paja, María en oración y pesebre de madera).
  - Copias desenfocadas a baja resolución (`blurScale`) para simular **profundidad de campo (DoF)** progresiva a 60 fps.
- **Atlas de sprites radiales (`buildSpriteAtlas`):** Precalcula halos, nieve y bloom para evitar crear gradientes en cada frame.
- **Pools de partículas reutilizables (`ProceduralAtmosphere`):** Nieve con viento lateral siempre activa, partículas doradas ascendentes, motas en el haz de luz y chispas de la estrella fugaz.

---

## Secuencia continua (reloj normalizado `0 → 1`)

La línea de tiempo avanza automáticamente bajo `requestAnimationFrame` (~`21.5 s` en total) y responde al **scroll / gesto táctil** para acelerar o retroceder en cualquier momento:

1. **Fase 0 — Inicio:** Cielo estrellado con parpadeo senoidal y botón **Play** flotante. Al pulsarlo, la cámara inicia un zoom-out suave hacia el establo.
2. **Fase 1 — Nacimiento exterior:** Colinas, pueblo iluminado, establo rústico, haz de luz de la estrella guía, faroles parpadeantes, nieve con viento y polvo dorado ascendente.
3. **Fase 2 — Acercamiento al pesebre / María:** Zoom-in continuo hacia el arco iluminado envuelto en un destello cálido (*bloom*) y desenfoque progresivo del fondo, dando paso al interior dibujado proceduralmente con el haz diagonal de la ventana.
4. **Fase 3 — Cierre:** El mismo objeto `BethlehemStar` se desprende como estrella fugaz, cruza en diagonal dejando estela de partículas y estalla en un resplandor radial dorado que revela **«¡Feliz Navidad!»** (`Cinzel` / `Playfair Display`) y el botón **«Volver a ver»**.

---

## Personalización rápida

En `script.js` puedes ajustar:
- `AUTO_DURATION_SEC`: duración total del recorrido automático.
- `TIMELINE`: hitos normalizados (`0.00` a `1.00`) de cada fase y transición.
- `buildQualityProfile()`: límites de `maxDpr`, `offscreenScale`, `blurScale` y cantidad de partículas para escritorio y móvil.

---

## Vista previa local

Abre `index.html` directamente en tu navegador o sirve la carpeta con un servidor estático:

```bash
# Con Node.js
npx serve .

# O con Python 3
python -m http.server 8080
```
