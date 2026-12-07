import { mapBackground } from './mapBackground.ts';
import type { GameMapData, MapSummary } from '../controller/BackendApiClient.ts';

// Pályaválasztó képernyő: a 6 pálya a backendről (/api/v1/maps), kis előnézettel.
//
// * A pályák betöltése alatt (a Render ébredése akár egy percig is tarthat) az
//   "Alap pálya" gombbal azonnal tovább lehet lépni.
// * Ha a backend nem érhető el, a játék a beépített alap pályával indul.
// * A show() a kiválasztott pálya adatait adja vissza, vagy null-t (alap pálya).

/** Az ApiClient azon része, amire ennek a képernyőnek szüksége van. */
export interface MapApi {
  getMaps(): Promise<MapSummary[]>;
  getMap(id: string): Promise<GameMapData>;
}

const LAST_MAP_KEY = 'stickman-dojo.last-map';
const PREVIEW_WIDTH = 176;
const PREVIEW_HEIGHT = 99;

/** Betölti az összes pálya részletes adatait; a hibás pályákat kihagyja. */
export async function loadMaps(api: MapApi): Promise<GameMapData[]> {
  const list = await api.getMaps();
  const results = await Promise.allSettled(list.map(m => api.getMap(m.id)));
  return results.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []));
}

/** Melyik pálya legyen alapból kijelölve: az előző választás, ha még létezik, különben az első. */
export function pickInitialMap(maps: readonly GameMapData[], lastId: string | null): string | null {
  if (maps.length === 0) return null;
  return maps.some(m => m.id === lastId) ? lastId : maps[0].id;
}

/** A pálya kicsinyített képe: háttérszín, talaj és platformok a téma színeivel. */
export function drawMapPreview(ctx: CanvasRenderingContext2D, map: GameMapData): void {
  const sx = ctx.canvas.width / map.canvas.width;
  const sy = ctx.canvas.height / map.canvas.height;
  ctx.fillStyle = map.theme.background ?? '#17263d';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const image = mapBackground(map.id);
  if (image?.complete && image.naturalWidth) ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
  for (const p of map.platforms) {
    const isGround = p.y + p.height >= map.canvas.height;
    ctx.fillStyle = (isGround ? map.theme.ground : map.theme.platform) ?? '#8a6b45';
    ctx.fillRect(p.x * sx, p.y * sy, Math.max(1, p.width * sx), Math.max(2, p.height * sy));
  }
}

const STYLE_ID = 'map-select-style';
const STYLE = `
#map-select {
  position: fixed; inset: 0; z-index: 10;
  display: flex; align-items: center; justify-content: center;
  background: rgba(0,0,0,0.78);
}
#map-select .ms-panel {
  max-height: calc(100dvh - 16px); overflow-y: auto; box-sizing: border-box;
  width: 640px; max-width: calc(100vw - 32px); padding: 24px;
  display: flex; flex-direction: column; gap: 16px;
  background: linear-gradient(145deg, #202731, #14181f);
  border: 1px solid #ffffff18; border-radius: 14px; box-shadow: 0 8px 32px #0008;
}
#map-select h2 { font-size: 26px; font-weight: 900; letter-spacing: 3px; text-align: center; }
#map-select .ms-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; min-height: 120px; }
#map-select .ms-card {
  min-width: 0; font: inherit; color: #fff; cursor: pointer; padding: 8px;
  display: flex; flex-direction: column; align-items: center; gap: 6px;
  background: #0b1018; border: 2px solid #ffffff20; border-radius: 10px;
}
#map-select .ms-card[aria-pressed="true"] { border-color: #38bdf8; box-shadow: 0 0 0 2px #38bdf855; }
#map-select .ms-card canvas { width: 100%; border-radius: 6px; }
#map-select .ms-card span { font-weight: 700; letter-spacing: 1px; }
#map-select .ms-status { min-height: 18px; font-size: 13px; text-align: center; opacity: 0.8; }
#map-select .ms-actions { display: flex; gap: 12px; justify-content: center; }
#map-select .ms-actions button {
  font: inherit; font-weight: 700; padding: 10px 18px; border-radius: 8px; cursor: pointer;
  border: 1px solid #ffffff30; color: #fff; background: #1f2937;
}
#map-select .ms-actions button.primary { background: #2563eb; border-color: #3b82f6; }
#map-select .ms-actions button:disabled { opacity: 0.5; cursor: default; }
`;

/** A Pályaválasztó képernyő (View). */
export class MapSelectScreen {
  private readonly doc: Document;
  private readonly api: MapApi;
  private readonly storage: Storage | undefined;

  constructor(doc: Document, api: MapApi, storage: Storage | undefined = MapSelectScreen.defaultStorage()) {
    this.doc = doc;
    this.api = api;
    this.storage = storage;
  }

  private static defaultStorage(): Storage | undefined {
    try {
      return globalThis.localStorage;
    } catch {
      return undefined;
    }
  }

  show(): Promise<GameMapData | null> {
    this.injectStyle();
    const root = this.doc.createElement('div');
    root.id = 'map-select';
    root.innerHTML = `
      <div class="ms-panel" role="dialog" aria-label="Pályaválasztás">
        <h2>PÁLYAVÁLASZTÁS</h2>
        <div class="ms-grid"></div>
        <div class="ms-status" role="status">Pályák betöltése… (a szerver ébredése akár egy percig is tarthat)</div>
        <div class="ms-actions">
          <button type="button" data-action="default">Alap pálya</button>
          <button type="button" class="primary" data-action="start" disabled>Indulás</button>
        </div>
      </div>`;

    const grid = root.querySelector<HTMLElement>('.ms-grid')!;
    const status = root.querySelector<HTMLElement>('.ms-status')!;
    const startButton = root.querySelector<HTMLButtonElement>('[data-action="start"]')!;

    // A játék billentyűkezelője ne kapja meg a gombok kezelését (pl. SPACE).
    root.addEventListener('keydown', event => event.stopPropagation());
    root.addEventListener('keyup', event => event.stopPropagation());
    this.doc.body.appendChild(root);

    return new Promise<GameMapData | null>(resolve => {
      let maps: GameMapData[] = [];
      let selectedId: string | null = null;
      let done = false;

      const finish = (map: GameMapData | null) => {
        if (done) return;
        done = true;
        this.saveLastMap(map?.id ?? 'dojo');
        root.remove();
        resolve(map);
      };

      const select = (id: string) => {
        selectedId = id;
        grid.querySelectorAll<HTMLButtonElement>('.ms-card').forEach(card => {
          card.setAttribute('aria-pressed', String(card.dataset.mapId === id));
        });
        startButton.disabled = false;
      };

      root.querySelector('[data-action="default"]')!.addEventListener('click', () => finish(null));
      startButton.addEventListener('click', () => finish(maps.find(m => m.id === selectedId) ?? null));

      loadMaps(this.api)
        .then(loaded => {
          if (done) return;
          maps = loaded;
          if (maps.length === 0) {
            status.textContent = 'Nem sikerült betölteni a pályákat. Indulhatsz az alap pályával.';
            return;
          }
          status.textContent = '';
          for (const map of maps) grid.appendChild(this.card(map, () => select(map.id), () => finish(map)));
          const initial = pickInitialMap(maps, this.loadLastMap());
          if (initial) select(initial);
          startButton.focus();
        })
        .catch(() => {
          if (!done) status.textContent = 'A szerver nem érhető el. Indulhatsz az alap pályával.';
        });
    });
  }

  private card(map: GameMapData, onSelect: () => void, onConfirm: () => void): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'ms-card';
    button.dataset.mapId = map.id;
    button.setAttribute('aria-pressed', 'false');
    const canvas = this.doc.createElement('canvas');
    canvas.width = PREVIEW_WIDTH;
    canvas.height = PREVIEW_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawMapPreview(ctx, map);
      const image = mapBackground(map.id);
      if (image && !image.complete) {
        image.addEventListener('load', () => drawMapPreview(ctx, map), { once: true });
      }
    }
    const label = this.doc.createElement('span');
    label.textContent = map.name;
    button.append(canvas, label);
    button.addEventListener('click', onSelect);
    button.addEventListener('dblclick', onConfirm);
    return button;
  }

  private injectStyle(): void {
    if (this.doc.getElementById(STYLE_ID)) return;
    const style = this.doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE;
    this.doc.head.appendChild(style);
  }

  private loadLastMap(): string | null {
    try {
      return this.storage?.getItem(LAST_MAP_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private saveLastMap(id: string): void {
    try {
      this.storage?.setItem(LAST_MAP_KEY, id);
    } catch {
      // letiltott tárhely: legközelebb az első pálya lesz kijelölve
    }
  }
}
