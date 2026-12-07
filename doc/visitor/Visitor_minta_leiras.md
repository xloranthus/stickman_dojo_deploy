# Visitor tervezési minta a backendben

**Felelős:** Nagy Kristóf · **Hely a kódban:** `src/backend/app/visitors/`, `src/backend/app/domain/`

## 1. A probléma

A backend a lejátszott meccseket tárolja. Egy meccs (`Match`) egy vagy több körből (`Round`) áll.
Ugyanebből az adatszerkezetből többféle kimutatás kell:

- **ranglista:** játékosonként győzelmek, döntetlenek, vereségek, győzelmi arány;
- **összesített statisztika:** meccsek és körök száma, átlagos meccshossz, sebzés, legnépszerűbb pálya;
- később továbbiak is jöhetnek (például pályánkénti vagy játékos-páronkénti kimutatás).

Ezeknek a számításoknak be kell járniuk a meccseket és a köröket, és mindkét szinten mást kell csinálniuk.

## 2. Miért a Visitor?

Három kézenfekvő megoldás közül választottunk:

| Megoldás | Gond vele |
|---|---|
| A számításokat a `Match` és `Round` osztályba írjuk (`match.update_leaderboard(...)`, `match.add_to_statistics(...)`) | Minden új kimutatásnál módosítani kell a domain osztályokat. Egyre több, egymással nem összefüggő felelősség kerül beléjük. |
| A service-ben `isinstance` vizsgálatokkal járjuk be a szerkezetet | A bejárás logikája minden kimutatásnál megismétlődik, és könnyű elfelejteni egy elemtípust. |
| **Visitor** | Minden kimutatás egy külön osztály. A domain osztályokat nem kell módosítani, a bejárás egy helyen van. |

A Visitor akkor jó választás, ha **az elemtípusok köre stabil** (`Match`, `Round`), **a rajtuk végzett műveletek köre viszont bővül**.
Nálunk pontosan ez a helyzet: a meccs és a kör szerkezete nem fog változni, kimutatás viszont lesz még.

## 3. A szereplők

| Minta szerep (GoF) | Osztály | Fájl |
|---|---|---|
| **Visitor** (absztrakt látogató) | `MatchVisitor` | `app/visitors/base.py` |
| **ConcreteVisitor** | `LeaderboardVisitor` | `app/visitors/leaderboard.py` |
| **ConcreteVisitor** | `StatisticsVisitor` | `app/visitors/statistics.py` |
| **Element** (absztrakt elem) | `Visitable` | `app/domain/visitable.py` |
| **ConcreteElement** | `Match` | `app/domain/match.py` |
| **ConcreteElement** | `Round` | `app/domain/match.py` |
| **ObjectStructure** | `MatchHistory` | `app/visitors/history.py` |
| **Client** | `StatsService` (és az `api/stats.py` router) | `app/services/stats_service.py` |

```text
         «interface»                                «interface»
        MatchVisitor[T]                              Visitable
  + visit_match(m: Match)                     + accept(v: MatchVisitor)
  + visit_round(r: Round)                          ▲            ▲
  + result(): T                                    │            │
        ▲              ▲                         Match ◆────── Round
        │              │                     accept(v):       accept(v):
LeaderboardVisitor  StatisticsVisitor          v.visit_match    v.visit_round(self)
 → list[PlayerStat]  → MatchStatistics         minden körre:
                                                 round.accept(v)

  MatchHistory (ObjectStructure)               StatsService (Client)
  + accept(v): minden meccsre                  leaderboard():
      match.accept(v); return v.result()         MatchHistory(...).accept(LeaderboardVisitor())
```

## 4. Hogyan működik? (dupla diszpécselés)

A „dupla diszpécselés” azt jelenti, hogy a meghívott kód **két objektum típusától** függ:
az elemétől (`Match` vagy `Round`) és a visitorétól (`LeaderboardVisitor` vagy `StatisticsVisitor`).

Egy ranglista-kérés útja:

1. A `GET /api/v1/leaderboard` router meghívja a `StatsService.leaderboard()` metódust.
2. A `StatsService` betölti a meccseket (`MatchRepository.list_matches()`), és becsomagolja egy `MatchHistory`-ba.
3. A `MatchHistory.accept(LeaderboardVisitor())` minden meccsen meghívja: `match.accept(visitor)`.
4. **Első diszpécselés:** a `Match.accept` tudja, hogy ő egy meccs, ezért a `visitor.visit_match(self)` metódust hívja.
   Ezután minden körén meghívja a `round.accept(visitor)`-t, ami a `visitor.visit_round(self)`-et hívja.
5. **Második diszpécselés:** hogy a `visit_match` mit csinál, azt a visitor típusa dönti el.
   A `LeaderboardVisitor` győzelmet, döntetlent vagy vereséget könyvel, a `StatisticsVisitor` meccset és pályát számol.
6. A bejárás végén a `MatchHistory` visszaadja a `visitor.result()` eredményét, vagyis a rendezett `list[PlayerStat]`-ot.

```text
StatsService      MatchHistory        Match            Round         LeaderboardVisitor
    │ accept(v)        │                │                │                  │
    │───────────────▶  │ accept(v)      │                │                  │
    │                  │──────────────▶ │ visit_match(m) │                  │
    │                  │                │───────────────────────────────▶   │ W/D/L könyvelés
    │                  │                │ accept(v)      │                  │
    │                  │                │──────────────▶ │ visit_round(r)   │
    │                  │                │                │───────────────▶  │ sebzés, körök
    │                  │ result()       │                │                  │
    │                  │──────────────────────────────────────────────────▶ │
    │ ◀────────────── list[PlayerStat] ─────────────────────────────────────│
```

## 5. A lényeg a kódban

Az elem (`app/domain/match.py`):

```python
class Match(Visitable):
    def accept(self, visitor: MatchVisitor) -> None:
        visitor.visit_match(self)
        for round_ in self.rounds:
            round_.accept(visitor)


class Round(Visitable):
    def accept(self, visitor: MatchVisitor) -> None:
        visitor.visit_round(self)
```

Egy konkrét visitor (`app/visitors/leaderboard.py`, rövidítve):

```python
class LeaderboardVisitor(MatchVisitor[list[PlayerStat]]):
    def visit_match(self, match):    # meccs szint: győzelem / döntetlen / vereség
        ...
    def visit_round(self, round_):   # kör szint: megnyert körök, sebzés, találat, blokk
        ...
    def result(self):                # rendezés: győzelmek, arány, vereségek, név
        ...
```

A kliens (`app/services/stats_service.py`):

```python
def leaderboard(self, limit=10):
    return self._history().accept(LeaderboardVisitor())[:limit]

def statistics(self):
    return self._history().accept(StatisticsVisitor())
```

## 6. Új kimutatás hozzáadása

Példa: pályánkénti győzelmi statisztika. **Csak egy új fájl kell**, a `Match`, a `Round` és a `MatchHistory` változatlan:

```python
class MapWinsVisitor(MatchVisitor[dict[str, dict[str, int]]]):
    def __init__(self):
        self._wins = defaultdict(Counter)

    def visit_match(self, match):
        if match.winner_name:
            self._wins[match.map_id or "ismeretlen"][match.winner_name] += 1

    def visit_round(self, round_):
        pass  # erre a kimutatásra a körök nem kellenek

    def result(self):
        return {map_id: dict(c) for map_id, c in self._wins.items()}
```

Használat: `MatchHistory(meccsek).accept(MapWinsVisitor())`.

## 7. Előnyök és hátrányok

**Előnyök**
- **Nyitott/zárt elv:** új kimutatás új osztály, a meglévő kód nem változik.
- **Egy felelősség:** a `Match` és a `Round` csak adatot és alapvető szabályt hordoz (például ki nyerte a meccset), a kimutatások logikája külön osztályokban van.
- **Jól tesztelhető:** a visitorok adatbázis és FastAPI nélkül tesztelhetők (`tests/test_visitors.py`).
- **A bejárás egy helyen van:** hogy a meccs után jönnek a körei, azt csak a `Match.accept` tudja.

**Hátrányok (és miért elfogadható nálunk)**
- Új **elemtípus** (például egy `Projectile` esemény) esetén minden visitorba új `visit_*` metódus kell. Nálunk az elemek köre stabil, ezért ez ritkán fordul elő.
- Ha egy visitornak az elem belső adatai kellenek, az elemnek publikus adattagokat kell adnia. A `Match` és a `Round` adatosztályok (`dataclass`), ez itt természetes.

## 8. Eltérés a korábbi tervtől

A `doc/visitor/Visitor_Class_Diagram` első változatában a `Visitor` egy konkrét osztály volt, egyetlen `VisitMatch` metódussal.
A megvalósításban:

- a `MatchVisitor` **absztrakt** (interfész), és **két** konkrét visitora van;
- **két elemtípus** van (`Match` és `Round`), mindkettőnek saját `accept` metódusa: ettől valódi a dupla diszpécselés;
- a „Client” és az „Object structure” konkrét osztály lett: `StatsService` és `MatchHistory`.

Javaslat: a P2-tervekben az osztálydiagramot ehhez igazítani (a 3. pont ábrája alapján).

## 9. Bemutatóra röviden

> „A meccsekből többféle kimutatás kell (ranglista, statisztika), és még jöhet több is. Ezért Visitor mintát használtunk:
> a `Match` és a `Round` az elemek, mindkettőnek van `accept` metódusa. A `LeaderboardVisitor` és a `StatisticsVisitor`
> ugyanazt a szerkezetet járja be, de más eredményt számol. Új kimutatáshoz csak egy új visitor osztályt kell írni,
> a domain osztályokhoz nem kell nyúlni. A `MatchHistory` az object structure, a `StatsService` a kliens.”
