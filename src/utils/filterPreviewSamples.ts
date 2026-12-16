/** Baked filter tile / tooltip previews (see scripts/bake-filter-previews.mjs). */

const previewModules = import.meta.glob('../assets/filter-previews/*.webp', {
  eager: true,
  import: 'default',
}) as Record<string, string>

const byId = new Map<string, string>()
for (const [path, url] of Object.entries(previewModules)) {
  const file = path.split('/').pop() || ''
  const id = file.replace(/\.webp$/i, '')
  if (id) byId.set(id, url)
}

export function previewUrlForPreset(id: string): string {
  return byId.get(id) || ''
}
