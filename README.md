<div align="center">
   <img src="./assets/images/geoplan.png" alt="Geoplanta" width="160" />
   <h1>Geoplanta</h1>
   <p><strong>Monitoreo geoespacial y simulación de eventos ambientales con Heatmap, chat asistente e integración Supabase.</strong></p>
   <p>
      <a href="#caracteristicas">Características</a> ·
      <a href="#arquitectura">Arquitectura</a> ·
      <a href="#instalacion">Instalación</a> ·
      <a href="#simulacion">Simulación</a> ·
      <a href="#build">Build</a>
   </p>
</div>

---

## Visión general
Geoplanta es una aplicación móvil construida con Expo + React Native enfocada en visualizar y gestionar eventos ambientales (incendios, tala, emisiones CO₂) sobre un mapa con heatmap. Incluye:

- Persistencia de eventos en Supabase
- Simulación local (no persistida) de distintos tipos de eventos
- Chat asistente conectado vía Webhook (n8n) con varios modos de autenticación
- Panel de creación/edición rápido con animaciones
- Splash screen personalizado y pantalla intermedia `splash`
- Logout de sesión Supabase

## Características
1. Heatmap dinámico (react-native-maps + capa Heatmap)
2. CRUD de eventos (título, coordenadas, peso 1–10)
3. Simulación de categorías: 🔥 Fuego, 🪓 Tala, 🟣 CO₂
4. Streaming de simulación (regeneración cada 7s opcional)
5. Filtro por peso mínimo
6. Chat flotante con debugging toggle
7. Distinción visual de eventos simulados (badge SIM)

## Arquitectura
```
app/
   inicio.tsx        # Pantalla principal (mapa, heatmap, panel, chat, simulación)
   splash.tsx        # Pantalla inicial temporal
   (tabs)/           # Navegación por Expo Router (layout de pestañas)
components/         # Componentes UI reutilizables
hooks/              # Hooks de tema y esquema de color
constants/          # Temas / paleta
src/styles/         # Estilos externos (alias @styles)
```

## Dependencias clave
- expo-router, react-native-maps, react-native-reanimated
- @supabase/supabase-js para almacenamiento remoto
- nativewind (preparado para estilos utilitarios)

## Instalación
```bash
git clone git@github.com:benjaminheredia1/geoplanta.git
cd geoplanta
npm install
npx expo start
```

Si necesitas mapa: instala dependencias nativas compatibles (ya listadas en `package.json`).

## Variables sensibles
Actualmente algunas claves están en `app.json` (`extra`). Se recomienda migrarlas a `app.config.js` y usar prefijo `EXPO_PUBLIC_` o almacenamiento seguro antes de publicar.

## Simulación
En la pantalla principal:
- Botón “⚙ Simular” activa eventos sintéticos (no se guardan)
- Ajusta cantidad por categoría, activa/desactiva categorías
- “Regen” regenera lote; “Streaming ON” regenera cada 7s
- Badge “SIM” identifica eventos sintéticos

## Build (APK / AAB)
Perfiles definidos en `eas.json`:
```bash
eas build --platform android --profile preview     # APK interno
eas build --platform android --profile production  # AAB para Play Store
```
Asegúrate de tener `package-lock.json` actualizado.

## Scripts útiles
```bash
npm run start          # Desarrollo
npm run android        # Abrir en emulador Android
npm run ios            # iOS (requiere macOS)
npm run web            # Versión web
npm run tailwind:build # (si usas estilos Tailwind para web)
```

## Próximos pasos sugeridos
- Extraer secretos fuera de `app.json`
- Añadir tests unitarios básicos de generador de simulación
- Modo clustering de puntos / capas por categoría
- Internacionalización (i18n)

## Licencia
Pendiente de definir (MIT sugerida).

---
Hecho con cariño por @benjaminheredia1.
