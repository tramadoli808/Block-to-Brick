  
here are the four files: \`design.md\`, \`names\_and\_heritage.md\`, \`gang\_algorithm.md\`, and \`city\_algorithm.md\`.

\---

\# \`design.md\`

core architecture, visual rules, ux flow, and state schema for \*\*block to brick\*\*.

\#\# 1\. visual identity & palette

\* \*\*canvas\*\*: oled pitch-black and deep charcoal (\`\#0a0a0c\`, \`\#121216\`, \`\#1a1a20\`). zero bright white backgrounds.  
\* \*\*borders & dividers\*\*: 1px crisp \`\#262630\` lines, subtle glow only on active/selected tiles or critical alerts.  
\* \*\*typography\*\*: pixel header font (\`vt323\` or \`press start 2p\` with monospace fallback) for titles, ranks, money, and dates; clean monospace (\`jetbrains mono\` / \`ibm plex mono\`) for event logs so dense text stays readable.  
\* \*\*turf colors (muted neon so they pop on dark)\*\*: dusty purple (\`\#7c5cbf\`), bone white (\`\#d8d4c8\`), emerald (\`\#2e8b57\`), brick red (\`\#b23a3a\`), steel blue (\`\#4a7ba7\`), rusted gold (\`\#c8963e\`).

\#\# 2\. layout & navigation (zero modal hell)

\* \*\*top persistent bar\*\*: \`month/year\` · \`cash (\$)\` · \`bank (\$)\` · \`rank/job\` · compact meter bars for \`hp\`, \`food\`, \`clout\`, \`heat\`, \`stress\`, \`fresh\`.  
\* \*\*main view area\*\*: swaps cleanly between 5 bottom tabs (\`feed\`, \`map\`, \`people\`, \`self\`, \`city\`).  
\* \*\*pinned primary action\*\*: tactile \`+ next turn\` button anchored right above the bottom nav bar.  
\* \*\*inline choice cards\*\*: random events and mid-transit ambushes slide into the center of the active view with explicit stat badges (\`-hp\`, \`+heat\`, \`+\$\`, \`grudge+\`). no stacked popups.

\#\# 3\. procedural pixel portraits (\`32x32\` or \`48x48\` canvas)

every player and npc gets a deterministic portrait rendered from their saved DNA object:

\* \`skin\_tone\` (derived from heritage blend)  
\* \`hair\_style\` (buzz, waves, high top, low taper, braids, cornrows, locs, afro, fade, slick back, bald, long, ponytail)  
\* \`facial\_hair\` (none, stubble, mustache, goatee, full beard)  
\* \`accessories\` (glasses, gold chain, stud, bandana tinted to gang color)  
\* \*\*dynamic overlays\*\*:  
\* aging lines automatically fade in after age 35 / 50  
\* bruises appear for 2 turns after losing a fight  
\* permanent scars stick after surviving gunshots or blades  
\* orange/grey jumpsuit overlay if \`status \=== "locked\_up"\`  
\* collar/suit overlay if working a corporate/downtown job

\#\# 4\. heritage & doctor / dna test hook

\* heritage mix (\`ethnicity\_mix\`) is generated at birth as weighted percentages summing to \`100%\` (e.g. \`65% black american, 20% afro-cuban, 15% mexican\`).  
\* \*\*hidden by default or partial\*\*: the player knows what their household tells them, \*unless\* they visit the \*\*clinic / doctor\*\* tile on the commercial strip and pay for a \`dna ancestry test\`—which reveals the full exact breakdown, or occasionally exposes a surprise (e.g. adopted/foster origins, secret half-sibling living on another block).  
\* heritage also drives natural portrait skin tone ranges, hair texture pools, and weighted surname/first-name generation (without stereotyping stats or locking career paths).

\#\# 5\. master state schema (single source of truth)

\`\`\`json  
{  
  "timeline\_year": 2026,  
  "turn": 1,  
  "city": { "name": "New Eliana", "size": 10, "police\_aggression": 0.45, "economy\_index": 1.0 },  
  "tiles": \[\],  
  "gangs": \[\],  
  "npcs": \[\],  
  "properties": \[\],  
  "player": {  
    "id": "p\_01",  
    "name": "",  
    "age\_months": 216,  
    "origin\_type": "single\_parent",  
    "home\_tile\_id": "t\_3\_4",  
    "current\_tile\_id": "t\_3\_4",  
    "vehicle": null,  
    "heritage": \[\],  
    "heritage\_revealed": false,  
    "stats": { "hp": 100, "food": 80, "clout": 5, "heat": 0, "stress": 15, "fresh": 70 },  
    "money": { "street\_cash": 120, "bank\_cash": 0 },  
    "gang\_id": null,  
    "rank": "nobody",  
    "job": null,  
    "appearance": { "skin": "\#6e472b", "hair": "waves", "facial\_hair": "none", "scars": \[\] },  
    "kids": \[\]  
  },  
  "feed": \[\],  
  "graveyard": \[\]  
}

\`\`\`

\#\# 6\. engineering constraints

\* \*\*auto-save\*\*: write state to \`localStorage\` at the end of every \`+ next turn\` tick.  
\* \*\*no dead buttons\*\*: every button rendered in ui must mutate state and log a concrete entry to \`feed\`.  
\* \*\*2:1 isometric projection\*\*: \`screenX \= (col \- row) \* (tileW / 2\) \+ camX\`, \`screenY \= (col \+ row) \* (tileH / 2\) \+ camY\`.

\---

\# \`names\_and\_heritage.md\`

procedural heritage mixing, realistic weighted name pools, and dna clinic reveals.

\#\# 1\. heritage generation algorithm

on character/npc birth:

1\. pick \*\*1 primary group\*\* (weight \`50%–100%\`) or \*\*2–3 mixed groups\*\* summing strictly to \`100%\`.  
2\. derive \`skin\_tone\` by blending hex anchor points proportionally from the mix, plus a small random luminance jitter (\`±8%\`).  
3\. derive \`hair\_texture\_pool\` from the dominant/mixed groups so the barber shop stays coherent.  
4\. if \`origin\_type \=== "adopted"\` or \`"foster"\`, set \`heritage\_revealed \= false\` initially (displays as \`"unknown / mixed?"\` in \`self\` until a clinic dna test is purchased).

\#\# 2\. heritage pools & hex skin anchors

\| group\_id \| display label \| skin hex range \| name pool tags \|  
\| \--- \| \--- \| \--- \| \--- \|  
\| \`blk\_us\` \| black american \| \`\#3d2415\` – \`\#9c6f44\` \| \`blk\_us\` \|  
\| \`lat\_mx\` \| mexican / chicano \| \`\#8c5d3c\` – \`\#d4a882\` \| \`lat\` \|  
\| \`lat\_cb\` \| afro-caribbean / cuban / dominican \| \`\#4a2c18\` – \`\#c4926a\` \| \`lat\`, \`blk\_us\` \|  
\| \`wht\_us\` \| white / european \| \`\#c99d7d\` – \`\#edd0ba\` \| \`wht\_us\` \|  
\| \`asn\_ea\` \| east asian \| \`\#d4ad86\` – \`\#ebd0b5\` \| \`asn\` \|  
\| \`asn\_sa\` \| south asian \| \`\#6e4427\` – \`\#bd8c64\` \| \`sa\` \|  
\| \`afr\_wt\` \| west / southern african \| \`\#2e1a10\` – \`\#7a4c2d\` \| \`afr\` \|  
\| \`mix\` \| mixed / multiracial \| blended from parents \| weighted union \|

\#\# 3\. name pools (grounded, gritty, zero goofy cartoon names)

\*\*\`blk\_us\` first names\*\*  
male: devon, marcus, trevor, darius, andre, lamont, malik, terrell, isaiah, jermaine, kendrick, deshawn, raymond, caleb, vernon, clarence, reggie, donovan, damien, antwan, rodney, cedric, tyrone, jalen  
female: keisha, monique, tamika, simone, imani, tasha, brianna, ebony, destiny, aliyah, jasmine, nia, camille, denise, yolanda, maya, crystal, latoya, shay, naomi  
surnames: washington, brooks, jackson, carter, robinson, harris, mitchell, jenkins, freeman, banks, COLEMAN, greene, bell, grant, ford, sanders, powell, bryant

\*\*\`lat\` first names\*\*  
male: mateo, diego, carlos, hector, jesus, rafael, emilio, marco, julio, oscar, angel, javier, tomas, louis,cesar, ruben, victor, dante  
female: sofia, camila, marisol, elena, rosa, valeria, lucia, paloma, yesenia, bianca, daniela, carmen, gabriela, natalya  
surnames: morales, delgado, castro, vargas, mendoza, ortiz, silva, cruz, reyes, torres, romero, navarro, rios, salazar, guerrero, herrera

\*\*\`wht\_us\` first names\*\*  
male: mason, connor, logan, wyatt, ethan, ryan, kyle, travis, dustin, garrett, cole, cody, nathan, tyler, brett, austin, graham  
female: hannah, chloe, megan, lauren, ashley, courtney, brooke, taylor, madison, haley, amber, samantha, rachel  
surnames: miller, davis, wilson, moore, taylor, anderson, thomas, white, clark, lewis, hall, allen, young, king, wright

\*\*\`asn\` / \`sa\` / \`afr\` first names & surnames\*\*  
\`asn\`: kenji, david, kevin, eric, jason, daniel, ryan, mei, grace, chloe, mina, sora / kim, chen, nguyen, patel, tanaka, wong, lin, park  
\`sa\`: arjun, dev, rohan, vikram, priya, ananya, neha, maya / patel, shah, singh, kumar, mehta, nair  
\`afr\`: kojo, kwame, tobi, emeka, samuel, hosea, amara, zainab, naledi, grace / mensah, okafor, diallo, ndlovu, mokoena, adeyemi

\#\# 4\. street nicknames (assigned automatically at \`runner\`+)

format: prefix/modifier \+ trait or body reference, never repeated across active gang members.  
examples: \`lil\`, \`big\`, \`young\`, \`baby\`, \`slick\`, \`ghost\`, \`red\`, \`twin\`, \`smoke\`, \`brick\`, \`cuz\`, \`unc\`, \`bo\`, \`k\`, \`j\`, \`tre\`, \`deuce\`.  
special rule: if an npc survives a headshot or major ambush, 35% chance to earn a permanent nickname override (e.g. \`stitches\`, \`half-ear\`, \`lucky\`).

\#\# 5\. family inheritance naming rules

\* children automatically inherit \*\*one parent's surname\*\* (or hyphenated 25% chance).  
\* siblings share surnames unless \`origin\_type\` is \`foster\` or \`half\_sibling\`.  
\* \*\*doctor dna reveal event\*\*: paying \`\$150–\$300\` at the clinic prints exact heritage percentages into \`feed\`, flips \`heritage\_revealed \= true\`, and rolls a \`15%\` chance to spawn a secret half-sibling or bio-parent npc somewhere in the city.

\---

\# \`gang\_algorithm.md\`

autonomous background gang ai, turf warfare, rank progression, and pseudo-nemesis grudge engine.

\#\# 1\. gang data object

\`\`\`json  
{  
  "id": "g\_01",  
  "name": "graveyard mob",  
  "tag": "GYM",  
  "primary\_color": "\#7c5cbf",  
  "secondary\_color": "\#d8d4c8",  
  "turf\_tiles": \["t\_1\_2", "t\_1\_3"\],  
  "members": \["npc\_01", "npc\_02"\],  
  "shot\_caller\_id": "npc\_01",  
  "treasury": 4500,  
  "heat": 22,  
  "aggression": 0.65,  
  "cohesion": 0.80,  
  "relations": { "g\_02": \-60, "g\_03": 15 }  
}

\`\`\`

\* \`relations\` scale: \`-100\` (all-out war) to \`+100\` (alliance).  
\* \`cohesion\` (\`0.0\`–\`1.0\`): low cohesion triggers internal snakes, snitching, and lieutenant coups.

\#\# 2\. background gang tick (runs every \`+ next turn\`)

for each active gang \`g\`:

1\. \*\*income\*\*: \`treasury \+= turf\_tiles.length \* (180 \+ economy\_mod)\` \+ tax from corner runners.  
2\. \*\*upkeep & heat decay\*\*: \`heat \= max(0, heat \- (6 \* (1 \- police\_aggression)))\`.  
3\. \*\*power vacuum check\*\*: if \`shot\_caller\_id\` is dead or \`locked\_up\` for more than 4 turns:  
\* pick top-scoring lieutenant by \`(clout \* 0.5 \+ loyalty \* 0.3 \+ aggression \* 0.2)\`.  
\* if two candidates are within \`10\` points, trigger an \*\*internal split / coup\*\* rumor in \`feed\` and drop \`cohesion\` by \`0.25\`.

4\. \*\*diplomacy drift\*\*:  
\* if gang \`A\` shares a border tile with gang \`B\`, \`relations\[B\] \-= random(0, 6\) \* A.aggression\`.  
\* if \`relations\[B\] \< \-50\` and \`A.treasury \> 1500\` and \`A.heat \< 75\`, roll a \*\*turf strike\*\*: pick one border tile of \`B\`, resolve combat \`(A.power vs B.power \+ defense\_bonus)\`. on win, flip tile ownership, shift street color on the isometric map, log rumor in \`feed\`, and leave \`grudge\` tags on surviving defenders.

5\. \*\*police sweep check\*\*: if \`g.heat \> 75\`, roll \`raid\_chance \= (g.heat \- 65\) / 100\`. on trigger, arrest 1–3 members (weighted toward lowest clout or highest active heat), drop \`g.heat\` by \`30\`, log arrest news.

\#\# 3\. player rank ladder

\| rank \| clout req \| gang loyalty req \| perks & unlocks \|  
\| \--- \| \--- \| \--- \| \--- \|  
\| \`nobody\` \| 0 \| 0 \| neutral, can apply/get jumped in \|  
\| \`runner\` \| 10 \| 15 \| corner jobs, small weekly cut \|  
\| \`soldier\` \| 30 \| 35 \| spin the block, carry backup \|  
\| \`enforcer\` \| 55 \| 50 \| tax corners, recruit runners, intimidate \|  
\| \`lieutenant\` \| 75 \| 65 \| manage 2+ turf tiles, plot coups, launder cut \|  
\| \`shot caller\` \| 90 \| 80 \| full crew orders, set truces/wars, backroom protection \|

\#\# 4\. pseudo-nemesis grudge engine

every npc tracks \`grudge\_score\` (\`0\`–\`100\`) and \`grudge\_tag\`:

\* \`0–19\`: \`none\`  
\* \`20–44\`: \`tension\` (hostile dialogue, higher argument chance)  
\* \`45–74\`: \`beef\` (will press you on neutral blocks, might jump you if alone)  
\* \`75–100\`: \`blood\` (will actively hunt your tile, \*\*even driving out to the suburbs\*\*, triggers ambush rolls on transit)

\*\*triggers\*\*:

\* \`beat\_up\`: \`+30\` grudge to victim, \`+10\` to victim's family/crew  
\* \`rob\`: \`+35\` grudge  
\* \`snitch\`: \`+60\` grudge to target and entire gang  
\* \`kill\`: permanently removes target, stamps \`grudge: blood (+80)\` on their siblings, partner, kids, and closest homie

\*\*cooldown & escalation\*\*:  
every turn, locked-up enemies with \`blood\` grudges simmer (score never decays below \`75\`). the moment their sentence finishes, fire a \`feed\` rumor: \*"\[name\] just walked out of county and moved two blocks over."\*

\#\# 5\. mid-transit ambush formula

whenever the player travels across tile \`T\` controlled by rival gang \`R\`:

\`\`\`js  
const ambushChance \=  
  (R.aggression \* 0.18) \+  
  (maxRivalGrudgeOnPlayer / 250\) \+  
  (player.stats.heat \* 0.002) \-  
  (player.home\_zone \=== "suburbs" ? 0.08 : 0\) \-  
  (player.vehicle ? 0.06 : 0);

\`\`\`

clamp between \`0.02\` and \`0.65\`. if \`Math.random() \< ambushChance\`, snap camera to tile \`T\`, halt sprite animation, and fire the ambush choice card.

\---

\# \`city\_algorithm.md\`

procedural isometric grid generation, zone layout, property economics, and city persistence.

\#\# 1\. grid geometry & zones (\`10x10\` default, \`12x12\` optional)

coordinate space: \`(row, col)\` from \`0\` to \`size \- 1\`.  
to make the hood \-\> commercial \-\> downtown \-\> suburbs transition feel natural on the isometric diamond, assign zones by \*\*radial distance \+ directional bias\*\* from \`(row: 0, col: 0)\` (hood core) to \`(row: size-1, col: size-1)\` (suburbs):

\`\`\`js  
const score \= (row \+ col) / ((size \- 1\) \* 2); // 0.0 to 1.0  
if (score \< 0.38) zone \= "hood";  
else if (score \< 0.62) zone \= "commercial";  
else if (score \< 0.82) zone \= "downtown";  
else zone \= "suburbs";

\`\`\`

\#\# 2\. tile data object

\`\`\`json  
{  
  "id": "t\_3\_4",  
  "row": 3,  
  "col": 4,  
  "zone": "hood",  
  "building\_type": "corner\_store",  
  "label": "4th st corner store",  
  "owner\_gang\_id": "g\_01",  
  "property\_owner\_id": null,  
  "price": 12000,  
  "monthly\_rent": 450,  
  "heat": 18,  
  "upgrade\_level": 0,  
  "is\_safe\_house": false  
}

\`\`\`

\#\# 3\. guaranteed landmark placement (every seed must spawn at least 1\)

\* \*\*hood\*\*: \`projects\` (2+), \`corner\_store\`, \`trap\_house\`, \`court\` (basketball court), \`warehouse\`, \`alley\`.  
\* \*\*commercial\*\*: \`barber\` (grooming & freshness), \`clinic\` (hp heal & dna ancestry test), \`diner\` (food & stress), \`laundromat\` (launder front), \`auto\_shop\` (cars/repairs), \`gym\` (strength/brawl), \`bail\_bonds\`.  
\* \*\*downtown\*\*: \`precinct\` (high heat decay? no, arrest/snitch hub), \`office\` (legit jobs), \`bank\` (clean cash storage), \`studio\` (music career), \`courthouse\`.  
\* \*\*suburbs\*\*: \`duplex\`, \`suburban\_house\`, \`park\`, \`mansion\`.

\#\# 4\. property economics & upgrades

\* \*\*price scaling\*\*: hood (\`\$8k–\$25k\`), commercial fronts (\`\$25k–\$75k\`), downtown condos (\`\$60k–\$140k\`), suburbs (\`\$90k–\$300k\`).  
\* \*\*monthly return\*\*: \`base\_rent \* (1 \+ upgrade\_level \* 0.35) \* city.economy\_index\`.  
\* \*\*visual upgrades on map\*\*:  
\* \`level 0\`: standard pixel sprite  
\* \`level 1\`: reinforced steel door \+ brighter streetlamp  
\* \`level 2\`: security camera pixel blinking \+ rooftop accent  
\* \`level 3\`: clean lit facade \+ iron fence / vault icon (\`-30%\` raid & ambush risk at home tile)

\#\# 5\. timeline persistence (same timeline vs new timeline)

when the player dies and selects \*\*\`same timeline\`\*\*:

1\. keep \`city\`, \`tiles\`, \`gangs\`, \`npcs\`, and \`graveyard\` intact.  
2\. fast-forward the background simulation by \`5 to 10\` years (60–120 mini ticks) so old blocks flip, old shot callers age or die, and surviving rivals consolidate power.  
3\. paint a tiny \*\*mural marker\*\* on the last block the previous player held (clicking it shows their obituary).  
4\. spawn a brand-new 18-year-old player with a fresh household circumstance inside the evolved city.

when the player selects \*\*\`new timeline\`\*\*:

1\. clear \`localStorage\` run data.  
2\. increment \`seed\`, regenerate the entire \`10x10\` isometric grid, fresh gangs, and fresh npc pool.

—