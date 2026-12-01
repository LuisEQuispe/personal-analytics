<p align="center"><img src="assets/images/icon.png" width="88" alt="Icono de Personal Analytics" /></p>

# Personal Analytics

**Registro de hábitos privado para Android, offline y con estadísticas descriptivas.**

[English](README.md) · [Español](README.es.md)

Comprender la rutina resulta más sencillo cuando registros, contexto e historial permanecen juntos. Personal Analytics facilita registrar el día y consultar calendarios, gráficos y CSV sin cuentas, servidores, sincronización ni puntuaciones personales.

**Versión 1.0.4 · lanzamiento personal local · mantenimiento correctivo.** La interfaz está en español. Proyecto de portafolio de Ingeniería de Sistemas e Informática desarrollado iterativamente con asistencia de IA y comprobaciones automatizadas; la aceptación física se registra por separado y no se deduce de las pruebas.

## Producto

- Hábitos booleanos, cantidades y duraciones organizados por categorías.
- Unidades agrupadas y buscables, catálogo ampliado y nombres personalizados; sin convertir mediciones históricas.
- Frecuencia diaria o por días de la semana con vigencias históricas; los cambios empiezan mañana.
- Registro, corrección y retirada de entradas de hoy; cero, NULL y ausencia de registro siguen siendo distintos.
- Edición, archivado, reactivación, búsqueda y eliminación definitiva confirmada.
- Historial y calendario de consulta; estadísticas de 7/30/90 días, mes actual o rango acotado.
- CSV y respaldo/restauración SQLite verificados, con Guardar y Compartir independientes.
- Apariencia sistema/clara/oscura persistente, etiquetas accesibles y texto escalable.

Descansos e información desconocida no son incumplimientos. Las estadísticas conservan unidades, snapshots y denominadores explícitos. No hay rachas, rankings, predicciones ni recomendaciones automáticas.

## Capturas reales

Obtenidas del release Android de QA aislado con registros ficticios, nunca de la aplicación personal. El banner DEMO identifica ese entorno. Se respetan las preferencias de fuente del dispositivo. Las capturas no certifican accesibilidad completa.

<p>
<img src="docs/screenshots/today.png" width="170" alt="Hoy: hábitos diarios agrupados" />
<img src="docs/screenshots/history.png" width="170" alt="Historial: calendario y fecha seleccionada" />
<img src="docs/screenshots/statistics.png" width="170" alt="Estadísticas: indicadores y gráfico" />
<img src="docs/screenshots/management.png" width="170" alt="Gestión: acciones contextuales de hábitos" />
<img src="docs/screenshots/settings.png" width="170" alt="Ajustes: apariencia y herramientas locales" />
<img src="docs/screenshots/unit-selector.png" width="170" alt="Selector de unidades: grupos y búsqueda" />
</p>

Las capturas son una demostración estática del producto. No se ofrece un servicio alojado ni una demo interactiva simulada.

## Tecnologías y arquitectura

React Native 0.88.1 · React 19.3 · TypeScript 6 · Expo SDK 58 / Expo 58.1.0 · Expo Router · expo-sqlite · react-native-svg · iconos Feather.

```mermaid
flowchart LR
    R[Rutas Expo Router] --> S[Pantallas y componentes]
    S --> H[Hooks: carga, errores y actualización]
    H --> Q[Repositorios: SQL parametrizado]
    Q --> A[Acceso serializado]
    A --> DB[(SQLite local)]
    H --> F[Acciones explícitas CSV y respaldo]
    F --> L[Selector nativo o menú Compartir]
```

El esquema de negocio **7** utiliza categorías, hábitos, entradas, vigencias de frecuencia e intervalos de inactividad. Las cantidades se representan en milésimas enteras y las duraciones en segundos. Las fechas civiles locales y las marcas UTC tienen significados distintos. Claves foráneas, unicidad hábito/fecha, migraciones incrementales, transacciones y snapshots protegen los datos. Se conserva la tabla de actividades anterior, sin convertirla ni borrarla.

Después de instalar, el funcionamiento es local. SQLite Backup API evita copiar una base abierta en WAL. Restaurar valida una candidata aislada, crea una preventiva verificada y coordina conexiones y recuperación. Las preferencias permanecen separadas de los respaldos de negocio. Consulta los [diagramas del esquema y recuperación](docs/ARCHITECTURE.md).

```text
src/app/           Rutas y navegación
src/features/      Pantallas, UI compartida, temas y gráficos
src/hooks/         Carga, operaciones y actualización
src/data/          SQL, migraciones, analítica y recuperación
src/services/      Límites nativos/web de almacenamiento y archivos
scripts/           Compilación, recursos y fixtures aisladas
tests/             Pruebas Node SQLite y contratos
assets/brand/      Fuentes editables de identidad
docs/              Arquitectura, pruebas y seguridad
```

## Ejecución local

Utiliza Node **24** y npm. Clona o descarga el código en cualquier carpeta:

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npx.cmd expo-doctor
npx.cmd expo install --check
```

En otras terminales usa `npm`/`npx` sin `.cmd`. Estas comprobaciones no necesitan credenciales ni archivos privados. Conserva el lockfile y no fuerces correcciones de auditoría. La suite actual contiene **130 pruebas** (124 conservadas y seis regresiones de unidades/migración), con SQLite aislado y sin datos personales. El [workflow de calidad](.github/workflows/checks.yml) se ejecuta con push a main, pull requests dirigidas a main y manualmente. La [ejecución de calidad de 1.0.3](https://github.com/LuisEQuispe/personal-analytics/actions/runs/46341741233) aprobó 124 pruebas, instalación, tipos y lint. Actions registra los resultados por commit. Consulta [Pruebas](docs/TESTING.md).

### Android

Para compilar localmente instala Android Studio/JDK y los componentes SDK indicados en [TESTING](docs/TESTING.md). Configura `JAVA_HOME` y `ANDROID_HOME` para tu equipo si falla la detección. Los scripts utilizan rutas relativas y variables de entorno, configuración portable.

```powershell
$env:EXPO_PUBLIC_DEMO="0"
$env:PAA_INTERNAL_TEST="0"
# QA USB requiere ambas banderas en 1; consulta TESTING.
# Release independiente, con JavaScript y recursos:
npm.cmd run build:apk
```

El desarrollo USB usa Metro. El release se genera en `.expo/apk/personal-analytics-normal-v1.0.4-release.apk`; los APK no se incluyen en Git. El helper actual está orientado a Windows/ARM64 y conserva su clave local. Una copia nueva puede generar su propia firma de prueba, pero **no actualizar una instalación existente sin su clave de firma compatible**. No desinstales producción ni borres almacenamiento para eludir una incompatibilidad de firma. Utiliza otro dispositivo/emulador o el paquete QA aislado.

Expo Go y web son complementarios. `npm.cmd run web` inicia la vista previa; SQLite web requiere WASM y las cabeceras de aislamiento configuradas. Navegador y Android tienen almacenamiento independiente. La aceptación de respaldo/restauración nativos requiere Android.

### Datos reproducibles de evaluación

```powershell
npm.cmd run demo:generate -- --end 2026-11-27 --seed 222 --habits 24
npm.cmd run demo:start
```

El primer comando crea una base independiente de 90 días en `.demo/`, sin sobrescribir archivos. El segundo inicia una sesión de desarrollo DEMO con identidad propia; no importa automáticamente el archivo del generador CLI. Para QA Android usa `PAA_INTERNAL_TEST=1` junto con `EXPO_PUBLIC_DEMO=1` y sigue [TESTING](docs/TESTING.md). Producción excluye el generador y no ofrece un selector de modo. Nunca restaures fixtures en la base personal.

## Seguridad y limitaciones

- Sin transmisión automática, telemetría, login, sincronización ni permisos generales de almacenamiento.
- Los respaldos contienen información privada **sin cifrado propio**. Consérvalos en ubicaciones de confianza. Restaurar reemplaza registros y exige confirmación y preventiva.
- CSV UTF-8/BOM, delimitador coma y mitigación de fórmulas. Excel: **Datos → Desde texto/CSV**, UTF-8 y coma.
- La auditoría señala tres paquetes moderados por un aviso indirecto de minimatch en herramientas fingerprint de Expo. La configuración predeterminada documentada no activa la ruta vulnerable; estos paquetes no aparecen en el bundle normal inspeccionado. No se identificó una solución oficial compatible. Fuentes y alcance en la [evaluación de seguridad](SECURITY.md).
- Navegación completa TalkBack, texto ampliado exhaustivo, todos los proveedores SAF e interrupciones físicas arbitrarias no están certificados. Node y empaquetado no sustituyen la aceptación física.

## Documentación

[Producto](docs/PRODUCT.md) · [Arquitectura](docs/ARCHITECTURE.md) · [Pruebas](docs/TESTING.md) · [Seguridad](SECURITY.md) · [Contribuir](CONTRIBUTING.md) · [Avisos de terceros](docs/THIRD_PARTY_NOTICES.md)

## Licencia

[MIT](LICENSE) © 2026 LuisEQuispe para las contribuciones originales. Los componentes de terceros conservan sus propias licencias; consulta los [avisos de terceros](docs/THIRD_PARTY_NOTICES.md), incluida la atribución original de la plantilla Expo.

Cambios de mantenimiento: [CHANGELOG](CHANGELOG.md).
