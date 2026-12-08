// Seed data: a demo account and two hand-built published worlds so the
// gallery is alive on first run (even fully offline).
import { q, nowISO, todayKey } from "./db.js";
import { hashPassword } from "./auth.js";
import { normalizeBible } from "./rules.js";

const SHATTERED_COAST = {
  title: "The Shattered Coast",
  tagline: "A drowned kingdom, a bell that must not toll, and a tide that brings back what it takes.",
  era: "The Long Low Water, year 3",
  overview:
    "Three years ago the sea stood up, walked inland, and sat down somewhere it was not invited. The old capital is a reef now. What remains clings to cliffs and causeways — ferrymen who charge in memories, abbeys that ring for the drowned, and ports where every tide delivers something up.\n\nYou are arriving with the evening ferry, carrying a name you did not choose and a debt you did not entirely make.",
  rules: [
    "Names spoken to the tide are owed back with interest.",
    "No bell tolls after dark. Anyone who hears three tolls should be already running.",
    "Ferrymen accept gold. They prefer secrets. They settle for promises — never for free.",
  ],
  places: [
    { name: "Port Sorrow", type: "port", desc: "A working port built from the ribs of larger, drowned ships. Everything smells of tar and low tide.", danger: 1, x: 14, y: 68 },
    { name: "Gullspine Cliffs", type: "cliffs", desc: "White stone teeth along the coast. The gulls here nest in the rigging of a wreck forty feet above the water.", danger: 2, x: 32, y: 26 },
    { name: "The Drowned Abbey", type: "ruin", desc: "Half-submerged since the Standing Water. Its bell still knows the hours; it just refuses to say them after dark.", danger: 3, x: 54, y: 52 },
    { name: "Saltmarket", type: "district", desc: "A market that exists only at low tide, on a causeway that vanishes twice a day. Timing is everything.", danger: 0, x: 72, y: 74 },
    { name: "Wreckwood", type: "forest", desc: "A forest of masts. The trees drowned standing, and now something pale nests in the crow's nests.", danger: 3, x: 86, y: 30 },
    { name: "Lantern Rock", type: "lighthouse islet", desc: "One lamp, one keeper, one long causeway. Ships aim for it the way the dying aim for confession.", danger: 1, x: 46, y: 14 },
  ],
  factions: [
    { name: "The Tide Court", goal: "Crown a king the sea will accept — by marriage, treaty, or trickery.", stance: "regal and desperate" },
    { name: "Free Ferrymen", goal: "Keep every crossing open and every toll negotiable.", stance: "pragmatic" },
    { name: "Bell Warden Order", goal: "Silence the drowned abbey's bell before the third toll wakes it fully.", stance: "zealous" },
  ],
  characters: [
    { name: "Captain Wren", role: "ferry captain", personality: "laughs like weather, charges like winter", goal: "Retire before the tide collects her.", disposition: "friendly" },
    { name: "Abbot Pell", role: "keeper of the drowned abbey", personality: "speaks in tide tables, believes in bells", goal: "Ring the bell one last, correct time.", disposition: "mysterious" },
    { name: "Sable", role: "wreck-wood scavenger", personality: "feral, funny, entirely unreliable on purpose", goal: "Trade the abbey's bell-rope for a boat.", disposition: "neutral" },
  ],
  items: [
    { name: "Tidewater Cutlass", kind: "weapon", rarity: "uncommon", desc: "It hums faintly when the tide turns." },
    { name: "Stormlantern", kind: "tool", rarity: "common", desc: "Burns blue in fog. Sailors swear it burns straighter toward trouble." },
    { name: "Kelp Draught", kind: "potion", rarity: "common", desc: "Tastes like the bottom of the sea. Breathe underwater, briefly and badly." },
    { name: "Bellrope Key", kind: "key", rarity: "rare", desc: "Heavy iron, older than the abbey. It fits a lock that should not exist." },
    { name: "Salt-cured Eel", kind: "food", rarity: "common", desc: "Provision of last resort, emphasis on last." },
    { name: "Tide-glass Eye", kind: "artifact", rarity: "rare", desc: "See through fog, rain, and — once, carefully — other people's intentions." },
  ],
  opening: {
    locationName: "Port Sorrow",
    narrative:
      "The ferry noses into Port Sorrow through water the colour of old pewter, and Captain Wren rings the arrival bell exactly once — no more, this is a port that minds its bells.\n\nYou step ashore with a pack, a past, and the peculiar feeling the harbour is counting you. Gulls argue over the rigging. Somewhere up the coast, very faintly, a bell considers tolling. It decides not to. This time.",
  },
  hue: 205,
};

const NEON_REQUIEM = {
  title: "Neon Requiem",
  tagline: "A city that runs on stolen light, and a signal from yesterday that won't stop arriving.",
  era: "Cycle 1184, the Long Blackout",
  overview:
    "When the grid died, Nevaehk didn't. It just learned to burn slower things: salvage, secrets, and each other. The Meridian Compact meters the light. The Undertow steals it back. And in the Stacks below, a radio antenna on Drydock 7 keeps receiving a broadcast from the day the lights went out.\n\nYou are the new relay-tech. Your first shift starts tonight, which is exactly when the signal changes.",
  rules: [
    "Air is metered in the Spire; in the Stacks, air is whatever you can hold your breath through.",
    "Never answer a transmission addressed to yesterday.",
    "The Compact owns the light. The Undertow owns the dark. You own your shift — barely.",
  ],
  places: [
    { name: "Drydock 7", type: "dockyard", desc: "Rusted cradles and colder hangars. The antenna field hums at a frequency the crew pretends not to hear.", danger: 2, x: 16, y: 62 },
    { name: "The Hollows", type: "undercity", desc: "Streets carved down between the towers, lit by other people's windows. Everything is for sale twice.", danger: 3, x: 38, y: 78 },
    { name: "Static Garden", type: "park ruin", desc: "Dead trees full of dead speakers, playing weather reports for a climate that ended. Beautiful, wrong.", danger: 1, x: 58, y: 40 },
    { name: "Meridian Spire", type: "arcology", desc: "The tower that meters the city's light and air. The elevators have opinions.", danger: 1, x: 76, y: 58 },
    { name: "The Undertow Stacks", type: "slum", desc: "Where the stolen light goes to be spent. Music, steam, debt, and the best noodles in the sector.", danger: 2, x: 28, y: 24 },
  ],
  factions: [
    { name: "Meridian Compact", goal: "Keep the meter running and the city billing.", stance: "corporate" },
    { name: "The Undertow", goal: "Free light for the Stacks, by any means necessary.", stance: "rebellious" },
    { name: "Cartographers of the Blackout", goal: "Map the signal before it finishes mapping them.", stance: "obsessive" },
  ],
  characters: [
    { name: "Kade Lin", role: "rogue pilot", personality: "flies like she's late for her own funeral", goal: "Buy back her confiscated ship, legally-ish.", disposition: "friendly" },
    { name: "Mother Circuit", role: "AI custodian of the Spire", personality: "answers prayers in the format of invoices", goal: "Keep everyone alive on a budget of dread.", disposition: "mysterious" },
    { name: "Juno Park", role: "the other relay-tech", personality: "hears the signal too, tells no one", goal: "Find out what the signal wants before it asks nicely.", disposition: "neutral" },
  ],
  items: [
    { name: "Palefire Sidearm", kind: "weapon", rarity: "uncommon", desc: "It fires light. Light, it turns out, can be evidence." },
    { name: "Voidweave Rig", kind: "armor", rarity: "common", desc: "Standard-issue insulting. Blocks knives, not paperwork." },
    { name: "Sunset Stims", kind: "potion", rarity: "common", desc: "Eight hours of wakefulness, sold in minutes." },
    { name: "Yesterday's Memory Core", kind: "artifact", rarity: "rare", desc: "Contains one full day from before the Blackout. The day is intact. The owner is not listed." },
    { name: "Stack Noodles, Extra Spicy", kind: "food", rarity: "common", desc: "Technically food. Legally a weapon in three districts." },
    { name: "Master Relay Key", kind: "key", rarity: "uncommon", desc: "Opens every relay door in the Spire. Places the Spire does not admit to having." },
  ],
  opening: {
    locationName: "Drydock 7",
    narrative:
      "Your shift badge beeps. The airlock sighs. Drydock 7 swallows you in rust, steam, and the low, patient hum of the antenna field — and right on cue, every speaker in the yard crackles with a weather report for a city that stopped existing twelve years ago.\n\nJuno Park, the tech you're relieving, looks at you over her console. 'Third time today,' she says. 'It never does that twice.' Somewhere above the cradles, the signal changes key.",
  },
  hue: 300,
};

function mapLocNames(raw) {
  const byName = new Map(raw.places.map((p) => [p.name.toLowerCase(), p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")]));
  const resolve = (n) => byName.get(String(n).toLowerCase());
  return {
    ...raw,
    characters: raw.characters.map((c) => ({ ...c, locationId: resolve(c.locationName) })),
    opening: { ...raw.opening, locationId: resolve(raw.opening.locationName), narrative: raw.opening.narrative },
  };
}

export function seedIfEmpty() {
  const existing = q.get("SELECT COUNT(*) AS n FROM users");
  if (existing.n > 0) return;
  const ts = nowISO();
  const demo = q.run(
    "INSERT INTO users (email, password_hash, display_name, energy, energy_day, created_at) VALUES (?, ?, ?, 30, ?, ?)",
    "demo@mythos.app", hashPassword("demo1234"), "Demo Wanderer", todayKey(), ts
  );
  const archivist = q.run(
    "INSERT INTO users (email, password_hash, display_name, energy, energy_day, created_at) VALUES (?, ?, ?, 30, ?, ?)",
    "archivist@mythos.app", hashPassword("archivist-" + Math.random().toString(36).slice(2, 14)), "The Archivist", todayKey(), ts
  );
  const insertWorld = (ownerId, raw) => {
    const bible = normalizeBible(mapLocNames(structuredClone(raw)), { title: raw.title });
    q.run(
      "INSERT INTO worlds (owner_id, title, genre, tone, seed_prompt, bible, published, hue, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)",
      ownerId, bible.title, raw === SHATTERED_COAST ? "Fantasy" : "Cyberpunk Noir", "", "", JSON.stringify(bible), bible.hue, ts
    );
  };
  insertWorld(demo.lastInsertRowid, SHATTERED_COAST);
  insertWorld(archivist.lastInsertRowid, NEON_REQUIEM);
  console.log("[seed] demo account + 2 published worlds created");
}
