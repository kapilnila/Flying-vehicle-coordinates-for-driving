# Spatial Studio interface

The dashboard uses a futuristic studio direction: near-black panels, acid-lime
actions, sculptural display type, and violet/cyan orbital accents. Daylight mode
uses a soft lavender workspace with white panels and darker accent text. The
artwork uses entered coordinates; operational views use saved observations.
Counts, traces, and connection states come from the application.

## Structure

- `Workspace.tsx`: grouped navigation, service status, breadcrumbs, UTC clock,
  skip link, appearance control, and native-dialog tool switcher (`Ctrl/Cmd K`).
- `AppearanceSettings.tsx`: validated preferences, native settings dialog, mode
  and accent selection, storage fallback, and focus restoration.
- `Icons.tsx`: the shared SVG icon set and layered-coordinate brand mark.
- `ObservationPreview.tsx`: live unsaved input preview, projected coordinate
  marker, wireframe globe, and quantized latitude/longitude cells. The diagram
  is labeled as a schematic with no basemap.
- `Operations.tsx`: capture-time freshness and coordinate plot, with real zoom
  and fit controls. Its latitude/longitude axes are not distance-preserving.
- `style.css`: base layouts, spacing, controls, and responsive rules.
- `studio.css`: shared theme tokens, surfaces, typography, semantic states,
  artwork, settings controls, and motion. Every screen uses the same palette.

## Typography and assets

Syne provides the display headings and brand; Manrope is the interface family.
IBM Plex Mono is used for IDs and numerical metadata. Latin WOFF2 assets are
bundled through Vite, so runtime font rendering does not contact a third-party
service. Their SIL Open Font Licenses are included under `src/assets/fonts/`
and linked in the footer. The favicon and interface artwork are native SVG.

## Appearance preferences

The top-bar moon/sun control opens Appearance. Users can choose Midnight or
Daylight mode, Lime/Violet/Cyan accents, and ambient motion. Reset restores
Midnight/Lime and the system-appropriate motion default. The dialog supports
Escape, backdrop dismissal, keyboard focus containment, and trigger-focus
restoration. The tool-switcher shortcut does not open a second modal on top.

Only `{mode, accent, motion}` is saved in the `spatial-id.appearance` localStorage
entry. Credentials and observations are not appearance preferences. Stored
values are validated; invalid JSON or values fall back safely. Blocked storage
keeps controls functional for the session and shows a clear status. A small
validated bootstrap in `index.html` restores preferences before the first paint.

Theme tokens distinguish accents from text and semantic success/warning/error
colors. Light mode uses darker accent text on pale surfaces. IDs stay strings;
the theme does not alter data, timestamps, requests, or quantization.

## Coordinate artwork

The preview projects latitude/longitude onto an orthographic globe, with a fixed
12-degree visual tilt. The marker updates only when inputs change. Its opacity
and label distinguish the far hemisphere. The globe is an artistic schematic;
it is not a geographic basemap, an exact distance projection, or a movement
trace. Quantized cell numbers and entered coordinates remain visible below it.
Invalid coordinates hide the marker and show unavailable numeric values.

Decorative dashed rings and the workspace glow can animate. They do not animate
the data marker. Both the saved motion setting and the system's
`prefers-reduced-motion` preference gate those effects; the system preference
always wins. No image service or map request is needed for the artwork.

## Layout and behavior

Desktop uses a fixed-width sticky navigation rail and a fluid workspace. Short
desktop windows use compact rail spacing. Headings cap at 44 px at the default
browser font size, and the top bar is 56 px high. On screens at least 1,280 px
wide, generation uses three input columns with more width assigned to the form.
The desktop globe scales within a bounded height so data entry stays prominent.
The shorter optional capture-time label has an input tooltip explaining Unix
milliseconds and a placeholder for the server receipt-time default. Keyboard
focus on the brand uses a rounded, two-pixel violet outline.

At smaller widths, editing and preview
panels stack; mobile uses horizontally scrollable navigation and contained table
scrolling. Technical and operational explanations are available near the task or
in expandable notes. Keyboard focus is visible. The native appearance and tool
dialogs fit narrow screens and return focus when closed.

The redesign preserves API requests, persistence, idempotency, timed generation,
device permissions, import validation, and failure states. The new tool switcher
supports filtering, arrow keys, Enter, Escape, modal focus, and focus restoration.

## Verification

`tests/appearance.spec.ts` verifies mode/accent persistence, credential isolation,
invalid/blocked storage, reduced motion, the input-driven marker, local Syne
availability, dialog focus, and mobile bounds. It captures Midnight, Daylight,
and settings screenshots. `tests/workspace.spec.ts` verifies tool switching,
unsaved previews without POST requests, plot zoom/fit controls, and mobile
overflow across the screens. Existing journeys continue to verify generation,
location permissions, imports, timed runs, history, and disconnection recovery.
Screenshots are written to the ignored `test-results/` directory. The production
build remains the TypeScript check followed by Vite. Executed results and
reproduction commands are recorded in `../docs/verification.md`.
