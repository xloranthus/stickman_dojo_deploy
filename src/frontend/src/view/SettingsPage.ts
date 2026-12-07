import type { PlayerController } from '../controller/PlayerController.ts';
import { DEFAULT_KEY_BINDINGS_P1, DEFAULT_KEY_BINDINGS_P2 } from '../controller/InputManager.ts';
import type { KeyBindings } from '../types.ts';

const keyLabels = new Map([
  ['ArrowLeft', '←'], ['ArrowRight', '→'], ['ArrowUp', '↑'], ['ArrowDown', '↓'],
  [' ', 'Szóköz'],
]);

function displayBinding(input: HTMLInputElement, key: string): void {
  input.dataset.key = key;
  input.value = keyLabels.get(key) ?? key;
}

/** The ordered list of KeyBindings property keys, matching the table row order. */
const BINDING_KEYS: (keyof KeyBindings)[] = [
  'left',
  'right',
  'jump',
  'block',
  'primaryAttack',
  'specialAttack',
];

/**
 * SettingsPage – manages the keybinding settings table.
 *
 * The table rows correspond to these functions in order:
 *   Balra mozgás | Jobbra mozgás | Ugrás | Védekezés | Közelharci támadás | Távharci támadás
 *
 * Call fillInputs() when navigating to the settings page so the
 * inputs always reflect the current bindings.
 * Call saveSettings() when the user confirms, after checkAllKeysUnique() passes.
 * Call restoreDefaults() to reset the inputs (but not save them yet).
 */
export class SettingsPage {
  private readonly pc1: PlayerController;
  private readonly pc2: PlayerController;
  /** p1Inputs[i] is the input for BINDING_KEYS[i] of player 1. */
  private readonly p1Inputs: HTMLInputElement[];
  /** p2Inputs[i] is the input for BINDING_KEYS[i] of player 2. */
  private readonly p2Inputs: HTMLInputElement[];

  constructor(
    pc1: PlayerController,
    pc2: PlayerController,
    p1Inputs: HTMLInputElement[],
    p2Inputs: HTMLInputElement[],
  ) {
    this.pc1 = pc1;
    this.pc2 = pc2;
    this.p1Inputs = p1Inputs;
    this.p2Inputs = p2Inputs;
    for (const input of [...p1Inputs, ...p2Inputs]) {
      input.placeholder = 'Billentyű?';
      input.addEventListener('focus', () => { input.value = ''; });
      input.addEventListener('blur', () => displayBinding(input, input.dataset.key ?? ''));
      input.addEventListener('keydown', event => {
        if (event.key === 'Tab') return;
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
            ['Dead', 'Process', 'Unidentified'].includes(event.key)) return;
        const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
        displayBinding(input, key);
        input.blur();
      });
    }
  }

  /** Reads current bindings from both PlayerControllers and fills the input boxes. */
  fillInputs(): void {
    const b1 = this.pc1.getBindings();
    const b2 = this.pc2.getBindings();
    BINDING_KEYS.forEach((key, i) => {
      displayBinding(this.p1Inputs[i], b1[key]);
      displayBinding(this.p2Inputs[i], b2[key]);
    });
  }

  /**
   * Checks that no key value appears more than once across all 12 inputs.
   * Shows a window.alert and returns false if a duplicate is found.
   * Returns true if all keys are unique.
   */
  checkAllKeysUnique(): boolean {
    const seen = new Map<string, string>();

    const functionLabels: string[] = [
      'Balra mozgás',
      'Jobbra mozgás',
      'Ugrás',
      'Védekezés',
      'Közelharci támadás',
      'Távharci támadás',
    ];

    for (let i = 0; i < BINDING_KEYS.length; i++) {
      const v1 = this.p1Inputs[i].dataset.key?.toLowerCase() ?? '';
      const v2 = this.p2Inputs[i].dataset.key?.toLowerCase() ?? '';

      for (const [playerLabel, val] of [['1. Játékos – ' + functionLabels[i], v1], ['2. Játékos – ' + functionLabels[i], v2]] as [string, string][]) {
        if (!val) continue;
        if (seen.has(val)) {
          window.alert(
            `Ugyanaz a billentyű nem rendelhető több funkcióhoz!\n` +
            `"${val}" már használatban van itt: ${seen.get(val)}\n` +
            `Ütközés: ${playerLabel}`,
          );
          return false;
        }
        seen.set(val, playerLabel);
      }
    }
    return true;
  }

  /**
   * Reads the current input values and applies them to both PlayerControllers.
   * Returns false (and shows alert) if there are duplicate keys; true on success.
   */
  saveSettings(): boolean {
    if (!this.checkAllKeysUnique()) return false;

    const b1 = { ...this.pc1.getBindings() };
    const b2 = { ...this.pc2.getBindings() };

    BINDING_KEYS.forEach((key, i) => {
      const v1 = this.p1Inputs[i].dataset.key;
      const v2 = this.p2Inputs[i].dataset.key;
      if (v1) b1[key] = v1;
      if (v2) b2[key] = v2;
    });

    this.pc1.setBindings(b1);
    this.pc2.setBindings(b2);
    return true;
  }

  /**
   * Resets the input boxes to the default key bindings.
   * Does NOT call setBindings() — the user must still press Save.
   */
  restoreDefaults(): void {
    BINDING_KEYS.forEach((key, i) => {
      displayBinding(this.p1Inputs[i], DEFAULT_KEY_BINDINGS_P1[key]);
      displayBinding(this.p2Inputs[i], DEFAULT_KEY_BINDINGS_P2[key]);
    });
  }
}
