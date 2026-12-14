import type { ApiClient } from '../controller/BackendApiClient.ts';

const winRateFormat = new Intl.NumberFormat('hu-HU', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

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
      let rows = await this.api.getLeaderboard(50);
      rows = rows.filter(row => row.name != "P1" && row.name != "P2");
      this.tbody.replaceChildren();
      for (let i=0; i <rows.length; ++i) {
        let row = rows[i];
        const tr = this.tbody.insertRow();
        if (i >= 0 && i <= 2) tr.dataset.podium = String(i+1);
        for (const value of [row.name, row.wins, row.losses, winRateFormat.format(row.winRate)]) {
          tr.insertCell().textContent = String(value);
        }
      }
    } catch {
      this.tbody.innerHTML = '<tr><td colspan="4">Nem sikerült betölteni a rangsort.</td></tr>';
    }
  }
}
