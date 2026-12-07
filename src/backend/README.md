# Stickman Dojo – Backend (FastAPI)

A backend tárolja a lejátszott köröket és meccseket, ebből számolja a ranglistát
és a statisztikát (Visitor tervezési mintával), kezeli a név + PIN alapú
játékosazonosítást, és kiszolgálja a pályák adatait.

- **Lokálisan:** Docker Compose (FastAPI + Postgres konténer)
- **Élesben:** Render (FastAPI, Docker) + Neon (Postgres), mindkettő ingyenes csomagban

A Visitor minta részletes leírása: [`doc/class_diagram/P2_Visitor_minta_leiras.md`](../../doc/class_diagram/P2_Visitor_minta_leiras.md)

---

## 1. Felépítés

```text
src/backend/
├── app/
│   ├── main.py            # FastAPI app, CORS, routerek, hibakezelés
│   ├── config.py          # beállítások környezeti változókból
│   ├── dependencies.py    # dependency injection (session → repository → service)
│   ├── security.py        # PIN hash (scrypt), játékos-token, próbálkozás-korlát
│   ├── api/               # végpontok (routerek)
│   ├── schemas/           # Pydantic kérés/válasz sémák (JSON-ban camelCase)
│   ├── domain/            # Match, Round, Player, PlayerStat, GameMap (sima Python osztályok)
│   ├── visitors/          # Visitor minta: MatchVisitor, LeaderboardVisitor, StatisticsVisitor, MatchHistory
│   ├── services/          # üzleti logika (MatchService, StatsService, PlayerService, MapService)
│   ├── persistence/       # adatbázis (SQLModel) és repositoryk
│   └── data/maps.json     # a 6 pálya elrendezése
├── tests/                 # pytest tesztek
├── main.py                # régi belépési pont, csak átirányít az app.main-re
├── Dockerfile
├── requirements.txt / requirements-dev.txt
└── .env.example
```

A rétegek csak „lefelé” hívnak: `api → services → visitors / persistence → domain`.

## 2. Végpontok

A teljes, kipróbálható lista a Swagger UI-ban: `http://localhost:8000/docs`

| Metódus | Útvonal | Mire jó |
|---|---|---|
| GET | `/health` | Ébresztés és állapot (az adatbázist is ellenőrzi) |
| POST | `/api/v1/matches` | Egy teljes meccs mentése a meccs végén (a megállapodott forma, lásd lent) |
| POST | `/api/v1/rounds` | **Átmeneti:** egy kör mentése, amíg a `MatchController` körönként küld |
| GET | `/api/v1/matches?player=Név` | Meccselőzmények, opcionálisan egy játékosra szűrve |
| GET | `/api/v1/leaderboard?limit=10` | Ranglista (`LeaderboardVisitor`) |
| GET | `/api/v1/statistics` | Összesített statisztika (`StatisticsVisitor`) |
| POST | `/api/v1/players` | Név lefoglalása 4 jegyű PIN-nel |
| POST | `/api/v1/players/verify` | Név + PIN ellenőrzése, tokent ad |
| GET | `/api/v1/maps` | Pályák listája a pályaválasztóhoz |
| GET | `/api/v1/maps/{id}` | Egy pálya platformjai és kezdőpozíciói |

### A meccs beküldése (`POST /api/v1/matches`)

A csapat megállapodása szerint a frontend **a meccs végén egyszer** küldi el a teljes meccset:
a két nevet és a körök listáját. Körönként P1-re és P2-re a sebzés, a találatok és a blokkok száma,
valamint a kör eredménye megy át: `P1_WON`, `P2_WON` vagy `DRAW`.

```json
{
  "p1Name": "Kristóf",
  "p2Name": "Bence",
  "rounds": [
    { "p1": { "damage": 100, "hits": 10, "blocks": 2 },
      "p2": { "damage": 40,  "hits": 4,  "blocks": 6 },
      "result": "P1_WON" },
    { "p1": { "damage": 70,  "hits": 7,  "blocks": 1 },
      "p2": { "damage": 55,  "hits": 6,  "blocks": 3 },
      "result": "DRAW" }
  ],
  "matchId": "a3f1c2e0-…",
  "mapId": "erdo"
}
```

- **Kötelező:** `p1Name`, `p2Name` (különbözőek), `rounds` (1–50 kör, lejátszási sorrendben).
- **Opcionális:**
  - `matchId`: ha megadod, ugyanaz a meccs kétszer elküldve sem duplikálódik;
  - `mapId`: `dojo`, `erdo`, `hegy`, `varos`, `lava`, `sivatag`;
  - `playedAt`: a meccs kezdete ISO formában;
  - `rounds[].durationSeconds`: a kör hossza;
  - `p1Token` / `p2Token`: PIN-token, az `ApiClient.submitMatch` automatikusan beteszi.
- **A meccs győztese** az, aki több kört nyert. Egyenlőségnél a meccs döntetlen. A ranglista győzelmei, vereségei és döntetlenjei meccsenként számolódnak, a sebzés, találat és blokk pedig a körökből összegződik.

Válasz (201): `matchId`, `p1Name`, `p2Name`, `winner` (név vagy `draw`), `roundWins`, `roundsPlayed`, `created`.

A pontos séma a Swagger UI-ban is látszik (`/docs`), a frontendben pedig a `BackendApiClient.ts` `MatchSubmission` típusa írja le.

### Átmeneti: körönkénti mentés (`POST /api/v1/rounds`)

A mostani `MatchController` még minden kör végén küld egy `MatchPayload`-ot. Ezt a `/api/v1/rounds`
fogadja, így amíg a frontend át nem áll, addig sem vész el adat. Ha a frontend küld közös `seriesId`-t,
az azonos `seriesId`-jú körök egy meccsbe kerülnek, egyébként minden kör külön meccs.
Ha a `MatchController` átállt a `submitMatch`-re, a `app/api/rounds.py` és a `MatchService.record_round` törölhető.

## 3. Futtatás lokálisan

### Docker Compose-zal (ajánlott)

Az `src/` mappában:

```bash
docker compose up -d --build
```

- API: http://localhost:8000
- Swagger UI: http://localhost:8000/docs
- A Postgres a `pgdata` volume-ban tárol, újraindítás után is megmaradnak az adatok.
  Teljes törlés: `docker compose down -v`

### Docker nélkül

Ehhez nem kell Postgres, alapból egy helyi SQLite fájlt használ (`stickman_dojo.db`):

```bash
cd src/backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

### Tesztek

```bash
cd src/backend
pip install -r requirements-dev.txt
pytest
```

A tesztek memóriában lévő SQLite-ot használnak, nem kell hozzájuk se Docker, se Neon.

## 4. Környezeti változók

| Változó | Alapérték | Leírás |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./stickman_dojo.db` | Adatbázis címe. A Neon `postgresql://…` címe módosítás nélkül beilleszthető. |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | A frontend címei vesszővel elválasztva, perjel nélkül a végén |
| `SECRET_KEY` | `dev-secret-change-me` | A játékos-tokenek aláírókulcsa. Élesben kötelező megadni! |
| `REQUIRE_PLAYER_TOKENS` | `false` | `true` esetén csak PIN-nel igazolt nevekkel lehet meccset menteni |

> A `REQUIRE_PLAYER_TOKENS`-t addig hagyd `false`-on, amíg a frontenden nincs kész a PIN mező.
> Különben a játék nem tud menteni, mert a mostani kliens még nem igazolja a neveket.

---

## 5. Neon beállítása (adatbázis)

1. Regisztrálj a https://neon.tech oldalon (GitHub fiókkal a leggyorsabb).
2. **New Project:**
   - Name: `stickman-dojo`
   - Region: egy európai régió, például *AWS Europe Central (Frankfurt)*, hogy közel legyen a Render szerverhez
   - Postgres verzió: maradhat az alapértelmezett
3. A projekt létrejötte után a Dashboardon kattints a **Connect** gombra.
   - Database: maradhat a `neondb`, vagy hozz létre egy `stickman_dojo` nevűt.
   - **Kapcsold ki a „Connection pooling” opciót**, és a közvetlen (direct) címet másold ki. A backend saját connection poolt használ, így nincs szükség a Neon poolerére.
   - A cím így néz ki:
     `postgresql://felhasznalo:jelszo@ep-valami-123456.eu-central-1.aws.neon.tech/neondb?sslmode=require`
4. Ezt a címet kell majd a Renderen a `DATABASE_URL` értékének megadni. **Ne tedd be gitbe.**

A táblákat (`players`, `matches`, `rounds`) a backend az első induláskor magától létrehozza.

> Kipróbálhatod lokálisan is a Neonnal: Docker nélküli futtatásnál állítsd be a
> `DATABASE_URL` környezeti változót a fenti címre, mielőtt elindítod a `uvicorn`-t.

## 6. Render beállítása (backend)

A repó gyökerében lévő `render.yaml` (Blueprint) mindent leír, így elég pár kattintás.

1. Regisztrálj a https://render.com oldalon a GitHub fiókoddal.
2. **New → Blueprint**, és válaszd ki a projekt repóját.
   - Ha a repó a `szte-ovrt-2026` szervezetben van, a Render GitHub appnak hozzáférést kell kapnia a szervezethez.
     Ha ezt nem engedélyezi a szervezet, forkold a repót a saját fiókodba, és azt kösd be.
3. A Render beolvassa a `render.yaml`-t, és bekéri a két titkos értéket:
   - `DATABASE_URL`: a Neonból kimásolt cím (5. pont)
   - `CORS_ORIGINS`: a frontend címe, például `https://felhasznalo.github.io`
     - Csak a domain kell, útvonal (`/repo-nev`) és záró `/` nélkül, mert a böngésző így küldi az `Origin` fejlécet.
     - Ha lokálisan is az éles backendet akarod hívni, vesszővel tedd mellé: `https://felhasznalo.github.io,http://localhost:5173`
   - A `SECRET_KEY`-t a Render magától generálja.
4. **Apply.** Az első build pár percig tart. A végén kapsz egy címet, például
   `https://stickman-dojo-api.onrender.com`.
5. Ellenőrzés a böngészőben:
   - `https://stickman-dojo-api.onrender.com/health` → `{"status":"ok","database":"ok"}`
   - `https://stickman-dojo-api.onrender.com/docs` → Swagger UI

Utána minden `git push`, ami az `src/backend/` mappát érinti, automatikusan újratelepíti a backendet.

**Kézi beállítás Blueprint nélkül:** New → Web Service → repó kiválasztása, majd:
Language: *Docker*, Root Directory: `src/backend`, Instance Type: *Free*,
Health Check Path: `/health`, a környezeti változókat pedig az *Environment* fülön add meg.

### Az ingyenes csomag korlátai

- 15 perc tétlenség után a Render leállítja a szolgáltatást, az első kérés kb. 1 percig tart.
  Ezért a frontend a főmenü betöltésekor hívja meg az `api.health()`-et (lásd 7. pont).
- A Neon 5 perc után alszik, de pár száz ezredmásodperc alatt felébred, ez nem érezhető.
- A PIN-próbálkozás-korlát memóriában van, újraindításkor nullázódik. Egy egyetemi projekthez ez elég.

---

## 7. A frontend bekötése

Ezek a lépések **más csapattagok fájljait** érintik, ezért nem módosítottam őket.
Egyeztesd velük, vagy kérj engedélyt, hogy megcsináld.

### a) `src/frontend/src/main.ts` – az API címe ne legyen beégetve

```ts
// régi:
const backendApiClient = new ApiClient('http://localhost:8000');
// új (a címet a VITE_API_URL-ből veszi, alapból localhost:8000):
const backendApiClient = new ApiClient();
void backendApiClient.health(); // felébreszti a Rendert, nem kell megvárni
```

### b) `.github/workflows/deploy.yaml` – a build kapja meg a Render címét

```yaml
      - name: Build project
        working-directory: src/frontend
        run: npm run build
        env:
          VITE_API_URL: ${{ vars.VITE_API_URL }}
```

A GitHub repóban: **Settings → Secrets and variables → Actions → Variables → New repository variable**:
`VITE_API_URL` = `https://stickman-dojo-api.onrender.com`

> A státuszriport szerint a frontend élesben a `xloranthus/stickman_dojo_deploy` repóból
> települ. Ha az marad, ott is ugyanezt kell beállítani.

Lokális fejlesztéshez nem kell semmi: `VITE_API_URL` nélkül a kliens a `http://localhost:8000`-et hívja.

### c) PIN képernyő (View / menü)

Az `ApiClient`-ben minden megvan hozzá:

```ts
try {
  await backendApiClient.loginOrRegister(nev, pin); // szabad névnél lefoglalja, foglaltnál ellenőrzi
} catch (e) {
  if (e instanceof ApiError) uzenet(e.message);       // pl. „Hibás PIN.”, „Túl sok hibás PIN…”
}
backendApiClient.session.isVerified(nev);            // igazolta-e már magát ezen a gépen
```

A token a böngésző `localStorage`-ában marad, a `submitMatch` (és az átmeneti `postMatch`) automatikusan elküldi.
Ha a PIN képernyő kész, a Renderen állítsd a `REQUIRE_PLAYER_TOKENS` értékét `true`-ra.

### d) Meccs beküldése a meccs végén (`MatchController`)

A `MatchController` a köröket egy listában gyűjti, és a meccs végén (ha valakinek elfogytak az életei, vagy lejárt az idő) egyszer küldi el:

```ts
await backendApiClient.submitMatch({
  p1Name: p1.name,
  p2Name: p2.name,
  matchId: crypto.randomUUID(),
  rounds: osszegyujtottKorok, // { p1: {damage, hits, blocks}, p2: {...}, result: 'P1_WON' | 'P2_WON' | 'DRAW' }[]
});
```

A `contracts.ts` `BackendApiClient` interfészébe ehhez fel kell venni a `submitMatch` metódust. Ha ez kész, a körönkénti `postMatch` hívás törölhető.

### e) További lekérdezések a képernyőkhöz

| Képernyő | Hívás |
|---|---|
| Ranglista | `api.getLeaderboard(10)` → `PlayerStat[]` (név, győzelem, döntetlen, vereség, `winRate`) |
| Pályaválasztó | `api.getMaps()`, majd `api.getMap('erdo')` → platformok, kezdőpozíciók |
| Meccselőzmény | `api.getMatches('Kristóf')` |

---

## 8. Hibaelhárítás

| Tünet | Ok és megoldás |
|---|---|
| A böngésző konzolján *CORS* hiba | A `CORS_ORIGINS` nem pontosan a frontend domainje (nincs benne, vagy van rajta útvonal / záró `/`) |
| Az első kérés nagyon lassú | A Render alszik, ez normális. A `health()` hívás a főmenüben segít. |
| `/health` → `"database": "unreachable"` | Rossz a `DATABASE_URL`, vagy hiányzik belőle a `?sslmode=require` |
| A Render build „port” miatt bukik | A Dockerfile a `PORT` változót használja, ne írd át fixre |
| `403 … nincs PIN-nel igazolva` | `REQUIRE_PLAYER_TOKENS=true`, de a kliens nem igazolta a neveket |
| `409 Ez a név már foglalt` | Valaki már lefoglalta a nevet, más nevet kell választani, vagy a helyes PIN-t megadni |

## 9. Ismert korlátok

- Adatbázis-migráció (Alembic) nincs: a táblákat a `create_all` hozza létre. Ha egy tábla szerkezete változik, a legegyszerűbb a Neonban egy új adatbázis vagy branch.
- A ranglista és a statisztika minden kérésnél az összes meccsből számol. Pár ezer meccsig ez bőven gyors.
