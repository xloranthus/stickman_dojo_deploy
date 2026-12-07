import type { ApiClient } from '../controller/BackendApiClient.ts';

/**
 * LeaderboardPage – fetches player statistics from the backend and
 * populates the leaderboard table.
 *
 * Call load() when navigating to the leaderboard page.
 */
export class LeaderboardPage {
  private readonly tbody: HTMLTableSectionElement;
  private readonly api: ApiClient;

  constructor(tbody: HTMLTableSectionElement, api: ApiClient) {
    this.tbody = tbody;
    this.api = api;
  }

  async load(): Promise<void> {
    try {
      const rows = await this.api.getLeaderboard(50);
      this.tbody.replaceChildren();
      for (const row of rows) {
        const tr = this.tbody.insertRow();
        for (const value of [row.name, row.wins, row.draws, row.losses]) {
          tr.insertCell().textContent = String(value);
        }
      }
    } catch {
      this.tbody.innerHTML = '<tr><td colspan="4">Nem sikerült betölteni a rangsort.</td></tr>';
    }
  }
}
