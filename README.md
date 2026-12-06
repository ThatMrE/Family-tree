# Lineage Map

An animated map of where your ancestors were born, where they moved, and which of them make up your direct line. Drag the timeline (or press Play) to watch your family spread across the world, from deep DNA lineages tens of thousands of years ago to today. The people list on the right follows along: who is alive in the year you are looking at, who has passed, and who hasn't been born yet.

**Open `dist/lineage-map.html` in any browser.** It is one self-contained file that works offline. Nothing you import is uploaded anywhere: files are read in your browser, and your tree is remembered only in that browser.

## Bring in your family

Click **Import tree or DNA**. You can drop several files at once.

| Source | What to export | What you get on the map |
| --- | --- | --- |
| Ancestry | Trees → your tree → Tree settings → **Export tree** (.ged) | Everyone in your tree, their births, deaths, residences, census and immigration records |
| MyHeritage, FamilySearch, Geni, Gramps, RootsMagic | **Export to GEDCOM** (.ged) | Same as above |
| 23andMe | Ancestry → Ancestry Composition → **Download raw data** (the segments .csv), or copy the percentages; haplogroups are under Ancestry → Haplogroups | Composition regions as circles, plus your maternal and paternal lineages traced out of Africa |
| AncestryDNA, MyHeritage DNA | Copy the ethnicity estimate list and paste it into the DNA box | Composition regions |
| A spreadsheet | Use **Copy CSV template** in the import dialog | Whatever you fill in |
| A previous export | The .json from **Export** | Everything, including fixed-up coordinates |

The 23andMe *raw genotype* file (`genome_..._v5_Full_....txt`) has no places or ancestry in it; the app tells you so and asks for the Ancestry Composition download instead.

### Spreadsheet format

```
id,name,sex,father_id,mother_id,birth_year,birth_place,death_year,death_place,events,notes
me,Your Name,,dad,mom,1990,"Columbus, Ohio, USA",,,"2012|residence|Chicago, Illinois, USA",
dad,Your Father,M,,,~1960,"Boston, Massachusetts, USA",,,,
```

`events` holds `year|type|place` items separated by `;`. A `~` before a year marks it as an estimate.

## How it works

- **Outside records** can be attached to a person as `links: [{label, url, note}]`, or to an event as `url` and `source`; they show as links on the person's card. Only http(s) links are kept.
- **Places** are matched against a built-in atlas of about 570 cities, historic regions (Galicia, Prussia, the Pale of Settlement, Ulster), emigration ports (Hamburg, Bremen, Queenstown, Ellis Island) and every country. GEDCOM coordinates (`MAP/LATI/LONG`) are used when present. Anything the atlas can't place is listed on the map; you can edit it or look it up on OpenStreetMap (opt-in, sends only the place name, and only works when the file is opened directly in a browser).
- **Direct line** is traced from the home person through their parents. Choose any person and click *Trace lineage from here* to switch. A person can also be marked `"direct": true, "generation": 2` in JSON when you know they are, say, a grandfather but not on which side.
- **Migrations** are drawn as great-circle arcs, timed to arrive at each recorded event. Golden dashed lines connect each direct ancestor's birthplace to the next generation's. Every route stays bright for a few years after it is drawn, then recedes to a faint trail (relatives further than the direct line), so the map shows what is happening now. The more routes on screen, the softer the old ones get, so big trees stay readable. Selecting a person quiets everyone else and makes their routes glow. Trees over 400 people start with departed markers hidden. On phones, lines are thinner, captions shrink to one line, the legend folds into a Layers button, and tapping a person zooms the map to them.
- **Deep time** uses your haplogroups. Each branch is shown at one representative place and an approximate age from published population-genetics estimates, which makes it a simplified teaching model rather than a record of individual journeys. The timeline compresses deep time into its first quarter so recorded history keeps most of the slider.
- **World events**: about 75 moments from the first Homo sapiens and the spread out of Africa to the Irish Famine, the pogroms, both World Wars, the Space Race and COVID-19 appear on the map and timeline while they happen. Each one lists the relatives who were alive and nearby, and each person's card shows the history around them. Prehistoric dates are approximate. Add your own (a local flood, a factory closing) as `worldEvents` in the tree JSON, using the same shape as `src/lib/history.js`.
- **Story mode**: *✦ Story* tours the direct line on its own, oldest ancestor first. It opens with your DNA lineages if you have them, then flies to each ancestor, plays their years, and writes their life out of their records along with the local history they lived through. Pause, go back, skip ahead or press Esc to stop; the speed menu sets the pace.
- **Share**: copies a link to the exact view: the family, the year and the selected person (for example `#in-demo-at-1913-jakob`). It uses the phone's share sheet where there is one. A tree you imported never leaves your browser, so its links open on the demo family at the same year; send the exported file to share the family itself. When the map runs inside another page, set `LM_SHARE_BASE` at build time to that page's address.
- **Stepping**: *◀ Event / Event ▶* (or the arrow keys) jump to the next dated record and select the person it belongs to. Space plays and pauses.

## Develop

```
npm test        # parser, geocoder, DNA and model tests (node --test)
npm run build   # writes dist/lineage-map.html
node build.mjs --site <path>   # demo-only edition for elliotroth.com/research/lineage-map/map/ (sans-serif, no italics)
```

Source lives in `src/` (`app.js` for the UI, `lib/` for parsing and the model) and is inlined into one HTML file by `build.mjs`. Trees placed in `private/` (gitignored) are built into `private/lineage-map.personal.html` as extra presets, so personal family data never ends up in `dist/` or in git.

`data/demo-family.json` is an invented family used as the example; none of its people are real.

`data/woodbine-family.json` is a second real example, from the other side of the same family: the Potashnick, Schockotovitz (Schock) and Dimenstein (Diamond) families who came from Volozhin and Vilnius to the Jewish agricultural colony at Woodbine, New Jersey, from Stephen A. Diamond's 2023 paper (pages 2 to 4, linked from every person). Only people born before 1926 are included. Fannie Schock's place as a daughter of Joseph and Anne Schockotovitz is inferred, not confirmed, and says so.

`data/roth-family.json` is a real example: the Roth family, built from a transcription of Eric Roth's family album (121 photos). Every person and event cites its album photo numbers, and conflicting records are kept as notes rather than merged. Everyone who may be living (no death record and born in the last 100 years, or no way to tell) is left out, together with any event that involves them, any sentence that names them, home addresses from 1950 on, health details and ID numbers. Places without coordinates in the album use the town's coordinates where the album gives them, otherwise the built-in atlas, and each is marked with how precise it is.

Map data: [world-atlas](https://github.com/topojson/world-atlas) (Natural Earth, public domain). Libraries: d3 and topojson-client (ISC).
