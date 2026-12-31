# Bus Burgos

App web de los autobuses de Burgos: por dónde va cada uno, cuánto falta en tu parada, cómo llegar y guía durante el viaje.
Publicada en https://argu5454.github.io/buses-burgos/. No es una app oficial.

- La raíz es la app, ya preparada. No se edita aquí: se genera con `herramientas/publica.mjs` desde el código fuente (va en el zip de código de ATALAK).
- `motor.js` es el motor de ATALAK (Java) traducido a JavaScript. Tampoco se toca a mano.
- Los datos llegan de un servidor propio que solo contesta a móviles invitados. Aquí no hay claves ni datos de nadie: lo que cada persona guarda se queda, cifrado, en su móvil.
- `version.json`: versión y huella de cada archivo. Al abrir la app, si hay otra versión, se baja entera, se comprueba y se cambia sola.

## Instalar el icono
- iPhone (Safari): Compartir → «Añadir a pantalla de inicio».
- Android (Chrome): menú → «Añadir a pantalla de inicio».

## Datos y licencias
Ayuntamiento de Burgos, DGT, IGN-CartoCiudad (CC BY 4.0), © OpenStreetMap, OpenMapTiles y OpenFreeMap. Librerías: MapLibre GL JS (BSD-3) y fflate (MIT).
