/**
 * Router – manages which section of the page is currently visible.
 * Routing is done by toggling class="hidden" on the four section divs.
 */
export class Router {
  private readonly sectionIds: readonly string[] = [
    'section-main-menu',
    'section-settings',
    'section-leaderboard',
    'section-game',
  ];

  private showOnly(targetId: string): void {
    for (const id of this.sectionIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (id === targetId) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    }
  }

  navigateToMainMenu(): void    { this.showOnly('section-main-menu'); }
  navigateToSettings(): void    { this.showOnly('section-settings'); }
  navigateToLeaderboard(): void { this.showOnly('section-leaderboard'); }
  navigateToGame(): void        { this.showOnly('section-game'); }
}
