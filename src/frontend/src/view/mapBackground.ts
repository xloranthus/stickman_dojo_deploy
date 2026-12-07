const knownMaps = new Set(['dojo', 'erdo', 'hegy', 'varos', 'lava', 'sivatag']);
const images = new Map<string, HTMLImageElement>();

export function mapBackground(id: string): HTMLImageElement | undefined {
  if (!knownMaps.has(id)) return undefined;
  let image = images.get(id);
  if (!image) {
    image = new Image();
    image.src = new URL(`./assets/arena/${id}.jpg`, import.meta.url).href;
    images.set(id, image);
  }
  return image;
}
