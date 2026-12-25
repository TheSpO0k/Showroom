# ✨ Nacimiento de Belén — Animación Web Interactiva

Experiencia animada interactiva en formato **16:9** construida con **HTML5 Canvas**, **CSS3** y **JavaScript vanilla** (100% estática, sin dependencias de build), optimizada para publicarse directamente en **GitHub Pages**.

![Vista previa del Nacimiento de Belén](./assets/preview.webp)

---

## 🌟 Características

- **Cierre festivo "¡Feliz Navidad!":** Aparece suavemente al finalizar la secuencia principal (~6.8 s) con tipografía decorativa (`Fredoka` + SVG dorado degradado con contorno oscuro, sombra y resplandor cálido), partículas destellantes y un botón discreto de **"Volver a ver"** que reinicia el recorrido.
- **Cielo nocturno vivo:** Estrella de Belén con pulso luminoso y haz cálido hacia el establo, nubes nocturnas a la deriva, cúmulos estelares centelleantes, polvo estelar flotante y estrellas fugaces periódicas cada 4.5–7 segundos.
- **Iluminación cálida:** Los tres faroles del establo y las ventanas lejanas de Belén emiten un parpadeo ámbar orgánico.
- **Aura del Niño Jesús:** Resplandor dorado pulsante alrededor del pesebre.
- **Micro-animaciones a 60 FPS:** Todos los personajes (María, José, Melchor, Gaspar, Baltasar, pastores) y animales (burrito, vacas, ternero, ovejas) cuentan con respiración suave, balanceo y ciclos de sprites en bucle mediante `requestAnimationFrame`.
- **Interactividad táctil y con ratón:** Haz clic o toca sobre cualquier personaje, animal o sobre la Estrella de Belén (`pointerdown` + respaldo `touchstart` con área táctil ampliada) para activar su saludo animado, destellos festivos y un suave sonido de caja musical sintetizado vía **Web Audio API** (con botón de silencio).
- **Diseño 100% Responsive y accesible:** Viewport limpio (`100dvh` × `100vw`, `overflow: hidden`), encuadre inteligente para escritorio, móvil vertical y móvil horizontal (con cielo nocturno extendido sin costuras), tipografía fluida con `clamp()`, botones táctiles de al menos `44×44px` con `env(safe-area-inset-*)`, precarga estilizada y soporte para `prefers-reduced-motion`.
- **Assets ultraligeros:** 14 capas y sprite sheets optimizados en formato `.webp` con transparencia limpia (peso total de producción **< 500 KB**).

---

## 📁 Estructura del Proyecto

```text
├── index.html
├── css/
│   └── styles.css
├── js/
│   └── main.js
├── assets/
│   ├── bg_clean.webp
│   ├── star_bethlehem.webp
│   ├── shooting_star.webp
│   ├── star_cluster.webp
│   ├── clouds.webp
│   ├── lantern_glow.webp
│   ├── jesus_manger.webp
│   ├── maria.webp
│   ├── jose.webp
│   ├── reyes_magos.webp
│   ├── pastores.webp
│   ├── burrito.webp
│   ├── vaca.webp
│   ├── oveja.webp
│   └── preview.webp
├── .nojekyll
└── README.md
```

---

## 💻 Probar en Local

Por restricciones CORS de los navegadores al abrir archivos locales (`file://`), sirve el proyecto con un servidor HTTP estático desde la raíz del repositorio:

### Opción 1: Node.js (`npx serve`)
```bash
npx serve .
```

### Opción 2: Python 3
```bash
python -m http.server 8000
```

### Opción 3: VS Code Live Server
Abre la carpeta del proyecto en VS Code y haz clic en **Go Live** sobre `index.html`.

Luego abre `http://localhost:3000` (o `http://localhost:8000`) en tu navegador.

---

## 🚀 Publicar en GitHub Pages

El proyecto utiliza **rutas relativas estrictas** (`./assets/`, `./css/styles.css`, `./js/main.js`) e incluye `.nojekyll`, por lo que funciona sin cambios tanto en dominios raíz como en subrutas (`https://<usuario>.github.io/<repositorio>/`).

1. Crea un nuevo repositorio en GitHub (por ejemplo, `nacimiento-belen`).
2. Conecta tu repositorio local y sube la rama principal:
   ```bash
   git branch -M main
   git remote add origin https://github.com/<tu-usuario>/<tu-repositorio>.git
   git push -u origin main
   ```
3. En GitHub, ve a **Settings** → **Pages** (en el menú lateral izquierdo).
4. En **Build and deployment** → **Source**, selecciona **Deploy from a branch**.
5. En **Branch**, elige `main` y la carpeta `/ (root)`, y haz clic en **Save**.
6. Espera 1–2 minutos y tu animación estará publicada en `https://<tu-usuario>.github.io/<tu-repositorio>/`.
