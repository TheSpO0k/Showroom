# Noche de Luz — Showroom Navideño Inmersivo

Experiencia web inmersiva *one-page* 100% procedural (sin etiquetas `<video>` ni videos externos), diseñada con **HTML5, CSS3 (Tailwind CSS), JavaScript Vanilla y HTML5 Canvas 2D**, optimizada tanto para escritorio como para dispositivos móviles (`100dvh`, scroll táctil y presupuesto adaptativo de partículas).

---

## Estructura de archivos

```text
Showroom/
├── index.html          # Estructura semántica, precarga de imágenes y capas del escenario
├── styles.css          # Color grading nocturno, máscaras Light Leak / Bloom, Ken Burns y haz de luz
├── script.js           # Motores Canvas 2D, estrella narrativa unificada y timeline híbrido (scroll + tiempo)
├── README.md           # Esta guía de uso y personalización
└── assets/
    ├── escena1.jpeg    # Escena 1: El nacimiento bajo la estrella de Belén
    ├── escena2.jpeg    # Escena 2: Resplandor dorado intensificado sobre el pesebre
    └── escena3.jpeg    # Escena 3: Interior — María junto al pesebre y ventana superior derecha
```

---

## Cómo reemplazar las imágenes de las escenas

Tienes **dos formas** muy sencillas de usar tus propias imágenes:

### Opción A — Reemplazo directo (recomendado)
Sustituye los archivos dentro de la carpeta `assets/` manteniendo exactamente estos nombres:

- `assets/escena1.jpeg` — Nacimiento principal (toma inicial bajo la estrella).
- `assets/escena2.jpeg` — Evolución luminosa del nacimiento (idealmente mismo encuadre que la escena 1 para un fundido imperceptible).
- `assets/escena3.jpeg` — Escena interior (María y el pesebre con entrada de luz por la esquina superior derecha).

### Opción B — Cambiar rutas o nombres de archivo
Si prefieres usar otros nombres o formatos (por ejemplo `.jpg` o `.webp`), actualiza las rutas en **dos lugares**:

1. En `script.js`, dentro del objeto `CONFIG.images`:
   ```js
   const CONFIG = {
     images: {
       scene1: 'assets/escena1.jpeg',
       scene2: 'assets/escena2.jpeg',
       scene3: 'assets/escena3.jpeg',
     },
     ...
   };
   ```
2. En `index.html`:
   - Las etiquetas `<link rel="preload" as="image" href="...">` en el `<head>`.
   - Los atributos `src` y `data-src` de `#img-scene-1`, `#img-scene-2` y `#img-scene-3`.

> **Consejo de rendimiento:** Se recomienda exportar las imágenes en formato JPEG o WebP optimizado (aprox. `1600px–2048px` en su lado mayor y `< 450 KB` por archivo) para lograr una carga progresiva instantánea en móvil.

---

## Cómo funciona la experiencia

1. **Pantalla de Inicio (Hero):**
   Cielo estrellado nocturno (`#050a18`) con nieve suave y un botón central **Play** con pulso dorado (`#ffcf70`). Al hacer clic, una máscara radial dorada (`mix-blend-mode: screen`) envuelve la transición de entrada sin cortes.
2. **Escena Principal (Nacimiento — `escena1.jpeg` y `escena2.jpeg`):**
   - Efecto **Ken Burns** continuo (`object-fit: cover`) con unificación cromática global (`filter: sepia(0.15) contrast(1.05) brightness(0.95)`) y viñeta nocturna (`box-shadow: inset`).
   - Canvas 2D superpuesto con nieve física (viento lateral, profundidad y paleta fría/dorada), partículas doradas ascendentes y resplandor pulsante sobre la estrella que se intensifica al avanzar.
   - Transición híbrida: avanza automáticamente (~10 s) o responde en tiempo real al scroll con zoom suave hacia el pesebre y parallax 3D diferenciado entre fondo y nieve.
3. **Escena Interior (María y el pesebre — `escena3.jpeg`):**
   - Fundido cruzado enmascarado por un destello cálido de luz (*Light Leak / Bloom*).
   - Mantiene la nieve y añade un **haz de luz diagonal** animado con parpadeo (*shimmer*) desde la ventana superior derecha junto con motas doradas flotantes.
   - Tras ~7 s (o al continuar haciendo scroll), un nuevo destello dorado da paso al cierre.
4. **Cierre (Estrella fugaz y "¡Feliz Navidad!"):**
   - El **mismo objeto `BethlehemStar`** presente desde la Escena 1 viaja a la ventana de la Escena 3 y desde allí se lanza en diagonal desde la esquina superior derecha hacia el centro, dejando una estela de gradiente y chispas.
   - Al alcanzar el centro, estalla en un bloom radial dorado que revela **«¡Feliz Navidad!»** en tipografía serif elegante (`Cinzel` / `Playfair Display`) junto al botón **«Volver a ver»**, que reinicia la experiencia con un fade suave.

---

## Personalización rápida

Dentro de `script.js` puedes ajustar `CONFIG`:

- **`CONFIG.durationsMs`**:
  - `nativityAct`: duración automática de Escenas 1 y 2 (`10000` ms por defecto).
  - `interiorAct`: duración automática de Escena 3 (`7000` ms por defecto).
- **`CONFIG.performance`**:
  - Límites independientes de estrellas, copos de nieve, partículas doradas y chispas para escritorio (`*Desktop`) y móvil (`*Mobile`).

---

## Vista previa local

Puedes abrir `index.html` directamente en tu navegador o iniciar un servidor local ligero:

```bash
# Con Python 3
python -m http.server 8080

# O con Node.js (npx)
npx serve .
```

Luego visita `http://localhost:8080` (y prueba también en el modo responsivo móvil de DevTools).
