// Explicit local renderer resources. Never expose desktop code or user data.
const bundled = new Set(['index.html', 'route-state.js', 'resistors.js', 'resistor-ui.js', 'app.js', 'pad-measurements.js', 'studio-toolbar.js', 'navigation.js', 'visualization.js', 'footprints.js', 'formats.js', 'parser.js', 'des.js', 'worker.js', 'ui-dialog.js',
  'pdf-reader.js', 'workspace-preferences.js', 'plate-identity.js', 'archive-utils.js', 'archive-zip.js', 'archive-zip-worker.js', 'pdf-window.html', 'library-ui.js', 'library-graphics.js', 'library-navigation.js', 'comparison.js', 'board-surface.js', 'technical-store.js', 'technical-knowledge.js', 'repair-journal.js', 'technical-ui.js', 'technical-search.js', 'schematic-evidence.js', 'assets/icon.png', 'style.css', 'pdf-reader.css', 'library-ui.css']);
export function isRendererAsset(asset){
 return typeof asset==='string'&&/^[a-zA-Z0-9_./-]+$/.test(asset)&&
  !asset.split('/').some(part=>!part||part==='..'||part==='.')&&
  (bundled.has(asset)||/^assets\/library\/[a-z0-9-]+\.(?:svg|webp)$/.test(asset)||/^vendor\/(?:pdfjs|boardloupe)\//.test(asset));
}
