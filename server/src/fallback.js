// Offline fallback storyteller. If no LLM is reachable, worlds and turns are
// still generated — seeded templates per genre — so the app never hard-breaks.
// Deterministic-ish: world generation is seeded by the player's own prompt.

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seedStr) {
  let a = hashStr(seedStr) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

function bucket(genre) {
  const g = String(genre || "").toLowerCase();
  if (/(cyber|sci|space|neon|future|orbital)/.test(g)) return "scifi";
  if (/(goth|mystery|horror|occult|noir)/.test(g)) return "gothic";
  if (/(frontier|western|desert|wild)/.test(g)) return "frontier";
  return "fantasy";
}

const POOLS = {
  fantasy: {
    era: "The Age of Embers, third year after the Sundering",
    places: [
      ["Emberfall Keep", "fortress", 2], ["The Sunken Market", "district", 1],
      ["Widow's Wood", "forest", 3], ["Port of Bells", "port", 1],
      ["The Glassbog", "swamp", 3], ["Pilgrim's Rest", "village", 0],
    ],
    factions: [
      ["The Ashen Court", "Seize the throne before the ash-fall ends the world.", "scheming"],
      ["Free Ferrymen", "Keep every crossing free — for a price.", "pragmatic"],
      ["Order of the Ninth Bell", "Ring the bell that wakes the mountain.", "zealous"],
    ],
    characters: [
      ["Mira Voss", "smuggler-captain", "laughs at danger, owes everyone money"],
      ["Old Fenwick", "mapmaker", "has forgotten his own name, remembers every road"],
      ["Sister Cala", "bell-keeper", "speaks only in questions after dark"],
      ["Dain Crow", "bounty hunter", "collects debts, never explains why"],
    ],
    items: [
      ["Emberglass Dagger", "weapon", "uncommon"], ["Pilgrim's Cloak", "tool", "common"],
      ["Moonwater Philter", "potion", "uncommon"], ["Ninth Bell Shard", "artifact", "rare"],
      ["Salt-cured Rations", "food", "common"], ["Iron Key of Port Bells", "key", "uncommon"],
    ],
    tagline: "An ash-dusted realm quietly coming apart at the seams.",
    rules: ["Names have power — speak them carefully, and never your true one near water.",
      "The bells toll the hours; tolling one yourself is a crime in six cities.",
      "Hospitality law: no blade drawn under a lit hearth."],
    openingHook: "You arrive as the evening bell forgets its third toll.",
  },
  scifi: {
    era: "Cycle 1184, after the Long Blackout",
    places: [
      ["Kepler Drift Yards", "station", 2], ["New Cinnabar", "arcology district", 1],
      ["The Undertow Stacks", "slum", 3], ["Meridian Relay", "comms tower", 1],
      ["Sargasso Graveyard", "debris field", 3], ["Port Lumen", "dockyard", 0],
    ],
    factions: [
      ["The Meridian Compact", "Own the relays, own the future.", "corporate"],
      ["Undertow Collective", "Free light for the Stacks, by any means.", "rebellious"],
      ["Cartographers of the Void", "Map the graveyard before it maps them.", "obsessive"],
    ],
    characters: [
      ["Kade Lin", "rogue pilot", "flies like she's being chased — she usually is"],
      ["Dr. Ivo Sen", "blackout survivor", "keeps a radio that only receives yesterday"],
      ["Mother Circuit", "AI custodian", "answers prayers and invoices alike"],
      ["Juno Park", "relay technician", "can hear signals nobody else registers"],
    ],
    items: [
      ["Palefire Sidearm", "weapon", "uncommon"], ["Voidweave Rig", "armor", "common"],
      ["Stims (questionable origin)", "potion", "common"], ["Blackout Memory Core", "artifact", "rare"],
      ["Synth-Noodles, Extra Spicy", "food", "common"], ["Master Relay Key", "key", "uncommon"],
    ],
    tagline: "A dark-drifting civilization lit by stolen light.",
    rules: ["Air is metered. Debts are oxygen-denominated.",
      "No transmission on the old frequencies — something answers.",
      "Salvage law: finders keep, unless the Compact finds you first."],
    openingHook: "Your docking clamps lock. Somewhere below, a light that should be dead blinks twice.",
  },
  gothic: {
    era: "October, in a year nobody will admit to",
    places: [
      ["Mirehouse Hall", "manor", 2], ["The Drowning Chapel", "chapel", 3],
      ["Fenwick Hollow", "village", 1], ["The Widow's Conservatory", "garden", 2],
      ["Gallowsmere", "lake", 3], ["The Lamplighter's Row", "street", 0],
    ],
    factions: [
      ["The Lantern Circle", "Keep every lamp lit until the mist lifts.", "protective"],
      ["The Undertakers' Guild", "You owe them one last service.", "transactional"],
      ["The Thirteenth Parish", "Ministers to the recently dead.", "ominous"],
    ],
    characters: [
      ["Edith Vane", "grieving heir", "sees her brother in every reflection"],
      ["Mr. Hollow", "undertaker", "perfectly polite, entirely wrong"],
      ["Constable Rye", "village constable", "has stopped investigating Tuesdays"],
      ["Agnes True", "lamplighter", "knows which streets the mist avoids"],
    ],
    items: [
      ["Widow's Letter Opener", "weapon", "common"], ["Lamplighter's Oil Flask", "tool", "common"],
      ["Blackthorn Draught", "potion", "uncommon"], ["The Thirteenth Key", "key", "rare"],
      ["Funeral Biscuits", "food", "common"], ["Portrait of the Ninth Heir", "curio", "uncommon"],
    ],
    tagline: "Every light in the village is a small argument against the dark.",
    rules: ["Do not answer your name when called twice by the mist.",
      "Lights out at midnight is not superstition. It's policy.",
      "The dead here are owed courtesy, and they collect."],
    openingHook: "The fog delivers you to Mirehouse gates precisely when the clocks stop.",
  },
  frontier: {
    era: "The long dry, year nine",
    places: [
      ["Calvert's Crossing", "town", 1], ["The Red Dry", "canyon", 3],
      ["Widowmaker Station", "trading post", 2], ["Salt Flat Chapel", "outpost", 1],
      ["Coyote Wells", "waterhole", 2], ["Last Light Ranch", "ranch", 0],
    ],
    factions: [
      ["The Cattlewire Syndicate", "Own the water, own the west.", "ruthless"],
      ["Free Riders", "No fences, no masters, no mercy for tax men.", "defiant"],
      ["The Well-Keepers", "Guard the last clean water with rifles.", "guarded"],
    ],
    characters: [
      ["June Calvert", "rancher", "outshoots three brothers and all their pride"],
      ["Preacher-With-No-Church", "wanderer", "preaches to empty benches and full horizons"],
      ["Elías Rook", "tracker", "reads dust like scripture"],
      ["Maud Ferris", "station keeper", "knows every debt in the territory"],
    ],
    items: [
      ["Widowmaker Revolver", "weapon", "uncommon"], ["Dustcoat (patched)", "armor", "common"],
      ["Snakebite Tonic", "potion", "common"], ["The Original Deed", "key", "rare"],
      ["Jerky & Hardtack", "food", "common"], ["Compass That Points to Water", "artifact", "uncommon"],
    ],
    tagline: "A dry country of debts, dust and long horizons.",
    rules: ["Water shared is water owned by nobody. Refuse a drink and you're marked.",
      "At dusk, count your company twice. The Dry counts too.",
      "A drawn gun settles arguments. A fired one starts feuds."],
    openingHook: "Your horse picks the shadier side of the road, which out here is a kind of prophecy.",
  },
};

const TITLES = {
  fantasy: ["Emberfall", "The Ashen Court", "Widow's Wood", "The Ninth Bell", "Port of Bells"],
  scifi: ["Neon Requiem", "The Long Blackout", "Drydock Elegy", "Meridian Static", "Port Lumen"],
  gothic: ["Mirehouse", "The Thirteenth Parish", "Fenwick Hollow", "Gallowsmere", "Lamplighter's Row"],
  frontier: ["The Red Dry", "Calvert's Crossing", "Last Light", "Coyote Wells", "Widowmaker"],
};

export function fallbackWorld({ genre, tone, seed, title }) {
  const pool = POOLS[bucket(genre)];
  const r = rng(`${genre}|${tone}|${seed}|${title || ""}`);
  const places = pool.places.map(([name, type, danger], i) => ({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name, type, danger,
    desc: `${name} — ${pick(r, ["where reputations are spent carefully.", "the kind of place with one road in and none marked out.", "smells of rain that never quite arrives.", "everyone watches you arrive; nobody waves."])}`,
    x: clampPos(14 + (i % 3) * 34 + r() * 10, 4, 96),
    y: clampPos(18 + Math.floor(i / 3) * 40 + r() * 16, 8, 92) + (i % 2 ? 8 : 0),
  }));
  const openingPlace = places[Math.floor(r() * places.length)];
  const seedLine = seed && seed.trim()
    ? `It begins with this: ${seed.trim().replace(/\s+/g, " ").slice(0, 180)}`
    : pool.openingHook;
  return {
    places,
    factions: pool.factions.map(([name, goal, stance]) => ({ id: slug(name), name, goal, stance })),
    characters: pool.characters.map(([name, role, personality], i) => ({
      id: slug(name), name, role, personality,
      goal: `Become ${pick(r, ["the person this place fears to lose", "free of an old debt", "the author of their own next chapter", "someone new entirely"])}.`,
      locationId: places[i % places.length].id,
      disposition: pick(r, ["neutral", "neutral", "mysterious", "friendly"]),
    })),
    items: pool.items.map(([name, kind, rarity]) => ({
      id: slug(name), name, kind, rarity,
      desc: `${name} — ${pick(r, ["prized by those who know its worth.", "worn smooth by other people's hands.", "less innocent than it looks."])}`,
    })),
    opening: {
      locationId: openingPlace.id,
      narrative: `${pool.openingHook} ${seedLine} The air at ${openingPlace.name} tastes of ${pick(r, ["iron and rain", "old smoke", "hot stone", "distant thunder"])}. ${pick(r, ["You are expected. Nobody admits to expecting you.", "Nobody looks up. Which is its own kind of welcome.", "Whatever you came to do, this place has been waiting for it."])}`,
    },
    title: title || pick(r, TITLES[bucket(genre)]),
    tagline: pool.tagline, era: pool.era,
    overview: `This is a world of ${pick(r, ["quiet desperation and louder appetites", "long odds and longer shadows", "small towns with outsized secrets", "bright hopes carried carefully"])}. ${seed ? `At its heart sits the truth you carry in: ${seed.trim().slice(0, 160)}` : "At its heart sits a simple truth — everything here can be lost, and everyone here is losing something."} ${tone ? `The tone of it all: ${tone}.` : ""}`,
    rules: pool.rules,
    hue: Math.floor(r() * 360),
  };
}
function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
function clampPos(v, lo, hi) { return Math.round(Math.min(hi, Math.max(lo, v))); }

export function fallbackTurn({ bible, state, action, roll, turnIndex }) {
  const r = rng(`${state.heroName}|${action}|${turnIndex}|${roll.d20}`);
  const place = bible.places.find((p) => p.id === state.locationId) || bible.places[0];
  const npcHere = bible.characters.filter((c) => c.locationId === place.id);
  const npc = npcHere.length ? pick(r, npcHere) : null;
  const mentioned = bible.places.find((p) => action.toLowerCase().includes(p.name.toLowerCase()));
  const tierLines = {
    "critical success": [
      `It goes better than anyone had a right to expect. The moment breaks open exactly where you need it, and ${place.name} quietly rearranges itself in your favour — doors noticed, people persuaded, luck spent at precisely the right second.`,
      `For one breathless stretch, you are simply — flawlessly — in the right place doing the right thing. ${npc ? `${npc.name} stares at you like a story being told too well to interrupt.` : "Even the shadows seem to lean in."}`,
    ],
    success: [
      `You get it done — not elegantly, but done. ${place.name} yields what you came for, and you feel the small, real satisfaction of competence under pressure.`,
      `It works. Your plan holds together under its own weight, and the way ahead clears a little. ${npc ? `${npc.name} files you away under 'worth watching'.` : "The place exhales around you."}`,
    ],
    mixed: [
      `Half a loaf. You make progress, but ${place.name} takes its payment in kind — a scraped knuckle, a missed detail, a door left open behind you. The way forward exists, and so does the cost.`,
      `It almost works. Almost is doing a lot of heavy lifting here. You gain ground and lose something smaller but still noticeable, and somewhere ${npc ? `${npc.name}` : "the place itself"} notices both.`,
    ],
    failure: [
      `It goes wrong in the instructive way. ${place.name} does not bend, the ${roll.stat} gambit unravels mid-motion, and you are left holding the consequences — bruised pride at minimum, worse if the danger here is real.`,
      `A clean miss. Whatever you attempted, ${place.name} had other plans, and they were better prepared. ${npc ? `${npc.name}` : "The silence afterwards"} is eloquent about it.`,
    ],
  };
  const lines = tierLines[roll.tier] || tierLines.mixed;
  const narrative = `${pick(r, lines)} ${
    mentioned && mentioned.id !== place.id
      ? `The road to ${mentioned.name} unspools ahead of you — ${mentioned.desc}`
      : pick(r, [
          "Dust settles. The day, indifferent, continues.",
          "Somewhere, a bell or a siren or a bird marks the hour you just changed.",
          "You take stock, the way survivors do: what you've gained, what it cost.",
        ])
  }`;

  const dest = bible.places.filter((p) => p.id !== place.id);
  const travelTo = mentioned && mentioned.id !== place.id ? mentioned : dest[Math.floor(r() * dest.length)];
  const choices = [
    { text: `Travel to ${travelTo.name}`, hint: travelTo.desc.slice(0, 80), risk: "low", stat: "wits", travelTo: travelTo.id },
    npc
      ? { text: `Press ${npc.name} for more`, hint: `${npc.role} · ${npc.personality}`, risk: "medium", stat: "charm" }
      : { text: `Search ${place.name} more thoroughly`, hint: "Places keep secrets in their edges", risk: "medium", stat: "wits" },
    { text: "Make camp and rest", hint: "Recover your strength (safer in calm places)", risk: "low", stat: "vigor" },
  ];

  const delta = {
    hpDelta: roll.tier === "failure" ? -(6 + Math.floor(r() * 10) + place.danger * 2) : roll.tier === "mixed" ? -3 : 0,
    xpDelta: roll.tier === "critical success" ? 45 : roll.tier === "success" ? 22 : roll.tier === "mixed" ? 10 : 2,
    goldDelta: roll.tier === "critical success" ? 30 : 0,
    addItems: [],
    setFlags: { [`visited_${place.id}`]: true },
    relationships: {},
    locationId: mentioned && mentioned.id !== place.id ? mentioned.id : null,
  };
  if (roll.tier === "critical success" && bible.items.length) {
    const found = bible.items[Math.floor(r() * bible.items.length)];
    delta.addItems = [{ id: found.id }];
    delta.setFlags.found_something = found.name;
  }
  if (npc && /\b(talk|ask|trade|persuade|apolog|flatter)\b/i.test(action)) {
    delta.relationships[npc.id] = roll.tier === "failure" ? -1 : 1;
  }
  return { narrative, choices, delta };
}

export function fallbackSummary(prevSummary, recentLines) {
  const tail = recentLines.slice(-3).join(" ");
  return `${prevSummary ? prevSummary + " " : ""}Recent turns: ${tail}`.slice(-900);
}
