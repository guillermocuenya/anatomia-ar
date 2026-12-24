# Anatomía en vivo

App web educativa: apuntás la cámara a una persona y aparecen sus huesos, músculos, órganos, vasos y nervios ubicados sobre el cuerpo, siguiendo el movimiento, con los nombres de cada parte en español y en latín.

- **Cámara, foto o modelo 3D.** En los tres casos podés tocar una parte para ver su nombre y su función.
- **Nombres:** ocultos, visibles o en modo repaso (tocás «?» para descubrirlos).
- **Todo ocurre en el dispositivo.** No hay servidor y el video no se envía.

Es un modelo de referencia (varón adulto) adaptado a la postura. No muestra el interior real de la persona ni sirve para diagnosticar.

## Probarla en tu computadora

```
python -m http.server 8000
```

y abrí http://localhost:8000. La cámara sólo funciona en `localhost` o con `https`.

## Cómo está hecha

| Archivo | Qué hace |
|---|---|
| `app.js` | Pantallas, cámara, etiquetas y búsqueda |
| `rig.js` | Ajusta el modelo a los puntos del cuerpo y de la cara |
| `dibujo.js` | Dibuja las capas con WebGL 2 |
| `datos/` | Capas anatómicas articuladas y catálogo de nombres |
| `vendor/` | MediaPipe (detección) y tipografía |
| `tools/` | Scripts que generaron `datos/`. Los textos de función están en `tools/info.json` y las correcciones de nombres en `tools/nombres-es.json` |

Al publicar cambios en `datos/` o `vendor/`, subí el número de versión en `sw.js` para que los celulares descarguen lo nuevo.

## Créditos y licencias

- **`datos/`: CC BY-SA 4.0.** Modelos y nombres de [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy), basados en BodyParts3D © The Database Center for Life Science; corteza cerebral de Brain for Blender (Anderson M. Winkler, CC BY-SA 3.0); riñones del Human Reference Atlas (CC BY 4.0). Tomados de [Svitylo 3D Anatomy Data](https://www.npmjs.com/package/@authorod/svitylo-3d-anatomy-data) 1.2.0. Cambios: selección de piezas, unión por capas, articulación y ajustes en los nombres.
- **MediaPipe Tasks Vision** y sus modelos: © Google, Apache 2.0.
- **Archivo** (tipografía): SIL Open Font License 1.1.

Los textos sobre función e inervación no pasaron una revisión anatómica independiente.
