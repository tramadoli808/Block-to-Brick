\# \`events.md\`

data-driven random event catalog, mid-transit ambushes, family/origin hooks, barber & clinic reveals, and nemesis retaliation templates for \*\*block to brick\*\*.

every event is designed to plug straight into the tick engine (\`+ next turn\`), the isometric travel loop, or the \`people\` action drawer without hardcoding one-off ui screens.

\---

\#\# 1\. event engine contract

each event object follows one strict schema so the ai studio builder can keep all copy in a single module and mutate the master state cleanly:

\`\`\`json  
{  
  "id": "evt\_corner\_squeeze",  
  "category": "street",  
  "zones": \["hood", "commercial"\],  
  "min\_age\_months": 168,  
  "conditions": { "heat\_min": 10, "gang\_required": false },  
  "title": "short tape on the corner",  
  "body": "your count comes up two stacks light after a rainy shift. nobody wants to own the missing bills.",  
  "choices": \[  
    {  
      "label": "eat the loss to keep peace",  
      "effects": { "street\_cash": \-200, "stress": 8, "loyalty": 5 },  
      "nemesis\_hook": null  
    },  
    {  
      "label": "press the runner in front of everyone",  
      "effects": { "clout": 7, "heat": 6, "stress": \-4 },  
      "nemesis\_hook": { "type": "grudge\_add", "target": "random\_crew", "amount": 25 }  
    }  
  \]  
}

\`\`\`

\*\*engine rules\*\*

\* \*\*cooldowns\*\*: store \`last\_fired\_turn\` per event id so the same scenario cannot repeat within 18 turns.  
\* \*\*context substitution\*\*: replace \`{npc\_name}\`, \`{gang\_tag}\`, \`{tile\_label}\`, \`{relative\_role}\`, and \`{nemesis\_name}\` at runtime.  
\* \*\*weight scaling\*\*: boost \`street\` events when \`gang\_id \!= null\` or \`heat \> 40\`; boost \`career\` / \`wealth\` events when \`job \!= null\` or \`properties.length \> 0\`; boost \`family\` events when \`origin\_type\` is \`giant\_household\`, \`single\_parent\`, or \`foster\`.

\---

\#\# 2\. street, turf & power-struggle events

\| id \| trigger vibe \| situation \| core choices \|  
\| \--- \| \--- \| \--- \| \--- \|  
\| \`evt\_sweep\_block\` \| high \`heat\` \| unmarked cruisers roll past \`{tile\_label}\` while everyone is posted up. \| scatter (\`+stress\`, \`-heat\`), hold ground (\`+clout\`, high arrest risk), dump stash (\`-cash\`, \`-heat\`) \|  
\| \`evt\_lieutenant\_whisper\` \| \`rank\` \>= \`enforcer\` \| a soldier pulls you aside claiming \`{npc\_name}\` is skimming from \`{gang\_tag}\`'s treasury. \| verify books (\`+heat\` if dirty), confront publicly (\`grudge: beef\`), set a trap (\`+clout\`, risk \`hp\`) \|  
\| \`evt\_vacuum\_coup\` \| \`shot\_caller\` dead/jailed \| the top seat is open and half the block is waiting to see who moves first. \| back the strongest lieut (\`+loyalty\`), claim the throne (\`+clout\`, war roll), sit out (\`-clout\`) \|  
\| \`evt\_bad\_batch\` \| \`hood\` \| a supplier pushes cheap product that brings unwanted eyes onto your corners. \| cut them off (\`grudge: beef\`), move it fast (\`+cash\`, \`+heat\`), burn the drop (\`-cash\`, \`+heat\_decay\`) \|  
\| \`evt\_witness\_corner\` \| \`heat\` \> 25 \| a neighbor records a brawl from a third-floor window. \| pay them off (\`-cash\`), intimidate (\`+grudge\`), vanish (\`+stress\`) \|

\---

\#\# 3\. mid-transit ambush events (travel interrupt)

these fire only when the isometric travel check succeeds on a rival or high-grudge tile. camera snaps to \`(row, col)\` and pauses movement.

\* \*\*\`amb\_nemesis\_box\_in\`\*\* (\*requires active \`grudge\_tag\` in \`\["beef", "blood"\]\`\*)  
\* \*copy\*: \`{nemesis\_name}\` blocks the lane outside \`{tile\_label}\` with two cars. nobody is talking.  
\* \*choices\*: \`ram through\` (requires vehicle, \`-hp\` to car, \`+heat\`), \`step out swinging\` (brawl roll, scars), \`eat lead & pray\` (heavy \`hp\` loss), \`call backup\` (pulls nearby \`loyalty\` \> 50 npc if on same side of map).

\* \*\*\`amb\_corner\_check\`\*\*  
\* \*copy\*: \`{gang\_tag}\` kids step off the curb asking whose block you think you're crossing.  
\* \*choices\*: \`flash rank / pay tax\` (\`-cash\`), \`talk smooth\` (clout check), \`swing first\` (\`+grudge\`, \`-hp\`).

\* \*\*\`amb\_wrong\_car\`\*\* (\*triggers when \`vehicle \!= null\`\*)  
\* \*copy\*: a crew mistakes your ride for a rival lieutenant's coupe at the light.  
\* \*choices\*: \`reverse & burn rubber\` (\`+heat\`), \`duck & roll\` (\`-hp\`, \`fresh\` drops), \`pop trunk\` (high \`heat\`, potential kill).

\---

\#\# 4\. nemesis retaliation & aftermath events

\* \*\*\`nem\_county\_release\`\*\*: \`{nemesis\_name}\` walks out of county after \`{years}\` inside. their \`grudge\_tag\` stays locked at \`beef\` or \`blood\`, and they claim an open tile near your turf.  
\* \*\*\`nem\_suburb\_knock\`\*\*: (\*only if player moved home to \`suburbs\` while a \`blood\` nemesis is alive\*) quiet cul-de-sac, wrong sedan idling across the street. forces a choice between \`fortify & call police\`, \`handle it personally\` (\`+heat\`), or \`relocate again\` (\`-\$\`).  
\* \*\*\`nem\_family\_proxy\`\*\*: a nemesis you previously dropped is locked up, so their cousin or sibling jumps your relative on a commercial tile.

\---

\#\# 5\. family, origin & household events

\* \*\*\`fam\_two\_parent\_curfew\`\*\* (\*\`two\_parent\`\*)  
\* \*copy\*: your dad is waiting on the porch with your late check-in and smelling smoke on your hoodie.  
\* \*choices\*: \`apologize & take grounding\` (\`+stress\`, \`+bond\`), \`lie clean\` (\`heat\` risk), \`walk out\` (leaves home tile, forces couch/rent).

\* \*\*\`fam\_single\_parent\_bill\`\*\* (\*\`single\_parent\`\*)  
\* \*copy\*: the electric shutoff notice is taped to the fridge. your mom pretends she didn't see you read it.  
\* \*choices\*: \`cover it clean\` (\`-bank\_cash\`, \`+++bond\`), \`cover with street cash\` (\`-street\_cash\`, \`+heat\`), \`ignore it\` (\`--bond\`).

\* \*\*\`fam\_aunty\_gossip\`\*\* (\*\`aunty\_grandma\`\*)  
\* \*copy\*: \`{relative\_role}\` already knows what happened three blocks over before you even take your shoes off.  
\* \*choices\*: \`listen & eat\` (\`-stress\`, rumor reveal), \`deflect\` (\`-bond\`), \`ask for old-head advice\` (\`+clout\` in hood).

\* \*\*\`fam\_sibling\_pull\`\*\* (\*\`older\_sibling\_only\`\*)  
\* \*copy\*: \`{sibling\_name}\` asks you to hold a bag for twenty minutes while they handle something.  
\* \*choices\*: \`hold it\` (\`+bond\`, \`+heat\`), \`refuse\` (\`-bond\`, \`grudge: tension\`), \`take it & flip\` (\`+cash\`, huge \`sibling\` grudge).

\* \*\*\`fam\_giant\_house\_clash\`\*\* (\*\`giant\_household\`\*)  
\* \*copy\*: six people, one bathroom, and \`{relative\_role}\` just wore your clean shirt to a funeral.  
\* \*choices\*: \`let it slide\` (\`+stress\`), \`argue\` (\`-bond\`), \`throw hands\` (household \`love\_bond\` drops across everyone).

\* \*\*\`fam\_foster\_file\`\*\* (\*\`adopted\_foster\`\*)  
\* \*copy\*: a sealed envelope from the state shows up with a partial last name you never heard.  
\* \*choices\*: \`open it alone\` (\`+stress\`), \`pay clinic dna test\` (unlocks \`heritage\` \+ 15% secret kin spawn), \`burn it\` (\`-stress\`).

\---

\#\# 6\. getting-out, career & real estate events

\* \*\*\`legit\_promotion\_offer\`\*\*: clean paycheck bump at \`{job}\`, but requires dropping weekend corner runs or risking termination.  
\* \*\*\`prop\_tenant\_short\`\*\*: a duplex tenant in \`{zone}\` is two months behind. \`evict\` (\`+stress\`, empty tile), \`work out a plan\` (\`-rent\`), \`send crew to collect\` (\`+heat\`, \`grudge: beef\`).  
\* \*\*\`front\_audit\_ scare\`\*\*: an accountant flags mismatched deposits from your laundromat/barbershop front. \`hire fixer\` (\`-bank\_cash\`), \`shut down front\` (lose passive income), \`cook books\` (\`+heat\`).  
\* \*\*\`suburb\_hoa\_notice\`\*\*: moving out of the hood brings quieter streets—and complaints about your loud homies parking on the grass.

\---

\#\# 7\. barber, clinic & lifestyle events

\* \*\*\`barber\_botched\_lineup\`\*\*: rush-hour chair mistake. \`demand refund\` (minor argument), \`eat the L & wear a hat\` (\`-fresh\`), \`restart bald\` (resets hair \+ \`fresh\` spike if \`clout\` high).  
\* \*\*\`clinic\_dna\_twist\`\*\*: after paying for a dna test, logs exact heritage mix and occasionally spawns a \`half\_sibling\` or \`bio\_parent\` npc on another tile.  
\* \*\*\`food\_late\_night\_plate\`\*\*: cheap diner or corner plate heals \`food\` and trims \`stress\`, with a small \`hp\` gamble if \`economy\_index\` is in the gutter.

\---

\#\# 8\. quick wiring tip for ai studio

keep a single \`resolveEventChoice(state, event, choice)\` function that:

1\. applies \`stats\`, \`money\`, \`heat\`, and \`property\` deltas,  
2\. calls \`applyNemesisHook()\` if \`nemesis\_hook\` is set,  
3\. appends a timestamped log line to \`state.feed\` (including the exact deltas),  
4\. triggers \`triggerDeathScreen()\` if \`player.stats.hp \<= 0\`.