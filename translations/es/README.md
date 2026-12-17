# ⛽ Fuelier

Leer en: [🇬🇧 English](../../README.md)

> **Encuentra tu gasolinera ideal.**

Fuelier es una aplicación web moderna, rápida y de una sola página (SPA) diseñada para ayudarte a localizar las gasolineras más baratas y cercanas en tiempo real a partir de tu ubicación actual. Está optimizada para su despliegue en **GitHub Pages**.

---

## ⚡ Filosofía: Vibe Coding 🎵

Este proyecto ha sido desarrollado siguiendo al 100% la filosofía del **Vibe Coding**. En lugar de enredarse en arquitecturas complejas desde el inicio, programamos a través de la intuición y el flujo creativo, utilizando la Inteligencia Artificial como un copiloto de desarrollo ágil. Esto nos permite centrarnos en lo que realmente importa: la experiencia de usuario, las microinteracciones fluidas, el ritmo del desarrollo y la estética premium.

---

## ✨ Características Principales

*   **📍 Geolocalización Instantánea:** Encuentra estaciones de servicio a tu alrededor con solo un clic.
*   **📡 Precios en Tiempo Real:** Conexión directa y fluida con la API oficial del Ministerio de Industria de España para obtener precios actualizados al minuto.
*   **💶 Filtros Inteligentes:**
    *   Selecciona tu tipo de combustible (Gasolina 95, Diésel).
    *   Establece la distancia máxima que deseas recorrer.
    *   Filtra por tu presupuesto máximo.
*   **↕️ Ordenación Flexible:** Ordena los resultados por precio (las más baratas primero) o por cercanía en kilómetros.
*   **🗺️ Navegación Multiplataforma:** Enlaces directos para guiarte hasta la estación usando **Google Maps**, **Waze** o **Apple Maps**.
*   **📱 Diseño Premium e Interactivo:** Una interfaz de usuario totalmente adaptable a móviles y ordenadores, con transiciones suaves y selectores premium personalizados.

---

## 🛠️ ¿Cómo funciona internamente?

Fuelier funciona al 100% en el navegador del usuario de forma rápida y segura mediante tres sencillos pasos:

```mermaid
graph TD
    A[📍 Obtener Ubicación del Usuario] --> B[📡 Consultar Precios en API Pública]
    B --> C[⚙️ Calcular Distancia en Tiempo Real]
    C --> D[🎨 Filtrar y Mostrar Resultados]
```

1.  **Geolocalización:** El navegador detecta tus coordenadas (latitud y longitud) con tu permiso previo.
2.  **Descarga:** Descarga los datos de precios de todas las estaciones de servicio de España a través de un servicio web oficial.
3.  **Cálculo en Cliente:** Mediante la fórmula matemática de *Haversine*, calcula al instante y en tiempo real la distancia exacta en kilómetros desde tu posición a cada gasolinera, mostrándote solo las más óptimas.

---

## 🚀 Cómo Empezar a Usarlo

### 🌐 Directamente en la Web
Puedes usar la aplicación al instante visitando la versión oficial en producción alojada en GitHub Pages:
👉 **[mrtech0.github.io/fuelier/](https://mrtech0.github.io/fuelier/)**

### 💻 En Local (Clonando el repositorio)
Si deseas ejecutar o modificar el proyecto en tu máquina local:

1.  **Clona** este repositorio en tu ordenador:
    ```bash
    git clone https://github.com/mrtech0/fuelier.git
    ```
2.  Entra en la carpeta del proyecto.
3.  Levanta un servidor HTTP local ligero (por ejemplo `npx serve .` o `python -m http.server 8000`) y abre `http://localhost:8000` en tu navegador. Los navegadores modernos requieren un contexto seguro (`https://` o `http://localhost`) para permitir la geolocalización de forma fiable.
4.  ¡Listo! Ya puedes empezar a buscar las gasolineras más convenientes para tu bolsillo.

### 🧪 Ejecutar pruebas
Requiere Node.js (v20+):
```bash
node --test
```

---

## 📁 Estructura del Proyecto

*   `index.html` - Interfaz visual semántica y accesible.
*   `fuelier-core.js` - Lógica pura de dominio: cliente resiliente de la API oficial con fallback histórico, caché TTL, cálculo de distancias, filtrado y ordenación.
*   `app.js` - Controlador de UI, renderizado seguro en DOM, internacionalización y selectores accesibles.
*   `styles.css` - Sistema de diseño adaptable con estados de foco visible y soporte para movimiento reducido.
*   `tests/` - Suite de pruebas automatizadas con Node.js (`node --test`).
*   `assets/` - Logotipos e iconos de navegación (Google Maps, Waze, Apple Maps).
