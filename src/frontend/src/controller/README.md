# Controller réteg

## Távolsági támadás és mana

A `PlayerController` a meglévő G (P1) / K (P2) kiosztással hívja a
`shootSpecial(enemy)` metódust, lenyomásonként egyszer. Blokk közben a lövés
nem hajtható végre és nem kerül várólistára. A régi controllerekhez/helyettesítő
harcosokhoz a `ControlledFighter.shootSpecial` opcionális marad.

- 100 kezdő és maximális mana (`energy`, `maxEnergy` a meglévő HUD-hoz).
- Lövésenként 25 mana, 45 lépés (0,75 s) cooldown.
  A mana pickup aktív hatása alatt 18 lépés (0,3 s); a már futó cooldownra is
  érvényes, lejáratkor újra az alap cooldown számít az utolsó lövéstől.
- 30 lépésenként 1 mana regeneráció: 2 mana/s, 12,5 s egy lövés visszatöltése.
- 10 alapsebzés; blokkolva 3. Piros poweruppal 20, blokkolva 6.
- A sebzésbónusz lövéskor rögzül; a blokk és sebezhetetlenség találatkor számít.
- A 6 px sugarú energiagolyó vízszintesen halad 8 px/lépés sebességgel.
  Az első platform vagy ellenfél elnyeli, a pályáról kilépve törlődik.
- Új menetben teljes mana, törölt cooldown és lövedékek.

A `ProjectileManager` tisztán Model-logika, a `ProjectileRenderer` csak rajzol.
A `main.ts` a meglévő GameLoop lövedék-callbackjeit köti be, a HUD minden
képkockában olvassa a manát. A `PROJECTILE_SPAWNED` a meglévő lövéshangot
aktiválja. A közelharc és a lövedék ugyanazt a `Fighter.receiveHit` feloldást
használja, így az EventBus-statisztikák, blokkok és körvége sorrendje egységes.
Az időzítés a többi mechanikához hasonlóan a fix 60 Hz-es szimulációt követi.

Ellenőrzés: `tests/projectiles.test.mjs` (`npm test`).

## Powerupok

Az alsó `PICKUPS` statisztika játékosonként összesíti az összes felvett típust.
A `Fighter` `PICKUP_COLLECTED` eseményét a statisztikafigyelő számlálja;
új körben a többi számlálóval együtt nullázódik. Teljes HP/mana mellett felvett
tárgy is számít. A backend payload változatlan.

A `main.ts` a `PowerUpManager` modellt és a `PowerUpRenderer` nézetet a
`GameLoop` opcionális `updatePowerUps` / `drawPowerUps` callbackjeivel köti be.
A korábbi hívók továbbra is használhatók ezek nélkül. A frissítés aktív menetben,
a harcosok és lövedékek után történik; a rajzolás a pálya és a harcosok között.
A Model nem használ DOM/Canvas API-t; a View csak olvassa az állapotát.

- Lila (`S`): 5 másodperc sebezhetetlenség, sebzés- és blokkstatisztika nélkül.
- Piros (`2×`): 5 másodperc dupla sebzés (10 helyett 20; blokkolva 3 helyett 6).
- Zöld pluszjel (`+`): azonnal 20 HP gyógyítás, legfeljebb a maximális HP-ig.
  Nem éleszt újra, és nem módosítja az aktív időzített hatásokat.
- Nagy zöld pluszjel: 40 HP gyógyítás, szintén legfeljebb a maximális HP-ig.
  20 px-es felvételi sugár és nagyobb rajz különbözteti meg a kis heal 12 px-étől.
- Kék csepp: 5 másodpercig ötszörös manaregeneráció, 2 helyett 10 mana/s.
  Ugyaneddig a lövési cooldown 0,3 másodpercre csökken.
  Újrafelvételkor az időtartam frissül, az erősség nem halmozódik.
- Véletlen típus és vízszintes hely, 5–10 másodpercenként új ejtés az égből.
  Megjelenési esélyek: lila 25%, piros 25%, mana 20%, kis heal 20%, nagy heal 10%.
  A tárgyak a platformokon megállnak, esés közben is felvehetők.
- Legfeljebb 3 tárgy lehet a pályán; 20 másodperc után eltűnnek.
- Az időzített hatások együtt is élhetnek; azonos típus újrafelvétele 5 másodpercre frissít,
  nem többszörözi az erősséget. Új menetben minden tárgy és hatás törlődik.

A hatások 300 szimulációs lépésig tartanak a meglévő fix 60 Hz-es modell szerint.
Menetvégekor a szimuláció megáll. A visszatérő böngészőképkockákra érvényes
250 ms-os korlát miatt háttérben a hatásidő is lassabban telhet a falióránál.
A harcos körüli lila/piros keret és visszaszámlálás jelzi az aktív hatásokat.
A `tests/powerups.test.mjs` ellenőrzi a sebzést, lejáratot, felvételt,
platformra érkezést és resetet (`npm test`).

## Hangeffektek (Roland, P2)

A `SoundEffect` az Observer-szekvenciadiagram eseményfigyelője
(`SoundListener` az `OVRT_Stickman_Dojo.pdf` 42. oldalán).
A `SoundEffects.getInstance()` Singleton egyetlen, lustán létrehozott
Web Audio `AudioContext` példánnyal szintetizálja a hangokat, hangfájlok nélkül.

| Meglévő esemény | Hang |
| --- | --- |
| `ROUND_STARTED` | Két hangból álló menetindító jelzés |
| `DAMAGE_DEALT` (pozitív sebzés) | Találat |
| `BLOCK_EXECUTED` | Blokkolás |
| `PROJECTILE_SPAWNED` | Lövés |
| `MATCH_ENDED` | Győzelmi dallam |

A `MatchController` létrehozza a figyelőt a saját eseménybuszával,
és `dispose()` során leiratkoztatja. A billentyű- és pointeresemények
engedélyezik a hangot a tényleges felhasználói interakción belül.
Letiltott vagy nem támogatott hang esetén a játék tovább fut;
a felfüggesztett állapotban érkező hangok nem torlódnak fel.
A `SoundEffects.getInstance().enabled` kapcsolóval a későbbi beállítási
felület némíthatja a hangrendszert.

A kontextusban szereplő `playSlash()` is elkészült, de a jelenlegi közös
eseménytípusok között nincs kardcsapás-esemény, így ez még nincs bekötve.
A lövéshang a meglévő `PROJECTILE_SPAWNED` eseményre reagál; a jelenlegi
modell még nem hoz létre lövedékeket. A Model, View, backend, közös típusok
és a `main.ts` módosítása nélkül készült a bekötés.

A `tests/sound.test.mjs` ellenőrzi az esemény–hang megfeleltetést,
a Controller életciklusát, a hangengedélyezést, némítást, erőforrás-felszabadítást
és a hangrendszer hibáival szembeni működést. Futtatás: `npm test`.

A négy osztály az `OVRT_Stickman_Dojo.pdf` 43–45. oldalán leírt
felelősségeket követi. A `types.ts` a közös adattípusokat, az `eventBus.ts`
a típusos eseménykezelést tartalmazza. A Model és View fájljai jelenleg üresek;
a bekötési felületeket a `contracts.ts` és a `GameLoopOptions` definiálja.
Ez a változtatás önmagában még nem indít el böngészőben játszható játékot.

## Osztályok

- `InputManager`: billentyűállapot, `isDown`, `consume`, fókuszvesztéskor
  törlés, eseménykezelők csatlakoztatása és leválasztása. Az `event.key`
  értékeit használja, kis- és nagybetűtől függetlenül. A Space neve `' '`.
- `PlayerController`: mozgás, ugrás, blokk, közelharci és speciális támadás
  továbbítása a Fighternek. A `setBindings` futás közben módosítja a kiosztást.
  Egyszerre balra és jobbra nyomva a karakter megáll. A speciális támadás
  egyszer történik meg lenyomásonként; a többi művelet tartott billentyűvel működik.
- `MatchController`: új menet, harcosok/statisztikák/világ resetelése,
  eltelt idő, sorozatpontok, eredmény-pillanatkép, opcionális backendmentés.
  A `MATCH_ENDED` eseményre csak egyszer reagál menetenként.
- `GameLoop`: leállítható `requestAnimationFrame` ciklus. A modellfrissítés
  sorrendje input → fizika → harcosok → lövedékek, majd a rajzolás sorrendje
  pálya → lövedékek → harcosok → HUD. Menetvégén csak a rajzolás folytatódik.

Alapértelmezett kiosztás:

| Művelet | P1 | P2 |
| --- | --- | --- |
| Mozgás | A / D | ← / → |
| Ugrás | W | ↑ |
| Blokk | S | ↓ |
| Közelharc | F | L |
| Energiagolyó | G | K |
| Új menet a befejezés után | Space | Space |

## Model és View bekötése

A `ControlledFighter` felületén a `hp`, `id`, `name`, `color` olvasható.
A mozgást a `moveLeft`, `moveRight`, `stopHorizontal`, `jump` metódusok kezelik.
A `setBlocking(boolean)` a Model saját állapotgépére fordítható;
az `attack(enemy)` a közelharci, a `shootSpecial(enemy)` a távolsági támadás.
A Model felelőssége a földön állás, az energia, a támadási időzítés és a
hit-stun ellenőrzése. A controller nem példányosít konkrét FighterState osztályt.
Ha a Model eltérő neveket használ (`health`, `slash`, stb.), adapter szükséges.

A `MatchStats` számlálóit a későbbi statisztikahallgató frissíti.
Sebzéskor előbb a HP és a statisztikai események frissüljenek, majd jöjjön
a `MATCH_ENDED`, hogy a mentett eredmény az utolsó találatot is tartalmazza.
Minden komponens ugyanazt az EventBus példányt használja.

Az alábbi bekötési minta a Model/View/API objektumok elkészülte után használható:

```ts
const bus = EventBus.getInstance();
const input = new InputManager(window);
const p1Controller = new PlayerController(p1, input, PLAYER_ONE_BINDINGS);
const p2Controller = new PlayerController(p2, input, PLAYER_TWO_BINDINGS);

const match = new MatchController({
  fighters: [p1, p2], // id: 1, illetve id: 2
  stats,
  input,
  eventBus: bus,
  hud: hudRenderer,
  api: backendApiClient, // postMatch(payload): Promise<unknown>; opcionális
  resetWorld: () => projectileManager.clear(),
});

const loop = new GameLoop({
  controllers: [p1Controller, p2Controller],
  input,
  matchController: match,
  stats,
  updatePhysics: fighter => physics.update(fighter, platforms),
  updateProjectiles: fighters => projectileManager.update(fighters),
  drawArena: () => arenaRenderer.draw(ctx, platforms),
  drawProjectiles: () => projectileRenderer.draw(projectileManager.getAll(), ctx),
  drawFighter: fighter => fighterRenderer.draw(fighter, ctx),
  updateHUD: (fighters, elapsed, currentStats) => {
    for (const fighter of fighters) {
      hudRenderer.updateHP(fighter);
      hudRenderer.updateEnergy(fighter);
    }
    hudRenderer.updateTimer(elapsed);
    hudRenderer.updateStats(currentStats);
  },
});

match.startNewRound();
loop.start();

// Model: halál esetén, a sebzés és statisztika frissítése után
bus.emit({ type: 'MATCH_ENDED', winnerId: 1 });
// Döntetlen: winnerId: null. A JSON winner mezője ekkor "draw",
// egyébként a győztes harcos neve. A pontszám az ID alapján változik.

// Kilépéskor:
loop.stop();
input.detach();
match.dispose();
```

A `resetWorld` törölje az összes korábbi lövedéket. A mentési payload a már
meglévő `backend/main.py` mezőit követi; az API-kliens feladata a
`POST /api/v1/matches` kérés. Az API-kliens nincs ebben a controller feladatban
implementálva. Mentési hiba `MATCH_SAVE_FAILED` eseményt küld; az eredmény a
`lastMatchPayload` tulajdonságból kérhető le, a mentés a `saveCompleted`
Promise-on várható meg. A sikertelen mentés nem akadályozza az új menetet.

A szimuláció fix 60 lépés/másodperc sebességű, így a PDF képkockánkénti
sebességei és cooldownjai használhatók. Egy visszatérő böngészőképkocka
legfeljebb 250 ms-ot pótol. Az eltelt menetidő valós, monoton idő: a háttérben
töltött időt is tartalmazza. A `stop()` a ciklust állítja le, nem szünetelteti
a mérkőzés óráját. Az első menetet explicit `startNewRound()` indítja.

## Ellenőrzés

A `src/frontend` mappában, Node.js 22.18 vagy újabb verzióval:

```sh
npm install
npm run typecheck
npm test
```

A tesztek böngésző, valódi backend és elkészült Model/View nélkül futnak,
ellenőrzött helyettesítő objektumokkal és vezérelhető képkockaütemezővel.
