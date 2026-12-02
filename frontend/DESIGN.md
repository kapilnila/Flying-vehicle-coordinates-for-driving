# Fieldwork interface

The console uses a cartographic visual language: graphite text, forest-green
actions, a light neutral workspace, and coordinate grids. Its visualizations use
entered or saved observations; there are no invented fleet counts or traces.

## Structure

- `Workspace.tsx`: grouped navigation, service status, breadcrumbs, UTC clock,
  skip link, and the native-dialog tool switcher (`Ctrl/Cmd K`).
- `Icons.tsx`: the shared SVG icon set and layered-coordinate brand mark.
- `ObservationPreview.tsx`: live unsaved input preview and quantized latitude/
  longitude cells. The diagram is explicitly a schematic rather than a basemap.
- `Operations.tsx`: capture-time freshness and coordinate plot, with real zoom
  and fit controls. Its latitude/longitude axes are not distance-preserving.
- `style.css`: shared surfaces, typography, spacing, focus states, and responsive
  rules. The application uses the same controls across every screen.

## Typography and assets

Manrope is the interface family; IBM Plex Mono is used for IDs and numerical
metadata. Latin WOFF2 assets are bundled through Vite, so runtime font rendering
does not contact a third-party service. Their SIL Open Font Licenses are included
under `src/assets/fonts/`.

## Layout and behavior

Desktop uses a fixed-width sticky navigation rail and a fluid workspace. Short
desktop windows use compact rail spacing. At smaller widths, editing and preview
panels stack; mobile uses horizontally scrollable navigation and contained table
scrolling. Technical and operational explanations are available near the task or
in expandable notes. Keyboard focus is visible, and reduced-motion preferences
disable transitions.

The redesign preserves API requests, persistence, idempotency, timed generation,
device permissions, import validation, and failure states. The new tool switcher
supports filtering, arrow keys, Enter, Escape, modal focus, and focus restoration.

## Verification

`tests/workspace.spec.ts` verifies tool switching, focus restoration, unsaved
preview updates, bundled-font availability, plot zoom/fit controls, and mobile
overflow across the screens. Existing journeys continue to verify generation,
location permissions, imports, timed runs, history, and disconnection recovery.
Screenshots are written to the ignored `test-results/` directory. The production
build remains the TypeScript check followed by Vite.
