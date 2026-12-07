import type { MatchPayload, PlayerMatchData } from '../types.ts';
import type { BackendApiClient } from './contracts.ts';

// Frontend ↔ backend híd (Kristóf). A többi réteg csak ezen az osztályon keresztül
// beszél a FastAPI backenddel.
//
// A backend címe a build idején a VITE_API_URL környezeti változóból jön
// (GitHub Actions / .env.local); ha nincs megadva, http://localhost:8000.
// Használat a main.ts-ben:  const backendApiClient = new ApiClient();

declare global {
  interface ImportMetaEnv {
    readonly VITE_API_URL?: string;
  }
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

const DEFAULT_BASE_URL = 'https://stickman-dojo-api.onrender.com';
const STORAGE_KEY = 'stickman-dojo.verified-players';

export function resolveApiBaseUrl(): string {
  // import.meta.env Node-os tesztekben nem létezik, ezért az opcionális láncolás.
  const fromEnv = import.meta.env?.VITE_API_URL?.trim();
  return (fromEnv ? fromEnv : DEFAULT_BASE_URL).replace(/\/+$/, '');
}

// ── Válasz típusok (a backend app/schemas csomagjával egyeznek) ────────────────

export interface PlayerStat {
  rank: number;
  name: string;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  /** 0 és 1 közötti szám, pl. 0.75 = 75% */
  winRate: number;
  roundsPlayed: number;
  roundsWon: number;
  damageDealt: number;
  hitsLanded: number;
  blocksExecuted: number;
}

export interface MatchStatistics {
  totalMatches: number;
  totalRounds: number;
  drawnMatches: number;
  uniquePlayers: number;
  totalDurationSeconds: number;
  averageMatchDurationSeconds: number;
  averageRoundsPerMatch: number;
  totalDamage: number;
  totalHits: number;
  totalBlocks: number;
  matchesPerMap: Record<string, number>;
  mostPlayedMap: string | null;
}

export interface MatchSummary {
  seriesId: string;
  mapId: string | null;
  p1Name: string;
  p2Name: string;
  /** A győztes neve vagy 'draw' */
  winner: string;
  roundWins: { p1: number; p2: number };
  rounds: { roundId: string; playedAt: string; durationSeconds: number; winner: string }[];
  startedAt: string | null;
  durationSeconds: number;
}

export interface MapSummary {
  id: string;
  name: string;
  theme: Record<string, string>;
}

export interface GameMapData extends MapSummary {
  canvas: { width: number; height: number };
  platforms: { x: number; y: number; width: number; height: number }[];
  spawn: { p1: { x: number; y: number }; p2: { x: number; y: number } };
}

export interface VerifiedPlayer {
  name: string;
  token: string;
}

// ── Meccs beküldése a meccs végén (a csapat által megállapodott forma) ─────────

export type RoundResult = 'P1_WON' | 'P2_WON' | 'DRAW';

export interface RoundPlayerStats {
  damage: number;
  hits: number;
  blocks: number;
}

export interface RoundSubmission {
  p1: RoundPlayerStats;
  p2: RoundPlayerStats;
  result: RoundResult;
  /** Opcionális: a kör hossza másodpercben. */
  durationSeconds?: number;
}

/** Egy teljes meccs: a frontend a meccs végén egyszer küldi el. */
export interface MatchSubmission {
  p1Name: string;
  p2Name: string;
  /** Legalább egy kör, lejátszási sorrendben. */
  rounds: RoundSubmission[];
  /** Opcionális azonosító (pl. crypto.randomUUID()); ugyanaz a meccs így nem mentődik kétszer. */
  matchId?: string;
  /** Opcionális pálya-azonosító: dojo, erdo, hegy, varos, lava, sivatag. */
  mapId?: string;
  /** Opcionális: a meccs kezdete ISO formában; alapból a mentés ideje. */
  playedAt?: string;
}

export interface MatchCreated {
  matchId: string;
  p1Name: string;
  p2Name: string;
  /** A győztes neve vagy 'draw' (több megnyert kör alapján). */
  winner: string;
  roundWins: { p1: number; p2: number };
  roundsPlayed: number;
  /** false, ha ugyanez a matchId már korábban el lett mentve. */
  created: boolean;
}

/** Az átmeneti, körönkénti MatchPayload opcionális mezői. */
export interface MatchPayloadExtras {
  seriesId?: string;
  mapId?: string;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// ── PlayerSession: a PIN-nel igazolt nevek tokenjei ────────────────────────────

/**
 * Megjegyzi, mely nevek lettek ezen a gépen PIN-nel igazolva, hogy ne kelljen
 * minden meccs előtt újra beírni a PIN-t. A PIN-t magát soha nem tárolja,
 * csak a backendtől kapott tokent.
 */
export class PlayerSession {
  private readonly memory = new Map<string, VerifiedPlayer>();

  private static key(name: string): string {
    return name.trim().toLocaleLowerCase();
  }

  private load(): Record<string, VerifiedPlayer> {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, VerifiedPlayer>) : {};
    } catch {
      return {};
    }
  }

  private save(data: Record<string, VerifiedPlayer>): void {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // privát mód / letiltott tárhely: marad a memóriában tárolt példány
    }
  }

  remember(player: VerifiedPlayer): void {
    const key = PlayerSession.key(player.name);
    this.memory.set(key, player);
    const data = this.load();
    data[key] = player;
    this.save(data);
  }

  forget(name: string): void {
    const key = PlayerSession.key(name);
    this.memory.delete(key);
    const data = this.load();
    delete data[key];
    this.save(data);
  }

  tokenFor(name: string): string | undefined {
    const key = PlayerSession.key(name);
    return this.memory.get(key)?.token ?? this.load()[key]?.token;
  }

  isVerified(name: string): boolean {
    return this.tokenFor(name) !== undefined;
  }
}

// ── ApiClient ──────────────────────────────────────────────────────────────────

export class ApiClient implements BackendApiClient {
  private readonly baseUrl: string;
  readonly session: PlayerSession;
  /** A kiválasztott pálya azonosítója; a meccsmentés automatikusan elküldi. */
  mapId: string | undefined;

  constructor(baseUrl: string = resolveApiBaseUrl(), session: PlayerSession = new PlayerSession()) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.session = session;
  }

  /**
   * Felébreszti a backendet (a Render ingyenes csomagja 15 perc után elalszik,
   * az indulás ~1 perc). A főmenü betöltésekor érdemes meghívni, nem kell megvárni.
   */
  async health(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/health`);
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * Egy teljes meccs mentése a meccs végén. A PIN-nel igazolt nevek tokenjét
   * automatikusan hozzáteszi.
   */
  submitMatch(match: MatchSubmission): Promise<MatchCreated> {
    const body = {
      ...match,
      mapId: match.mapId ?? this.mapId,
      p1Token: this.session.tokenFor(match.p1Name),
      p2Token: this.session.tokenFor(match.p2Name),
    };
    return this.request<MatchCreated>('/api/v1/matches', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /**
   * ÁTMENETI: egy kör mentése. A mostani MatchController hívja minden kör végén.
   * Ha a MatchController átállt a submitMatch-re, ez törölhető.
   */
  async postMatch(payload: MatchPayload & MatchPayloadExtras): Promise<unknown> {
    const withToken = (player: PlayerMatchData): PlayerMatchData & { token?: string } => {
      const token = this.session.tokenFor(player.name);
      return token ? { ...player, token } : player;
    };
    const body = {
      ...payload,
      mapId: payload.mapId ?? this.mapId,
      players: { p1: withToken(payload.players.p1), p2: withToken(payload.players.p2) },
    };
    try {
      return await this.request<unknown>('/api/v1/rounds', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    } catch (error) {
      console.error('API hiba (postMatch):', error);
      throw error;
    }
  }

  getLeaderboard(limit = 10): Promise<PlayerStat[]> {
    return this.request<PlayerStat[]>(`/api/v1/leaderboard?limit=${encodeURIComponent(limit)}`);
  }

  getStatistics(): Promise<MatchStatistics> {
    return this.request<MatchStatistics>('/api/v1/statistics');
  }

  /** Meccselőzmények, opcionálisan egy játékosra szűrve. */
  getMatches(player?: string, limit = 50): Promise<MatchSummary[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (player) params.set('player', player);
    return this.request<MatchSummary[]>(`/api/v1/matches?${params.toString()}`);
  }

  getMaps(): Promise<MapSummary[]> {
    return this.request<MapSummary[]>('/api/v1/maps');
  }

  getMap(id: string): Promise<GameMapData> {
    return this.request<GameMapData>(`/api/v1/maps/${encodeURIComponent(id)}`);
  }

  /**
   * Név + PIN ellenőrzése. Ha a név még szabad, lefoglalja ezzel a PIN-nel.
   * Siker esetén a tokent megjegyzi, a postMatch automatikusan küldi.
   *
   * Hibák (ApiError.status): 401 hibás PIN, 409 foglalt név, 422 rossz formátum,
   * 429 túl sok próbálkozás.
   */
  async loginOrRegister(name: string, pin: string): Promise<VerifiedPlayer> {
    try {
      return await this.verifyPlayer(name, pin);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        await this.registerPlayer(name, pin);
        return this.verifyPlayer(name, pin);
      }
      throw error;
    }
  }

  async registerPlayer(name: string, pin: string): Promise<void> {
    await this.request<unknown>('/api/v1/players', {
      method: 'POST',
      body: JSON.stringify({ name, pin }),
    });
  }

  async verifyPlayer(name: string, pin: string): Promise<VerifiedPlayer> {
    const player = await this.request<VerifiedPlayer>('/api/v1/players/verify', {
      method: 'POST',
      body: JSON.stringify({ name, pin }),
    });
    this.session.remember(player);
    return player;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = init.body ? { 'Content-Type': 'application/json' } : undefined;
    const response = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    if (!response.ok) {
      throw new ApiError(response.status, await ApiClient.errorMessage(response));
    }
    return (await response.json()) as T;
  }

  private static async errorMessage(response: Response): Promise<string> {
    try {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data.detail === 'string') return data.detail;
    } catch {
      // nem JSON válasz
    }
    return `Hiba történt a kérés során: ${response.status} ${response.statusText}`;
  }
}
