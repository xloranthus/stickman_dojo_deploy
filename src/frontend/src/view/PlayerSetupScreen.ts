import { ApiError } from '../controller/BackendApiClient.ts';
import type { VerifiedPlayer } from '../controller/BackendApiClient.ts';

// Játékosok képernyő: név + PIN mindkét játékosnak a meccs előtt.
//
// * Ha a név még szabad, a megadott PIN-nel lefoglalja (regisztráció).
// * Ha a név foglalt, ellenőrzi a PIN-t (bejelentkezés).
// * Ha a játékos ezen a gépen már igazolta magát, a PIN üresen hagyható.
// * "Játék vendégként": P1 / P2 néven, ellenőrzés nélkül.
//
// A PIN-t az ApiClient.loginOrRegister küldi a backendnek; a kapott tokent a
// PlayerSession tárolja, és a meccs mentésekor automatikusan elküldi.

/** Az ApiClient azon része, amire ennek a képernyőnek szüksége van. */
export interface PlayerAuthApi {
  loginOrRegister(name: string, pin: string): Promise<VerifiedPlayer>;
  readonly session: { isVerified(name: string): boolean };
}

export interface PlayerNames {
  p1: string;
  p2: string;
  /** false, ha vendégként indult a játék (P1 / P2). */
  verified: boolean;
}

export interface PlayerInput {
  name: string;
  pin: string;
}

export interface PlayerErrors {
  p1?: string;
  p2?: string;
}

export const MAX_NAME_LENGTH = 20;
export const GUEST_NAMES: Readonly<PlayerNames> = Object.freeze({ p1: 'P1', p2: 'P2', verified: false });

const LAST_NAMES_KEY = 'stickman-dojo.last-names';
const PIN_PATTERN = /^\d{4}$/;

const key = (name: string): string => name.trim().toLocaleLowerCase();

/** Kliensoldali ellenőrzés a backend szabályai szerint (a backend is ellenőrzi). */
export function validatePlayers(
  p1: PlayerInput,
  p2: PlayerInput,
  isVerified: (name: string) => boolean,
): PlayerErrors {
  const errors: PlayerErrors = {};
  const check = (p: PlayerInput): string | undefined => {
    const name = p.name.trim();
    if (!name) return 'Add meg a neved.';
    if (name.length > MAX_NAME_LENGTH) return `A név legfeljebb ${MAX_NAME_LENGTH} karakter lehet.`;
    if (key(name) === 'draw') return 'Ez a név nem használható.';
    if (p.pin === '' && isVerified(name)) return undefined;
    if (!PIN_PATTERN.test(p.pin)) return 'A PIN pontosan 4 számjegy legyen.';
    return undefined;
  };
  const e1 = check(p1);
  const e2 = check(p2);
  if (e1) errors.p1 = e1;
  if (e2) errors.p2 = e2;
  if (!e1 && !e2 && key(p1.name) === key(p2.name)) errors.p2 = 'A két játékos neve nem lehet ugyanaz.';
  return errors;
}

/** Hibaüzenet egy sikertelen loginOrRegister hívásból. */
export function describeAuthError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) return 'Ez a név már foglalt, és a PIN nem egyezik.';
    return error.message;
  }
  return 'A szerver nem érhető el. Próbáld újra, vagy játssz vendégként.';
}

const STYLE_ID = 'player-setup-style';
const STYLE = `
#player-setup {
  position: fixed; inset: 0; z-index: 10;
  display: flex; align-items: center; justify-content: center;
  background: rgba(0,0,0,0.78);
}
#player-setup form {
  width: 640px; max-width: calc(100vw - 32px); padding: 24px;
  display: flex; flex-direction: column; gap: 16px;
  background: linear-gradient(145deg, #202731, #14181f);
  border: 1px solid #ffffff18; border-radius: 14px; box-shadow: 0 8px 32px #0008;
}
#player-setup h2 { font-size: 26px; font-weight: 900; letter-spacing: 3px; text-align: center; }
#player-setup .ps-help { font-size: 13px; opacity: 0.7; text-align: center; line-height: 1.4; }
#player-setup .ps-columns { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
#player-setup fieldset {
  border: 1px solid #ffffff20; border-radius: 10px; padding: 12px;
  display: flex; flex-direction: column; gap: 8px;
}
#player-setup legend { padding: 0 6px; font-weight: 800; letter-spacing: 1px; }
#player-setup fieldset.p1 legend { color: #4ade80; }
#player-setup fieldset.p2 legend { color: #fb7185; }
#player-setup label { font-size: 12px; opacity: 0.8; display: flex; flex-direction: column; gap: 4px; }
#player-setup input {
  font: inherit; font-size: 15px; color: #fff; padding: 8px 10px;
  background: #080d15; border: 1px solid #ffffff30; border-radius: 7px; user-select: text;
}
#player-setup input:focus { outline: 2px solid #38bdf8; outline-offset: 1px; }
#player-setup .ps-error { min-height: 16px; font-size: 12px; color: #fca5a5; }
#player-setup .ps-status { min-height: 18px; font-size: 13px; text-align: center; opacity: 0.8; }
#player-setup .ps-actions { display: flex; gap: 12px; justify-content: center; }
#player-setup button {
  font: inherit; font-weight: 700; padding: 10px 18px; border-radius: 8px; cursor: pointer;
  border: 1px solid #ffffff30; color: #fff; background: #1f2937;
}
#player-setup button.primary { background: #2563eb; border-color: #3b82f6; }
#player-setup button:disabled { opacity: 0.5; cursor: wait; }
`;

/** A Játékosok képernyő (View). A show() akkor teljesül, amikor indulhat a játék. */
export class PlayerSetupScreen {
  private readonly doc: Document;
  private readonly api: PlayerAuthApi;
  private readonly storage: Storage | undefined;

  constructor(doc: Document, api: PlayerAuthApi, storage: Storage | undefined = PlayerSetupScreen.defaultStorage()) {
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

  show(): Promise<PlayerNames> {
    this.injectStyle();
    const last = this.loadLastNames();
    const root = this.doc.createElement('div');
    root.id = 'player-setup';
    root.innerHTML = `
      <form novalidate>
        <h2>JÁTÉKOSOK</h2>
        <p class="ps-help">Ha a név még szabad, a megadott PIN-nel lefoglaljuk.
          Ha ezen a gépen már beléptél vele, a PIN üresen hagyható.</p>
        <div class="ps-columns">
          ${this.fieldset('p1', 'PLAYER 1')}
          ${this.fieldset('p2', 'PLAYER 2')}
        </div>
        <div class="ps-status" role="status"></div>
        <div class="ps-actions">
          <button type="button" data-action="guest">Játék vendégként</button>
          <button type="submit" class="primary">Belépés és tovább</button>
        </div>
      </form>`;

    const form = root.querySelector('form')!;
    const field = (player: 'p1' | 'p2', name: 'name' | 'pin') =>
      root.querySelector<HTMLInputElement>(`input[name="${player}-${name}"]`)!;
    const errorBox = (player: 'p1' | 'p2') => root.querySelector<HTMLElement>(`[data-error="${player}"]`)!;
    const status = root.querySelector<HTMLElement>('.ps-status')!;
    const buttons = Array.from(root.querySelectorAll('button'));

    field('p1', 'name').value = last.p1;
    field('p2', 'name').value = last.p2;

    // A játék billentyűkezelője ne kapja meg a gépelést (pl. a SPACE ne indítsa el a kört).
    root.addEventListener('keydown', event => event.stopPropagation());
    root.addEventListener('keyup', event => event.stopPropagation());

    this.doc.body.appendChild(root);
    field('p1', last.p1 ? 'pin' : 'name').focus();

    return new Promise<PlayerNames>(resolve => {
      const finish = (names: PlayerNames) => {
        root.remove();
        resolve(names);
      };
      const setBusy = (busy: boolean, message = '') => {
        buttons.forEach(b => (b.disabled = busy));
        status.textContent = message;
      };

      root.querySelector('[data-action="guest"]')!.addEventListener('click', () => finish({ ...GUEST_NAMES }));

      form.addEventListener('submit', async event => {
        event.preventDefault();
        const p1: PlayerInput = { name: field('p1', 'name').value.trim(), pin: field('p1', 'pin').value.trim() };
        const p2: PlayerInput = { name: field('p2', 'name').value.trim(), pin: field('p2', 'pin').value.trim() };
        const errors = validatePlayers(p1, p2, name => this.api.session.isVerified(name));
        errorBox('p1').textContent = errors.p1 ?? '';
        errorBox('p2').textContent = errors.p2 ?? '';
        if (errors.p1 || errors.p2) return;

        setBusy(true, 'Kapcsolódás a szerverhez… (az első indítás akár egy percig is tarthat)');
        const results = await Promise.all([this.authenticate(p1), this.authenticate(p2)]);
        errorBox('p1').textContent = results[0].error ?? '';
        errorBox('p2').textContent = results[1].error ?? '';
        if (results[0].error || results[1].error) {
          setBusy(false);
          return;
        }
        const names = { p1: results[0].name, p2: results[1].name, verified: true };
        this.saveLastNames(names);
        finish(names);
      });
    });
  }

  /** Ha már igazolt név és üres a PIN, nincs hálózati hívás. A backend a név pontos írásmódját adja vissza. */
  private async authenticate(p: PlayerInput): Promise<{ name: string; error?: string }> {
    if (p.pin === '' && this.api.session.isVerified(p.name)) return { name: p.name };
    try {
      const verified = await this.api.loginOrRegister(p.name, p.pin);
      return { name: verified.name };
    } catch (error) {
      return { name: p.name, error: describeAuthError(error) };
    }
  }

  private fieldset(player: 'p1' | 'p2', title: string): string {
    return `
      <fieldset class="${player}">
        <legend>${title}</legend>
        <label>Név
          <input name="${player}-name" type="text" maxlength="${MAX_NAME_LENGTH}" autocomplete="off" spellcheck="false" />
        </label>
        <label>PIN (4 számjegy)
          <input name="${player}-pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" />
        </label>
        <div class="ps-error" data-error="${player}" aria-live="polite"></div>
      </fieldset>`;
  }

  private injectStyle(): void {
    if (this.doc.getElementById(STYLE_ID)) return;
    const style = this.doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE;
    this.doc.head.appendChild(style);
  }

  private loadLastNames(): { p1: string; p2: string } {
    try {
      const raw = this.storage?.getItem(LAST_NAMES_KEY);
      const data = raw ? (JSON.parse(raw) as Partial<PlayerNames>) : {};
      return { p1: typeof data.p1 === 'string' ? data.p1 : '', p2: typeof data.p2 === 'string' ? data.p2 : '' };
    } catch {
      return { p1: '', p2: '' };
    }
  }

  private saveLastNames(names: PlayerNames): void {
    try {
      this.storage?.setItem(LAST_NAMES_KEY, JSON.stringify({ p1: names.p1, p2: names.p2 }));
    } catch {
      // letiltott tárhely: a következő alkalommal újra be kell írni a neveket
    }
  }
}
