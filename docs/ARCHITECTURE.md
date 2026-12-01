# Arquitectura y contratos

## Estructura

React Native0.88.1, React19.3, Expo58.1.0/SDK58, TypeScript6, Expo Router y expo-sqlite58.0.18. Android nativo prioritario. Se conserva **ruta → pantalla → hook → repositorio → SQLite**: rutas en src/app, componentes en features, coordinación en hooks y SQL exclusivamente en data. SQLite es la única fuente de negocio; no hay ORM ni servicios remotos.

Tokens/temas en features/habits/design-tokens.ts; componentes comunes en ui.tsx. Pantallas Hoy/Gestión/Historial usan filas compactas; tarjetas para grupos/indicadores, no para toda acción. Feather y react-native-svg existentes. Se conserva la fuente del sistema y el escalado; áreas táctiles mínimas48dp. Los gráficos tienen unidades, leyendas y alternativas textuales, sin interpolar datos ausentes.

## Esquema7 y fechas

Migraciones incrementales1–6 conservadas sin reescribirlas; se añade 6→7. Activities legado permanece sin conversión automática. Categories → habits; habit_entries guarda unicidad(habit_id,local_date), estado, valor y snapshots de título/categoría/tipo/unidad. FK RESTRICT activadas/verificadas por conexión. Habit_schedules tiene vigencias semiabiertas, máscara semanal1–127 y triggers contra solapamientos. Habit_inactive_periods conserva intervalos de inactividad al reactivar, sin cambiar frecuencias ni borrar historia.

Fechas civiles locales ISO independientes de marcas temporales UTC. Creación/archivado locales acreditados delimitan historia; el archivado incluye su día, una reactivación posterior registra inactividad desde el día siguiente hasta hoy exclusivo. Mismo día: sin intervalo. Legado sin fecha local: desconocido, no se deduce de UTC. Entradas reales tienen prioridad en consultas; sin snapshot se identifica el nombre actual, nunca se inventan nombres/categorías pasados.

Cantidad: entero de milésimas de unidad; duración: segundos enteros. Cero, NULL y ausencia de fila son distintos. Tipos/unidades históricos no se alteran mientras haya entradas. Cambiar estado conserva valor salvo edición explícita. Hoy corrige/retira solo la fecha actual; la interfaz histórica sigue siendo de consulta.

## Unidades y migración 7

El catálogo y su validación viven en data/measurements.ts; UnitSelect solo presenta grupos, búsqueda y entrada contextual. No hay tabla extra de unidades: la UI reutiliza identificadores únicos de los hábitos ya cargados. El repositorio valida la representación canónica, SQL parametrizado conserva el texto y los snapshots se bloquean con registros. Letras Unicode, números y símbolos de medida limitados; NFC/espacios se aplican solo a entradas nuevas, nunca a filas históricas. Se distingue el caso de símbolos personalizados. Validar un respaldo 7 comprueba también el contrato Unicode/canónico de tipos/unidades. SQLite impone tipo/longitud, espacios, controles y caracteres peligrosos; no implementa expresiones regulares Unicode.

Los CHECK de 5/6 enumeraban cinco unidades. La migración 7 reconstruye exclusivamente habits/habit_entries mediante el procedimiento general de SQLite: FK temporalmente OFF fuera de la transacción exclusiva de inicialización/candidata, copia exacta de columnas/IDs, conservación/recreación de índices y triggers y comprobaciones FK/integridad antes del commit. Ante un fallo, rollback de DDL/datos/metadatos; FK ON en finally. No se usa writable_schema, no se elimina historia, no se convierte un valor y no se añade un registro. El manifiesto de una generación restaurada avanza atómicamente a 7.

Se admiten respaldos anteriores 1–6 tras validación y migración solo en copia aislada. Un binario 1.0.3 no puede abrir una base 7: no hacer downgrade sobre sus datos. La recuperación anterior requiere su respaldo anterior compatible; se conservan APK, tags y copias. La actualización nativa a 1.0.4/esquema7 se verificó mediante copias consistentes antes/después, sin cambios en las filas de negocio.

Fuentes aplicadas: [Expo SQLite SDK58](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/) y [procedimiento general ALTER TABLE de SQLite](https://www.sqlite.org/lang_altertable.html#otheralter).

## Escrituras, concurrencia y lecturas

SQL parametrizado, cola withDataAccess compartida por lecturas/escrituras y mantenimiento. Cada eliminación de hábito comprueba el conteo confirmado dentro de una transacción y elimina únicamente entradas, frecuencias, inactividad y el hábito seleccionado. Fallos hacen rollback; nunca elimina categorías compartidas. Categorías con hábitos o snapshots se bloquean. Retirar registro borra solo hábito/fecha actual y es repetible sin duplicación.

Una restauración avanza dataRevision; escrituras antiguas se rechazan. Hooks bloquean acciones simultáneas, actualizan la pantalla enfocada y refrescan al volver a otras pestañas. Pantallas ocultas invalidan caché cuando corresponde sin ejecutar agregaciones. La carga diaria comparte un turno de cola con **dos SELECT** y deriva Hoy de los hábitos ya leídos, evitando la consulta duplicada. Una notificación durante lecturas conserva el reintento; la ya incluida en una escritura no provoca otro pase redundante. Respuestas de filtros/fechas anteriores no reemplazan respuestas actuales.

## Indicadores

Estadísticas SQL por fecha/hábito/categoría; períodos 7/30/90, mes actual o rango inclusivo hasta hoy, máximo 90 días. Estados: realizados, pendientes, sin registro, no programados y desconocidos. Observables = realizados+pendientes+sin registro; registrados = realizados+pendientes. Realizados/registrados y cobertura registrados/observables solo con denominador positivo; cero denominador se presenta no disponible. Descanso/inactividad/desconocido no se penalizan.

Sin snapshot no se asigna una categoría histórica; los filtros por categoría conservan ese contexto desconocido y no presentan cobertura engañosa. Densidad cuenta registros existentes, no productividad. Las comparaciones no mezclan denominadores incompatibles.

Análisis numérico: un hábito/tipo/unidad por consulta; incluye valores no NULL independientemente del estado, incluido cero. Total cuando es semánticamente válido, promedio, mínimo, máximo, mediana y observaciones. Sumas exactas enteras; presentación convierte milésimas/segundos. Límites de 90 días y unidades verificadas impiden mezclas y pérdida de precisión. Series no interpolan ausencias; puntos/filas dan valores exactos. No se añaden objetivos ni puntuaciones.

## CSV y archivos

Solo entradas reales; snapshots históricos cuando existen. Encabezados estables definidos en src/data/csv.ts/CSV_HEADERS: identificadores, fecha local, títulos/categorías, tipo/estado/valor/unidad y marcas disponibles. UTF-8 con BOM, coma, CRLF, todas las celdas entre comillas y escape doble de comillas internas. Decimal punto; cantidad serializada desde entero sin división flotante, duración en segundos; value_is_null distingue NULL/booleanos de cero.

Textos potencialmente ejecutables como fórmulas se prefijan con apóstrofo, incluyendo prefijos de espacios/controles y equivalentes relevantes. Es mitigación para hojas de cálculo, no garantía ante reinterpretaciones posteriores; altera deliberadamente esos campos de texto. Excel: Datos → Desde texto/CSV → UTF-8 → delimitador coma. No cambiar el contrato por el delimitador regional.

Guardar usa SAF/Directory.pickDirectoryAsync sin permiso general, crea documento nuevo con sufijos ante colisión, transfiere por FileHandle en bloques de 64 KiB y compara longitud/SHA256 tras cerrar. No usa copy(overwrite:true) sobre un URI SAF recién creado. Cancelación exacta del SDK es distinta de fallo; ENOSPC no anuncia éxito ni borra el original. Compartir no acredita recepción.

## Respaldo y recuperación

SQLite Backup API genera snapshot consistente de la conexión activa, nunca copia directamente WAL abierto. Identidad de aplicación/modo/target, versión de app/esquema, estructura/índices/triggers exactos, integrity_check, foreign_key_check y restricciones de negocio se validan en copia temporal aislada. Corruptos/ajenos/futuros/cruces normal-DEMO se rechazan. Migraciones compatibles solo en candidatas; la migración 6 actualiza metadatos del esquema atómicamente cuando una generación restaurada activa ya tiene app_backup, evitando fallo en el segundo arranque.

Restaurar exige confirmación y preventiva verificada. El mantenimiento serializa lecturas/escrituras, cierra/reabre conexiones y publica otra generación mediante control transaccional. Recuperación desde preventiva verifica y crea otra candidata; nunca convierte la única copia protegida en activa. Fallos de recursos o versiones futuras no vuelven silenciosamente a datos antiguos. Archivos/generaciones se conservan, sin retención ni eliminación automáticas. No hacer downgrade de una base 6 a binario/esquema 5.

SQLite.defaultDatabaseDirectory nativo Android es ruta absoluta; FileSystem requiere URI normalizado por sqliteFileUri. Conservar el contrato SQLite y los URI iOS existentes. Esta frontera requiere evidencia nativa; Node no la certifica.

## Producción y herramientas

com.personalanalytics.app, versión 1.0.4/code 9, misma firma local. EXPO_PUBLIC_DEMO=0: Metro sustituye exclusivamente el generador por una guarda sin acceso a almacenamiento. Sin controles DEMO de producción. Apariencia fuera de negocio, en KV separado por modo; no cambia esquema ni restaura preferencias al reemplazar hábitos.

QA explícita: PAA_INTERNAL_TEST=1 y EXPO_PUBLIC_DEMO=1 genera com.personalanalytics.internaltest, con sandbox/URI propios. Datos/pruebas/fixture reproducible quedan en el repositorio. Builds comparten carpeta nativa: no ejecutar ambos simultáneamente. CNG/config plugins, clave preservada/comparada, sin edición manual nativa. Firma local de prueba, no publicación en tiendas. Recursos editables originales en assets/brand, generación PNG con herramientas Windows existentes.

Referencias aplicadas: [Expo SDK58](https://docs.expo.dev/versions/v58.0.0/), [SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/), [planificador SQLite](https://www.sqlite.org/queryplanner.html), [rendimiento RN](https://reactnative.dev/docs/performance), [listas RN](https://reactnative.dev/docs/optimizing-flatlist-configuration), [estructura Android](https://developer.android.com/design/ui/mobile/guides/layout-and-content/content-structure), [navegación](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns), [divulgación progresiva](https://www.nngroup.com/articles/progressive-disclosure/) y [minimalismo](https://www.nngroup.com/articles/aesthetic-minimalist-design/). Material3 requiere JavaScript; las guías Android accesibles complementan esa referencia sin copiar recursos de otras aplicaciones.

## Diagrams verified against schema 7

The route → screen → hook → repository boundary is shown in the README. These diagrams describe business relationships and native recovery, not remote services.

```mermaid
erDiagram
    categories ||--o{ habits : current_category
    categories ||--o{ habit_entries : snapshot_reference
    habits ||--o{ habit_entries : records
    habits ||--o{ habit_schedules : validity
    habits ||--o{ habit_inactive_periods : inactivity
    categories {
        INTEGER id PK
        TEXT name
        TEXT name_key UK
    }
    habits {
        INTEGER id PK
        INTEGER category_id FK
        TEXT title
        TEXT title_key
        TEXT kind
        TEXT unit
        TEXT created_local_date
        TEXT archived_local_date
        TEXT archived_at
    }
    habit_entries {
        INTEGER id PK
        INTEGER habit_id FK
        INTEGER category_id FK
        TEXT local_date
        INTEGER completed
        INTEGER value
        TEXT kind
        TEXT unit
        TEXT habit_title
        TEXT category_name
    }
    habit_schedules {
        INTEGER id PK
        INTEGER habit_id FK
        TEXT valid_from
        TEXT valid_until
        INTEGER weekdays
    }
    habit_inactive_periods {
        INTEGER id PK
        INTEGER habit_id FK
        TEXT valid_from
        TEXT valid_until
    }
```

`habits(category_id,title_key)` and `habit_entries(habit_id,local_date)` are composite unique constraints; schedule/inactivity validity is protected by overlap triggers. FK deletion is restricted and repository transactions explicitly remove selected dependent rows. Timestamps/secondary columns are omitted for readability. The independent legacy `activities` table remains; it is not part of the habit relationships. Backup manifests and the active-generation control database are operational metadata outside this business ER diagram.

```mermaid
flowchart TD
    B[Explicit backup action] --> S[SQLite Backup API snapshot]
    S --> V[Validate identity, schema, integrity and business rules]
    V --> E[Save verified external copy or Share]
    R[Choose restore file] --> T[Isolated temporary candidate]
    T --> M[Validate and migrate compatible copy]
    M --> C[Explicit replacement confirmation]
    C --> Q[Serialized maintenance lock and revalidation]
    Q --> P[Verified preventive snapshot]
    P --> O[Close active connection and open candidate]
    O --> D[Commit active-generation pointer]
    D --> N[Publish connection and notify screens]
    O -->|Failure before commit| F[Reopen preserved prior generation]
    D -->|Interrupted reopening| G[Validated recovery policy on next startup]
```

Candidates, preventive copies and previous generations are retained. The pointer is transactionally committed; a later startup validates before recovery rather than silently accepting arbitrary old data. Node interruption tests exercise contracts; device acceptance has separate limits in TESTING.

## Perfiles y conservación interna

La configuración Expo y los scripts debug/release comparten scripts/lib/android-profile.cjs. Solo 0/0 (o valores omitidos) produce com.personalanalytics.app; 1/1 produce com.personalanalytics.internaltest. Las combinaciones incompletas o inválidas fallan antes de CNG/Gradle. El build reconcilia CNG sin --clean, preserva la clave y valida applicationId, versión y el paquete real del APK antes de exportar o instalar. Un bloqueo exclusivo evita builds simultáneos. Un lock de proceso interrumpido requiere revisión manual, no borrado automático.

Los punteros de recuperación solo aceptan generaciones del mismo modo, además de la validación posterior de identidad de cada copia. La política de conservación está en TESTING: no se elimina automáticamente ningún archivo de base, copia o generación. No se añade una interfaz de limpieza sin un inventario fiable de referencias y uso.
