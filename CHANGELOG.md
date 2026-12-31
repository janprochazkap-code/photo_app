# Changelog — Lighttable

## [1.0.5] — 2026-12-31
- Tlačítko **„Zpět na hlavní stránku“** (i kliknutí na logo Lighttable) nyní smaže veškerou cache předchozích fotek: uvolní dočasné blob náhledy v paměti, vymaže `lighttable_cull_*` z `localStorage`, vyčistí reference a resetuje skryté vstupy složek/souborů.

## [1.0.4] — 2026-12-31
- Přidány živé stopky (**Uběhlo**), průběžný odhad zbývajícího času (**Odhad do konce / ETA**) během exportu upravených fotek i orientační odhad délky před spuštěním.

## [1.0.3] — 2026-12-31
- Všech **8 lokálních automatických kontrol** (včetně zavřených očí/mrknutí, nízkého kontrastu a vysokého ISO) je nově výchozí **zapnutých** (`lighttable_auto_checks_v3`).
- Upraveny GDPR a úvodní texty v UI i právním dialogu tak, aby přesně odrážely výchozí stažení modelu pro obličeje z CDN do cache prohlížeče (kontrolu lze kdykoli vypnout).

## [1.0.2] — 2026-12-31
- Rychlejší export: výchozí volba **„Ukládat jen upravené / změněné fotky a ostatní přeskočit“** s živým počtem ukládaných a přeskočených souborů (přeskočené zůstávají zaznamenány v protokolu).
- Nový rozsah úprav **„Jen Nejlepsi_vyber (nejrychlejší)“** a rychlé ukládání ZIP bez zbytečné rekomprese (`STORE`).
- Viditelný náhled cílové cesty k uloženým fotkám (před uložením i po uložení) s tlačítkem **„Kopírovat cestu“**.
- Přidána znovupoužitelná šablona **`LEGAL_FOOTER_SKILL.md`** pro snadné nasazení právní patičky do dalších aplikací.

## [1.0.1] — 2026-12-31
- GDPR posílení: odstraněno načítání externích Google Fonts (používají se lokální systémové fonty — nulové automatické požadavky na třetí strany při načtení stránky).
- Kontrola obličejů a mrknutí (MediaPipe) je nově výchozí vypnutá (opt-in), takže externí CDN (`jsDelivr` / Google) se kontaktuje až po výslovném zapnutí uživatelem.
- Identifikátor složky v `localStorage` (`lighttable_cull_*`) se ukládá pouze jako hash bez čitelných názvů složek a souborů.
- Zpřesněny úvodní texty o lokálním zpracování fotek a přidáno tlačítko **„Zpět na hlavní stránku“** na obrazovce *Návrh roztřídění* (i kliknutím na logo Lighttable).

## [1.0.0] — 2026-12-31
- Výchozí počet vybraných nejlepších fotek zvýšen z 5 na **10** (volitelně 5 / 10 / 15 / 20 nebo % rozsah).
- Bezpečná výstupní složka **`To be deleted/`**: originální soubory na disku se nikdy automaticky nemažou. Pouze u vybraných nejlepších snímků se nedotčený originál zkopíruje do `To be deleted/` až po úspěšném uložení jejich vylepšených kopií.
- **Lehké oživení barev (Vibrance)** je nově výchozí zapnuté.
- V náhledu upravené fotografie (**Loupe**) přidáno porovnání obou histogramů (**Před / Po**) i tabulka rozdílů (jas, kontrast, sytost, ostrost, černé a bílé ořezy).
- Přidána patička a dialog s informacemi o autorovi (**Jan Procházka**, nepodnikající fyzická osoba, e-mail zatím neuveden), **GDPR a ochraně soukromí**, **EU AI Act**, **úložišti prohlížeče (`localStorage` + tlačítko pro vymazání)**, **podmínkách použití**, **open-source licencích**, **přístupnosti** a **changelogu**.
- Placená AI část (Gemini API) je ve veřejném vydání technicky vypnuta na klientovi i na serveru (HTTP `403`).

## [0.9.0] — 2026-12
- Porovnání Před / Po v náhledu Loupe: režimy `Originál`, `Vylepšeno`, `Vedle sebe` a interaktivní `Posuvník` (klávesa `E`).
- 100 % lokální různorodý výběr nejlepších snímků (dHash + histogram + čas série + MMR).
- Oprava buildu a GitHub Actions workflow pro nasazení na GitHub Pages (`base: './'`, statické ES importy obrázků, Bun lockfile).

## [0.8.0] — 2026-12
- Lokální detekce obličejů, úsměvu a mrknutí přes MediaPipe Face Landmarker v prohlížeči.
- Automatické třídění (duplicity SHA-256, podobné série, rozmazání, expozice, screenshoty, malé fotky, RAW), export do nové složky / ZIP a CSV/JSON protokol změn.
- Oddělené označování `Zdarma · lokálně` vs. `Placená · Gemini API` a export uložených popisků (`AI_popisky.csv` / `.txt`).
