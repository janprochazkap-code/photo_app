# Skill: Automatická právní patička, GDPR, AI Act a Changelog

> Použití: Zkopíruj celý obsah tohoto souboru do chatu v jiné webové aplikaci (React/Vite/Next.js apod.). Volitelně na konec připiš název aplikace, verzi, nebo jestli chceš doplnit kontaktní e-mail.

## Úkol
Nejprve proveď důkladný technický audit skutečného kódu této aplikace a poté do jejího hlavního layoutu přidej znovupoužitelnou patičku s modálním dialogem, `<meta name="author">` a soubor `CHANGELOG.md`. **Všechny právní texty musí přesně odpovídat skutečnému chování kódu — nic si nevymýšlej a nekopíruj naslepo texty z jiné aplikace.**

## Výchozí údaje o autorovi
- **Jméno:** Jan Procházka
- **Právní postavení:** fyzická osoba — nepodnikatel (projekt není provozován v rámci podnikání, bez IČO a DIČ)
- **Kontaktní e-mail:** zatím neuveden *(nevkládej žádný e-mail do kódu ani do dokumentace, pokud ho uživatel v zadání výslovně neuvede)*
- **Copyright:** `© 2026 Jan Procházka` (uprav rok podle aktuálního data)
- **Obchodní údaje:** pokud aplikace neobsahuje platby, napiš výslovně, že nenabízí placené služby, předplatné ani uzavírání spotřebitelských smluv.

---

## Krok 1: Audit kódu cílové aplikace
Prohledej repozitář (mimo `node_modules`, `dist`, `.git`) a zjisti fakta:
1. **Síťové požadavky třetích stran:** externí fonty (`fonts.googleapis.com`, `fonts.gstatic.com`), CDN (`jsdelivr`, `unpkg`, `gstatic`, `storage.googleapis.com`), externí API, analytika (`gtag`, `plausible`, `sentry`, `posthog`, pixel apod.), mapy, OAuth, databáze.
2. **Úložiště prohlížeče a cookies:** všechna použití `localStorage`, `sessionStorage`, `IndexedDB`, `document.cookie`. Zkontroluj, zda klíče nebo hodnoty neukládají osobní údaje či čitelné názvy souborů/složek.
3. **Osobní a citlivá data:** zpracování fotek, EXIF/GPS metadat, obličejů/biometrie (GDPR čl. 9), formulářů, účtů, e-mailů, nahraných souborů.
4. **AI / ML funkce:** jaké modely se používají (lokální v prohlížeči vs. cloudové placené API), zda se spouštějí automaticky nebo až po kliknutí (opt-in), zda je placená AI vypnutá ve veřejném vydání.
5. **Knihovny a licence:** z `package.json` vypiš hlavní závislosti a jejich licence (MIT, Apache-2.0, ISC, BSD apod.).
6. **Rozporná tvrzení v UI:** zkontroluj texty typu „100 % lokální“, „nic se nikam neodesílá“, „bez cookies“ a ověř, že přesně sedí s realitou.

## Krok 2: Návrh/provedení GDPR zpevnění (pokud najdeš problémy)
- **Externí Google Fonts:** navrhni nebo nahraď za lokální systémové fonty / lokálně hostované soubory, aby při běžném načtení nevznikaly zbytečné přenosy IP adresy třetím stranám.
- **Externí AI/WASM modely z CDN:** pokud jsou zapnuté automaticky, přepni je na **opt-in** (výchozí vypnuté) a jasně uveď, ze kterých domén se stahují.
- **Osobní údaje v klíčích `localStorage`:** pokud klíč obsahuje název složky nebo souborů, nahraď ho deterministickým hashem.
- **Nepřesné marketingové formulace:** zpřesni např. na *„Zpracování souborů běží lokálně v prohlížeči“*, a pokud existují síťové požadavky, pravdivě je uveď.
- **Placené AI API pro veřejné vydání:** pokud nemá být veřejně dostupné, zamkni ho v klientovi i na serveru (HTTP `403`).

## Krok 3: Implementace patičky, dialogu a souborů
1. **Komponenta `LegalFooter`** (např. `src/components/LegalFooter.tsx`), připojená do **hlavního layoutu aplikace**, aby byla automaticky přítomna **na každé obrazovce a v každém režimu** (klávesa `Esc` zavírá dialog, ARIA atributy, podpora světlého/tmavého režimu a jazyka aplikace — CZ/EN, pokud je aplikace vícejazyčná).
2. **Povinné sekce v patičce i v modálním dialogu (včetně filtru záložek „Vše“ + jednotlivé sekce):**
   1. **Autor a provozovatel** — Jan Procházka, fyzická osoba (nepodnikatel, bez IČO/DIČ), kontaktní e-mail zatím neuveden (nebo dle zadání), poznámka o případné nepřítomnosti placených služeb.
   2. **GDPR a ochrana osobních údajů** — jak a kde se data zpracovávají, přesný seznam případných požadavků třetích stran (včetně logování hostingem typu GitHub Pages), citlivá/biometrická data a EXIF/GPS (pokud relevantní), odpovědnost uživatele za data třetích osob, práva subjektů údajů (čl. 15–22 GDPR) a odkaz na ÚOOÚ (`uoou.cz`).
   3. **Informace o AI (transparentnost dle EU AI Act)** — přehled použitých lokálních i cloudových modelů, stav zapnutí/vypnutí placené AI, upozornění na pomocný charakter doporučení, možnou chybovost a lidský dohled.
   4. **Cookies a lokální úložiště (ePrivacy)** — pravdivé info o cookies, přesný seznam všech klíčů v `localStorage`/`sessionStorage`/`IndexedDB` + **funkční tlačítko pro smazání uložených dat této aplikace** (s počtem položek a potvrzením bez `window.alert`).
   5. **Podmínky použití a omezení odpovědnosti** — poskytováno „tak jak je“, doporučení zálohovat originální soubory, omezení odpovědnosti.
   6. **Autorská práva a licence třetích stran** — copyright a skutečný seznam hlavních open-source knihoven z `package.json`.
   7. **Přístupnost** — klávesové zkratky, kontrastní režimy, ARIA popisky.
   8. **Changelog** — strukturovaný přehled verzí aplikace, číslo verze a datum poslední aktualizace právních informací.
3. **HTML metadata:** do `<head>` v `index.html` (nebo odpovídajícího layoutu) přidej `<meta name="author" content="Jan Procházka" />`.
4. **Repozitářový changelog:** vytvoř/aktualizuj `CHANGELOG.md` v kořeni projektu v souladu s verzí v patičce.
5. **Právní poznámka:** do patičky modálu uveď, že jde o informativní přehled, který nenahrazuje individuální právní poradenství.

## Krok 4: Závěrečná kontrola
- Ověř, že v kódu není omylem vložený žádný osobní e-mail ani tajné klíče.
- Ověř, že seznam `localStorage` klíčů, externích domén a open-source licencí přesně odpovídá kódu.
- Spusť build i kontrolu typů/lint a v krátkém shrnutí nahlas:
  - co bylo opraveno / přidáno,
  - jaká případná omezení ještě zůstávají (např. chybějící kontaktní e-mail před veřejným spuštěním v EU).
