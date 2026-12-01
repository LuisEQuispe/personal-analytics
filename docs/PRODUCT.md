# Producto

## Alcance vigente: v1.0.3

Aplicación Android para uso cotidiano, mobile-first, offline y privada. Almacenamiento local, costo operativo cero y arquitectura mantenible. Cuatro pestañas: Hoy, Historial, Estadísticas y Gestión; Ajustes independiente.

- Categorías personalizables y hábitos booleanos, de cantidad o duración. Frecuencia diaria o días de la semana, al menos uno, con vigencias históricas; cambios desde mañana.
- Un registro por hábito/fecha civil local. Estado y valor son independientes: realizado, pendiente, sin registro; cero es una medición, NULL es valor desconocido. No programado e información desconocida se distinguen.
- Hoy permite corregir estado/valor y retirar el registro actual. Historial sigue siendo de consulta; no hay edición retroactiva.
- Gestión crea/edita, archiva conservando datos, reactiva conservando inactividad y elimina definitivamente previa confirmación de nombre/conteo. Las categorías compartidas no se eliminan en cascada. Categorías con hábitos requieren reasignarlos; referencias históricas impiden borrarlas.
- Archivados legados sin fecha local acreditada no se reactivan adivinando el pasado. La edición conserva snapshots y protege tipo/unidad mientras existan registros.
- Calendario e historial filtrable, estadísticas descriptivas y análisis individual, gráficos/series/mapas de calor. Sin puntuaciones, rankings, metas, rachas ni predicciones.
- Exportación de entradas reales a CSV, guardar/compartir separados; respaldo SQLite consistente y restauración protegida. Apariencia persistente del sistema/clara/oscura.

## Unidades cuantitativas

Se conservan count/ml/km/pages/steps. Se añaden kg, g, L, m, cm, veces, capítulos, ejercicios y lecciones, con selección agrupada, búsqueda y unidades personalizadas reutilizables. Los nombres nuevos admiten 1–32 caracteres; se recortan espacios externos, se comprimen espacios ASCII y se aplica NFC solo a la entrada nueva. Se rechazan controles/invisibles, fórmulas, comillas y caracteres ajenos a nombres o símbolos de medida. Los nombres del catálogo reutilizan su identificador; l y mL reutilizan L y ml. Los símbolos personalizados conservan mayúsculas (MPa ≠ mPa); no se infieren equivalencias ni conversiones. Segundos s siguen reservados a Duración.

## Calidad y límites

Interfaz concisa, iconos Feather, tokens semánticos, listas compactas y divulgación contextual. Controles >=48dp, contraste, etiquetas accesibles y texto escalable; se respetan la fuente y preferencias del teléfono. No se convierte accesibilidad en una página informativa. Las pruebas completas no ejecutadas permanecen pendientes.

No se generan ejemplos en producción ni se ofrecen selectores DEMO. Las preferencias se conservan. Exportación/restauración son acciones explícitas y locales, sin transmisión automática. Los respaldos no tienen cifrado propio y deben guardarse en ubicaciones de confianza.

No se incluyen servidores, cuentas, sincronización, ORM, telemetría, suscripciones, recordatorios, nuevos tipos de registro ni servicios de pago. Web es complementaria y no comparte almacenamiento con Android.

## Dirección del producto

El alcance funcional está cerrado para uso personal. Solo mantenimiento y mejoras justificadas por necesidades reales, con prioridad en defectos comprobados, necesidades reales y actualizaciones de seguridad compatibles.

Contratos técnicos en [ARCHITECTURE.md](ARCHITECTURE.md).

Los builds con datos ficticios requieren el perfil interno completo y nunca utilizan el paquete normal. v1.0.4 amplía las unidades por una necesidad de uso real; no añade tipos de registros ni análisis avanzado.
