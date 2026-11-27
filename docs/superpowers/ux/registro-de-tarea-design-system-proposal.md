# Sistema visual — dirección C

Implementación aprobada: híbrida mobile-first para técnicos y administración. Referencia: CombiSales DESIGN.md, sección vigente 12 noviembre 2026; se conserva la identidad IMADA #34B27B, texto oscuro sobre acción primaria y superficies neutrales.

- Móvil <768: cabecera compacta, navegación inferior según capacidades, scroll natural y acciones persistentes que respetan navegación y safe areas.
- Tablet 768–1279: rail con tooltips, expansión superpuesta accesible; formularios y filtros táctiles.
- Escritorio >=1280: sidebar 15rem con preferencia persistente, tablas densas y calendarios operativos.
- Contenido máximo120rem; formularios42rem; detalles60rem. Padding14/16/24px. Títulos24/28px. Base16px,17px desde1920 y18px desde2400. Escala rem.
- Touch44px; foco visible; estados comunicados por texto y color; movimiento breve y reduced motion.
- Reutilizar PageContainer, PageHeader, OperationalToolbar, FilterBar, StatSummary, ResponsiveSheet, FormSection, ResponsiveDataView y primitivas ShadCN. Extensiones optativas, sin duplicar lógica.
- Una sola jerarquía y un solo propietario de scroll en overlays; cabecera/pie separados del contenido.

Los contratos backend, autorizaciones, adjuntos privados, PDFs y jornadas quedan intactos. WCAG2.2AA es un objetivo verificable; no se declarará conformidad total sin pruebas suficientes.
