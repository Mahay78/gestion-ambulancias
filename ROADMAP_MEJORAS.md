# 📋 Hoja de Ruta de Mejoras (Roadmap) — Ambu-lzflota Gestión de Flota

- **Repositorio GitHub**: `https://github.com/Mahay78/gestion-ambulancias`
- **Web App Móvil / Tablet (PWA)**: `https://mahay78.github.io/gestion-ambulancias/`
- **Alcance de Negocio**: Gestión de flota de **21 ambulancias**, **2 roles** (`Encargado` y `Operador`), partes rápidos desde unidades (`?modo=parte`), reparaciones en **talleres externos**, **almacén propio de repuestos** suministrados a talleres/vehículos y **cero campos económicos**.

---

## ✅ Fases Completadas

### Base Operativa (Fases 0–2)
- [x] **Fase 0 — PWA y Documentación**: Service Worker offline (`public/sw.js`) con aviso de nueva versión disponible, backup automático con punto de restauración en IndexedDB, medidor de cuota, compresión automática de fotos, historial de renovación de documentos y alertas de `ITV`, `Seguro`, `Certificado Técnico-Sanitario` y `Ficha Técnica` a **30 / 15 / 7 días y vencidos**.
- [x] **Fase 1 — Talleres Externos y Órdenes**: Eliminación total de campos monetarios; directorio de **Talleres Externos**, **Órdenes de Reparación Externas** (`Reportada → Asignada → En taller → Reparada → Cerrada`), informe de taller, garantía, albarán imprimible con firma de entrega de repuestos y sincronización automática de disponibilidad.
- [x] **Fase 2 — Almacén, Dotación y Campa**: Stock de repuestos sin costes con categorías y SKU opcional, trazabilidad de movimientos, dotación a bordo `OK / FALTA`, mapa visual 360° de carrocería, panel visual de neumáticos y doble batería, etiquetas QR A4 (unidades y almacén), escáner de matrículas y códigos de barras/QR, exportación `.ICS` y notificaciones locales PWA.

### Consolidación Técnica y Evolución (Plan Maestro)
- [x] **Seguridad y Blindaje**: Reglas endurecidas en `firestore.rules` y `storage.rules` exigiendo Firebase Auth no anónimo (`isStaff()`), manteniendo lectura pública de `ambufleet_public` y creación validada de `ambufleet_unit_reports`; hashing PBKDF2 salado para PIN de Encargado (`src/utils/security.ts`) sin exponer el PIN inicial en UI/comentarios; token de `GOOGLE_DRIVE_SCRIPT.gs` migrado a `PropertiesService`.
- [x] **Fiabilidad Offline-First y Escalabilidad**: Corrección del registro de cambios offline en cola persistente (`dirtyKeysRef`), limpieza de cola solo tras ACK de Firestore, merge determinista LWW por `updatedAt`/`deletedAt` con compactación de tombstones (`src/utils/syncMerge.ts`), externalización automática de fotos y firmas base64 de `checklists` y `workOrders` hacia Firebase Storage, reintento con backoff exponencial y debounce de backups/matrículas públicas.
- [x] **Refactorización Modular y Bundle**: Extracción de `src/utils/fleetHydration.ts`, `src/utils/workshopStats.ts`, `src/constants/checklistTemplate.ts` (sacando ~1.000 líneas de fixtures demo del bundle de producción), `src/hooks/useDevicePreferences.ts`, `LoginScreen`, `ManagerPinModal`, `BackupAndSyncModal`, `SyncDiagnosticsModal`, `PwaUpdateBanner`, `IncomingUnitAlertBanner` y `MobileBottomNav`. Optimización de chunks en `vite.config.ts`.
- [x] **Calidad, CI/CD y Operativa**: Quality gates en `.github/workflows/deploy.yml` (`npm ci`, `tsc --noEmit`, `npm test` antes del build), suite ampliada de tests Vitest, panel de **Diagnóstico de Sincronización**, ranking operativo de talleres con reincidencia ≤ 90 días y filtros rápidos (`Críticas`, `Con garantía`) en Pizarra.

---

## 📌 Pasos de Despliegue Recomendados en Producción

1. **Publicar reglas de Firebase**: Ejecutar `firebase deploy --only firestore:rules,storage` (o pegar `firestore.rules` y `storage.rules` en Firebase Console) y crear cuentas Email/Contraseña en Firebase Auth para `Encargado` y `Operador`.
2. **Actualizar Apps Script**: Configurar `AMBUFLEET_SECRET_TOKEN` en *Configuración del proyecto → Propiedades de secuencia de comandos* y publicar una nueva versión del Web App con `GOOGLE_DRIVE_SCRIPT.gs`.
3. **Cambiar PIN inicial**: Acceder como `Encargado` → *Herramientas → Backup y Nube* y guardar un PIN personalizado de 4 dígitos (almacenado con PBKDF2).

---

## 🔮 Próximas Evoluciones Opcionales
- [ ] Dividir subcomponentes internos de `FleetView.tsx` y `WorkOrdersView.tsx` para facilitar pruebas de UI con React Testing Library.
- [ ] Añadir pruebas E2E con Playwright para flujos offline/online y envío de partes rápidos.
- [ ] Migrar colecciones de alto crecimiento (`checklists`, `workOrders`, `stockMovements`) a subcolecciones paginadas por documento si el histórico supera cientos de registros anuales.
