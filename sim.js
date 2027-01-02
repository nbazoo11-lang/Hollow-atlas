// Hollow Atlas - rules and simulation. No drawing in here, so it also runs in Node for balance tests.
const R = Math.random, rnd = (a, b) => a + R() * (b - a), ri = (a, b) => Math.floor(rnd(a, b + 1)),
  pick = a => a[Math.floor(R() * a.length)], clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
let UID = Math.floor(Date.now() / 1000) * 1000;
const uid = () => ++UID;
function weighted(list) { let s = 0; for (const e of list) s += e[1]; let r = R() * s; for (const e of list) if ((r -= e[1]) <= 0) return e[0]; return list[0][0]; }

/* ---------- data: edit these tables to change the game ---------- */
const RARITY = [
  { name: 'Common', max: 0 },
  { name: 'Magic', max: 2 },
  { name: 'Rare', max: 6 },
  // Legendary goes here later: fixed items with special effects.
];
// A class is only a starting point: base numbers, base attributes and where it begins on the shared skill tree.
// What a hero does in a fight comes from the weapon in hand (KITS), so any class can grow into any build.
// Every hero is the same at the start. Only gear, level and the skill tree set them apart.
const HERO = { str: 10, dex: 10, int: 10, life: 88, lifeL: 11, move: 5.5, armour: 10 };
const CLASSES = { // the eight places a hero can begin on the tree
  shambles: { name: 'The Shambles', role: 'Warrior', d: 'Physical damage, leech and brute force.' }, bastion: { name: 'The Bastion', role: 'Defender', d: 'Life, armour, blocking and keeping monsters off friends.' },
  choir: { name: 'The Choir', role: 'Support', d: 'Healing, and bonuses the whole group shares.' }, kiln: { name: 'The Kiln', role: 'Fire mage', d: 'Spells, fire and burning.' }, squall: { name: 'The Squall', role: 'Storm mage', d: 'Lightning, cold, mana and ward.' },
  veil: { name: 'The Veil', role: 'Rogue', d: 'Critical strikes, evasion, poison and chaos.' }, chase: { name: 'The Chase', role: 'Archer', d: 'Attack speed, projectiles and plunder.' }, crossroads: { name: 'The Crossroads', role: 'All-rounder', d: 'A bit of everything, and paths in every direction.' },
};
const LOOKOF = { shambles: 'warrior', bastion: 'knight', choir: 'wanderer', kiln: 'mage', squall: 'storm', veil: 'rogue', chase: 'archer', crossroads: 'monk' };
// Every weapon has the same basic attack: a swing for melee weapons, a single shot for the rest. Anything fancier comes from skill gems.
// ai: melee or shot. at: attributes it asks for. th: two-handed. cast: uses cast speed and spell damage.
// sec: seconds between attacks. crit: base critical chance. dps: how much damage a second its base is worth. sp: how far single hits stray from the average.
// Light weapons are quick, precise and weak per hit, heavy ones the opposite. One-handed weapons can be paired.
const KITS = {
  dagger: { ai: 'melee', at: 'di', range: 2.1, sec: .6, crit: 8.5, dps: 1.46, sp: .35, el: 'phys' },
  rapier: { ai: 'melee', at: 'd', range: 2.4, sec: .72, crit: 7.5, dps: 1.47, sp: .25, el: 'phys' },
  sword: { ai: 'melee', at: 'sd', range: 2.3, sec: .9, crit: 6, dps: 1.5, sp: .28, el: 'phys' },
  axe: { ai: 'melee', at: 's', range: 2.3, sec: 1.05, crit: 5.5, dps: 1.56, sp: .4, el: 'phys' },
  mace: { ai: 'melee', at: 's', range: 2.3, sec: 1.15, crit: 5, dps: 1.52, sp: .2, el: 'phys' },
  spear: { ai: 'melee', at: 'sd', th: 1, range: 3, sec: 1.15, crit: 6.5, dps: 2.05, sp: .3, el: 'phys' },
  greatsword: { ai: 'melee', at: 'sd', th: 1, range: 2.8, sec: 1.4, crit: 5, dps: 2.18, sp: .3, el: 'phys' },
  greataxe: { ai: 'melee', at: 's', th: 1, range: 2.6, sec: 1.6, crit: 4.5, dps: 2.28, sp: .45, el: 'phys' },
  hammer: { ai: 'melee', at: 's', th: 1, range: 2.6, sec: 1.8, crit: 4, dps: 2.35, sp: .2, el: 'phys' },
  bow: { ai: 'shot', at: 'd', th: 1, range: 10.5, sec: .95, crit: 6, dps: 1.75, sp: .35, el: 'phys' },
  wand: { ai: 'shot', at: 'i', cast: 1, range: 8.5, sec: .8, crit: 7, dps: 1.35, sp: .3, el: 'phys' },
  sceptre: { ai: 'melee', at: 'si', cast: 1, range: 2.3, sec: 1, crit: 5.5, dps: 1.45, sp: .25, el: 'phys' },
  staff: { ai: 'melee', at: 'i', th: 1, cast: 1, range: 3, sec: 1.25, crit: 6, dps: 1.9, sp: .3, el: 'phys' },
};
const PAIR = 1.2; // two weapons strike in turn, this much faster
/* Skill gems. kind: strike (any melee weapon), spell (any weapon) or arrow (bows only).
   Spells ignore the weapon: base sets their damage, which grows with the hero's level, and increases to spell damage, to its element and to all damage count. Weapon and physical damage do not. aps and range are their own.
   conv: share of physical damage turned into el. hit: the blow itself. n and extra: what flies off a successful hit, and how hard each lands.
   eff: rough worth of the whole skill against one monster, only used for the number on the hero sheet. */
const GEMS = {
  molten: { kind: 'strike', n: 'Molten strike', el: 'fire', conv: .6, hit: 1.1, n2: 3, extra: .5, eff: 1.55, d: 'A melee hit that throws molten balls out of whatever it strikes. Each one bursts where it lands.' },
  lightning: { kind: 'strike', n: 'Lightning strike', el: 'lightning', conv: .5, hit: 1.15, n2: 3, extra: .45, eff: 1.35, d: 'A melee hit that sends lightning bolts out of the far side of the target, piercing everything behind it.' },
  glacial: { kind: 'strike', n: 'Glacial hammer', el: 'cold', conv: .5, hit: 3, freeze: 40, spd: .5, wind: .42, slam: 1.7, grow: .03, extra: .8, cost: 1.6, eff: 3.5, d: 'A slow, crushing blow. The hero winds up, then slams down in an explosion of ice that hits everything around the target and can freeze it solid.' },
  fireball: { kind: 'spell', n: 'Fireball', el: 'fire', base: 2.75, hit: 1, aps: .62, range: 9, boom: 2.5, big: 1, ign: 15, cost: 1.6, eff: 1.35, d: 'A great slow ball of fire. Where it lands it goes off in a huge explosion that breaks walls and hits everything around it.' },
  frostbolt: { kind: 'spell', n: 'Frost bolt', el: 'cold', base: 2.4, hit: 1, aps: 1.2, range: 9.5, crit: 8, cmul: 50, freeze: 20, eff: 1, d: 'A frozen lance that hits one target hard, with a high chance to land a critical strike.' },
  arc: { kind: 'spell', n: 'Arc', el: 'lightning', base: 1.5, hit: 1, aps: 1.2, range: 8.5, jumps: 4, keep: .9, eff: 1.25, d: 'Lightning that strikes at once and jumps from monster to monster.' },
  lightarrow: { kind: 'arrow', n: 'Lightning arrow', el: 'lightning', conv: 1, hit: 1.1, pierce: 3, boom: 1.9, extra: .3, eff: 1.3, d: 'An arrow of lightning that pierces monsters and bursts around each one it hits.' },
  burnarrow: { kind: 'arrow', n: 'Burning arrow', el: 'fire', conv: 1, hit: .8, pool: 1.8, burn: .95, last: 4, ign: 25, eff: 1.55, d: 'A flaming arrow that sets the ground alight where it strikes. The hit is light: most of the damage is in the fire it leaves behind.' },
  iceshot: { kind: 'arrow', n: 'Ice shot', el: 'cold', conv: 1, hit: 1.2, cone: 4.5, extra: .55, freeze: 15, slow: 2.5, eff: 1.25, d: 'An arrow of ice that blasts a cone of cold out of the back of its target.' },
  discipline: { kind: 'aid', n: 'Discipline', el: 'cold', role: 'support', cd: 10, pct: .35, cap: .9, r: 10, d: 'A burst of light that shields the whole group. The shield soaks up damage and fades within seconds.' },
  bulwark: { kind: 'aid', n: 'Bulwark', el: 'cold', role: 'tank', cd: 16, last: 6, pct: .25, cap: .45, arm: .8, d: 'Small blue shields spin around the caster, blocking many of the blows that land.' },
  enrage: { kind: 'aid', n: 'Enrage', el: 'fire', role: 'dps', cd: 14, last: 5, pct: .3, cap: .6, d: 'The caster glows red with fury, attacking and casting much faster for a short time.' },
};
const isAid = k => GEMS[k].kind === 'aid', AIDSLOT = 2, secondGem = h => h.links && h.links[AIDSLOT] && h.links[AIDSLOT][0] || null, aidGem = h => { const g = secondGem(h); return g && isAid(g.gem) ? g : null; };
const BUSY = .85; // a spell keeps its caster busy for this share of its cooldown. With one spell that changes nothing; with two, the second fills the wait
// Which of the five skills a player can use: the main one, and the first with four sockets once the second quest is done. Buff skills only fit there; attacks and spells fit in either
const slotOpen = i => i === 0 || i === AIDSLOT && questState('roles') === 'claimed';
const aidPct = (it, buffs = 1) => Math.min(GEMS[it.gem].cap, GEMS[it.gem].pct * (1 + (gemPower(it) - 1) * .4) * buffs);
// Gems drop in four rarities and grow from level 1 to 20 while a hero uses them. A better rarity is the same skill with better numbers:
// it starts a little stronger (GEMDMG) and gains more with every level (GEMLV). Rare and epic hardly ever drop: see GEMDROP
const GEMR = ['Common', 'Uncommon', 'Rare', 'Epic'], GEMDMG = [1, 1.03, 1.06, 1.1], GEMLV = [.08, .09, .1, .12], GEMMAX = 20, GEMXP = [1, 1.75, 3, 5], GEMQ = .7, GEMDROP = [[0, 74.934], [1, 25], [2, .06 / GEMQ], [3, .006 / GEMQ]]; // GEMQ thins out common and magic gems only: rare and epic drop as often as before
const gemLvMul = (l, r = 0) => 1 + GEMLV[r] * (clamp(l || 1, 1, GEMMAX) - 1), gemPower = it => GEMDMG[it.r || 0] * gemLvMul(it.lvl, it.r || 0);
// A gem worn from the start is level 10 when its hero is about 42 and level 20 when they are about 88
const gemHeroLv = g => 1 + (g - 1) * 4.6, gemLevelFor = heroLv => clamp(Math.floor((heroLv - 1) / 4.6) + 1, 1, GEMMAX);
// A better gem is slower to level, by GEMXP. The schedule above is for a common one
const gemNeed = (g, r = 0) => { let s = 0; const a = gemHeroLv(g), b = gemHeroLv(g + 1); for (let l = Math.floor(a); l < b; l++) s += xpNeed(l) * (Math.min(b, l + 1) - Math.max(a, l)); return Math.round(s * GEMXP[r]); };
function gemXp(h, x) { for (const it of [mainGem(h), secondGem(h)]) gemXp1(h, it, x); }
function gemXp1(h, it, x) { if (!it || it.lvl >= GEMMAX) return; it.xp = (it.xp || 0) + x; let up = 0; while (it.lvl < GEMMAX && it.xp >= gemNeed(it.lvl, it.r)) { it.xp -= gemNeed(it.lvl, it.r); it.lvl++; up++; } if (it.lvl >= GEMMAX) it.xp = 0; if (up) HOOK.gemLevel(h, it); }
const LINKS = [6, 6, 4, 4, 4]; // five skills: two with six sockets, three with four. Support gems for the small sockets come later
const isMelee = K => K.ai === 'melee';
const gemWorks = (g, K, h) => g.kind === 'spell' || (g.kind === 'arrow' ? !!h.gear.weapon && h.gear.weapon.wt === 'bow' : isMelee(K));
const mainGem = h => h.links && h.links[0] && h.links[0][0] || null, gemCost = h => +(3 + h.lvl * .05).toFixed(1);
const makeGem = (k, r = 0) => ({ id: uid(), slot: 'gem', gem: k, tab: 'gems', lvl: 1, xp: 0, r, aff: [], q: 0, roll: 1, ic: 0 });
const QUESTS = { first: { n: 'First steps', d: 'Clear any map.', done: () => G.best >= 1, reward: Object.keys(GEMS).filter(k => !isAid(k)) },
  roles: { n: 'Better together', d: 'Recruit a second hero, give two heroes a role, and clear a map together.', done: () => G.heroes.length > 1 && !!G.rolesRun, reward: ['discipline', 'bulwark', 'enrage'] } };
const questState = k => G.quests && G.quests[k] ? 'claimed' : QUESTS[k].done() ? 'ready' : 'open';
function claimQuest(k, gem) { if (questState(k) !== 'ready' || !QUESTS[k].reward.includes(gem)) return null; G.quests = Object.assign({}, G.quests, { [k]: 2 }); const it = makeGem(gem); G.stash.push(it);
  const bow = i => i && i.slot === 'weapon' && i.wt === 'bow'; if (GEMS[gem].kind === 'arrow' && !G.stash.some(bow) && !G.heroes.some(h => bow(h.gear.weapon))) { const b = makeItem(1, 0, 'bow'); b.tab = 0; G.stash.push(b); it.bow = 1; } // a bow skill comes with something to shoot it with
  return it; }
function setGem(h, it, gi = it && isAid(it.gem) ? AIDSLOT : 0) { if (!slotOpen(gi) || it && (isAid(it.gem) && gi === 0 || !isAid(it.gem) && [0, AIDSLOT].some(q => q !== gi && h.links && h.links[q] && h.links[q][0] && h.links[q][0].gem === it.gem))) return false; const old = h.links && h.links[gi] && h.links[gi][0] || null; h.links = LINKS.map((n, i) => h.links && h.links[i] || Array(n).fill(null)); if (it) { const i = G.stash.indexOf(it); if (i < 0) return false; G.stash.splice(i, 1); } if (old) { old.tab = 'gems'; G.stash.push(old); } h.links[gi][0] = it || null; refresh(h); return true; }
const FIST = { ai: 'melee', at: '', range: 2, sec: .9, crit: 5, dps: 1, sp: .2, el: 'phys' };
const kitOf = h => h.gear.weapon ? KITS[h.gear.weapon.wt] : FIST;
const SLOTS = ['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots', 'ring', 'ring2', 'amulet'], SLOTN = { weapon: 'Weapon', offhand: 'Off hand', helm: 'Helmet', chest: 'Body armour', gloves: 'Gloves', boots: 'Boots', ring: 'Ring', ring2: 'Second ring', amulet: 'Amulet' };
const TYPES = [...Object.keys(KITS), 'shield', 'quiver', 'tome', 'helm', 'chest', 'gloves', 'boots', 'ring', 'amulet'];
const TYPEN = { rapier: 'Rapier', greatsword: 'Greatsword', greataxe: 'Greataxe', sword: 'Sword', axe: 'Axe', mace: 'Mace', hammer: 'Hammer', dagger: 'Dagger', spear: 'Spear', bow: 'Bow', wand: 'Wand', staff: 'Staff', sceptre: 'Sceptre', shield: 'Shield', quiver: 'Quiver', tome: 'Tome', helm: 'Helmet', chest: 'Body armour', gloves: 'Gloves', boots: 'Boots', ring: 'Ring', amulet: 'Amulet' };
const typeOf = it => it.slot === 'weapon' ? it.wt : it.slot === 'offhand' ? it.ot : it.slot;
const METALS = ['Bronze', 'Iron', 'Steel', 'Golden'];
const ARMOURN = { s: ['Rusted', 'Iron', 'Steel', 'Gilded'], d: ['Hide', 'Leather', 'Studded', 'Wyrmskin'], i: ['Linen', 'Woven', 'Silk', 'Starcloth'], sd: ['Ring', 'Scale', 'Lamellar', 'Drake'], si: ['Votive', 'Chain', 'Templar', 'Hallowed'], di: ['Wrapped', 'Shaded', 'Duskweave', 'Phantom'] };
const ARMOURT = { helm: ['helm', 'hood', 'circlet'], chest: ['plate', 'jerkin', 'robe'], gloves: ['gauntlets', 'gloves', 'wraps'], boots: ['greaves', 'boots', 'slippers'], shield: ['shield', 'buckler', 'ward'] };
const JEWN = { ring: ['Iron ring', 'Coral ring', 'Opal ring', 'Prism ring'], amulet: ['Bone charm', 'Jade amulet', 'Onyx amulet', 'Sun amulet'], quiver: ['Hide quiver', 'Hunting quiver', 'Serrated quiver', 'Royal quiver'], tome: ['Worn tome', 'Bound tome', 'Runed tome', 'Gilded tome'] };
const ATTR = { s: 'str', d: 'dex', i: 'int' }, ATTRN = { str: 'Strength', dex: 'Dexterity', int: 'Intelligence' };
const itemAt = it => it.slot === 'map' || it.slot === 'gem' ? '' : it.slot === 'weapon' ? KITS[it.wt].at : it.ot === 'quiver' ? 'd' : it.ot === 'tome' ? 'i' : it.slot === 'ring' || it.slot === 'amulet' ? '' : it.at || 's';
function reqs(it) { const a = itemAt(it), o = {}; for (const c of a) o[ATTR[c]] = Math.round(a.length > 1 ? 5 + it.lvl * .68 : 8 + it.lvl * 1.05); return o; }
/* Affixes: [kind, group, names weak to strong, text, tiers, item level tier 1 needs, weakest roll, best roll, where]
   kind: p prefix, s suffix. where: item types (or groups) with a size factor, so every type has its own tier table.
   A trailing letter on kind (s, d, i) means armour pieces only roll it when they are strength, dexterity or intelligence based. */
const GROUPS = { hit: ['sword', 'axe', 'mace', 'hammer', 'dagger', 'spear', 'bow', 'rapier', 'greatsword', 'greataxe'], cast: ['wand', 'staff', 'sceptre'], armour: ['helm', 'chest', 'gloves', 'boots'], jew: ['ring', 'amulet'], off: ['shield', 'quiver', 'tome'] }; GROUPS.wpn = [...GROUPS.hit, ...GROUPS.cast];
const AFF = {
  fphys: ['p', 'Added damage', 'Burred,Honed,Cruel', 'Adds physical damage', 7, 86, 2, 42, 'hit:2 quiver:1 gloves:.7 jew:1'],
  ffire: ['p', 'Added damage', 'Smoking,Burning,Molten', 'Adds fire damage', 7, 84, 2, 46, 'wpn:2 quiver:1 tome:1 gloves:.7 jew:1'],
  fcold: ['p', 'Added damage', 'Chilled,Frosted,Glacial', 'Adds cold damage', 7, 84, 2, 44, 'wpn:2 quiver:1 tome:1 gloves:.7 jew:1'],
  flight: ['p', 'Added damage', 'Humming,Crackling,Thundering', 'Adds lightning damage', 7, 85, 2, 52, 'wpn:2 quiver:1 tome:1 gloves:.7 jew:1'],
  fchaos: ['p', 'Added damage', 'Tainted,Blighted,Abyssal', 'Adds chaos damage', 7, 86, 2, 40, 'wpn:1.8 quiver:.9 tome:.9 gloves:.6 jew:.9'],
  sfire: ['p', 'Added spell damage', "Kindler's,Pyromancer's,Phoenix", 'Adds fire damage to spells', 7, 84, 1, 74, 'cast:2 tome:1 gloves:.5 jew:.6'],
  scold: ['p', 'Added spell damage', "Frostcaller's,Cryomancer's,Everwinter", 'Adds cold damage to spells', 7, 84, 1, 74, 'cast:2 tome:1 gloves:.5 jew:.6'],
  slight: ['p', 'Added spell damage', "Sparkcaller's,Stormcaller's,Tempest", 'Adds lightning damage to spells', 7, 84, 1, 74, 'cast:2 tome:1 gloves:.5 jew:.6'],
  ichaos: ['p', 'Increased damage', 'Murky,Profane,Voidborn', '#% increased chaos damage', 7, 85, 8, 78, 'wpn:1.4 off:.7 helm:.4 gloves:.4 jew:.8'],
  iphys: ['p', 'Increased damage', 'Heavy,Brutal,Merciless', '#% increased physical damage', 7, 86, 8, 80, 'hit:1.5 quiver:.8 gloves:.5 jew:.7'],
  ispell: ['p', 'Increased damage', "Apprentice's,Mage's,Archon's", '#% increased spell damage', 7, 86, 8, 80, 'cast:1.5 tome:1 helm:.4 jew:.7'],
  ifire: ['p', 'Increased damage', 'Ember,Searing,Infernal', '#% increased fire damage', 7, 84, 8, 80, 'wpn:1.4 off:.7 helm:.4 gloves:.4 jew:.8'],
  icold: ['p', 'Increased damage', 'Rimed,Bitter,Boreal', '#% increased cold damage', 7, 84, 8, 80, 'wpn:1.4 off:.7 helm:.4 gloves:.4 jew:.8'],
  ilight: ['p', 'Increased damage', 'Static,Arcing,Voltaic', '#% increased lightning damage', 7, 84, 8, 80, 'wpn:1.4 off:.7 helm:.4 gloves:.4 jew:.8'],
  iele: ['p', 'Increased damage', 'Tinted,Prismatic,Primordial', '#% increased elemental damage', 6, 85, 6, 56, 'wpn:1.4 quiver:.8 tome:.8 jew:.8'],
  iall: ['p', 'Increased damage', 'Fierce,Savage,Dire', '#% increased damage of every type', 5, 86, 5, 45, 'wpn:1.2 off:.6 jew:.7'],
  life: ['p', 'Life', 'Hale,Stout,Vast', '+# maximum life', 7, 86, 6, 110, 'chest:1.3 shield:1 helm:.9 gloves:.7 boots:.7 jew:.7'],
  ilife: ['p', 'Life', 'Sturdy,Hearty,Titanic', '#% increased maximum life', 4, 82, 2, 12, 'chest:1 amulet:.8 shield:.8'],
  regen: ['p', 'Life', 'Mending,Verdant,Undying', '# life regained per second', 6, 78, 1, 24, 'armour:1 shield:1 jew:.7'],
  arm: ['ps', 'Armour, evasion and ward', 'Plated,Studded,Walled', '+# armour', 7, 80, 5, 130, 'chest:1.4 shield:1.2 helm:.8 gloves:.6 boots:.6'],
  iarm: ['ps', 'Armour, evasion and ward', 'Thick,Layered,Impassable', '#% increased total armour', 5, 78, 5, 35, 'chest:1.2 shield:1 helm:.8 gloves:.7 boots:.7'],
  ev: ['pd', 'Armour, evasion and ward', 'Agile,Elusive,Phantasmal', '+# evasion', 7, 80, 5, 130, 'chest:1.4 shield:1.2 helm:.8 gloves:.6 boots:.6'],
  iev: ['pd', 'Armour, evasion and ward', "Dancer's,Acrobat's,Mirage", '#% increased total evasion', 5, 78, 5, 35, 'chest:1.2 shield:1 helm:.8 gloves:.7 boots:.7'],
  ward: ['pi', 'Armour, evasion and ward', 'Glimmering,Radiant,Resplendent', '+# ward', 7, 80, 4, 90, 'chest:1.4 shield:1.2 helm:.9 gloves:.6 boots:.6 tome:.8 amulet:.6'],
  iward: ['pi', 'Armour, evasion and ward', 'Warded,Sealed,Inviolate', '#% increased total ward', 5, 78, 5, 35, 'chest:1.2 shield:1 helm:.8 gloves:.7 boots:.7'],
  mana: ['p', 'Mana', 'Beryl,Cobalt,Sapphire', '+# maximum mana', 7, 80, 5, 90, 'cast:1.2 tome:1.2 helm:1 gloves:.6 boots:.6 jew:1'],
  move: ['p', 'Utility', 'Swift,Fleet,Wind-shod', '#% increased movement speed', 5, 80, 6, 32, 'boots:1'],
  proj: ['p', 'Utility', 'Forked,Split,Hydra', '+# projectiles or chains', 2, 78, 1, 2, 'bow:1 spear:1 wand:1 staff:1 quiver:.5'],
  str: ['s', 'Attributes', 'of the ox,of the bear,of the titan', '+# strength', 7, 82, 5, 55, 'sword:1 greatsword:1 greataxe:1 axe:1 mace:1 hammer:1 spear:1 sceptre:1 shield:1 armour:1 jew:1'],
  dex: ['s', 'Attributes', 'of the fox,of the lynx,of the falcon', '+# dexterity', 7, 82, 5, 55, 'sword:1 greatsword:1 rapier:1 dagger:1 spear:1 bow:1 quiver:1 shield:1 armour:1 jew:1'],
  int: ['s', 'Attributes', 'of the owl,of the scholar,of the oracle', '+# intelligence', 7, 82, 5, 55, 'dagger:1 wand:1 staff:1 sceptre:1 tome:1 shield:1 armour:1 jew:1'],
  attr: ['s', 'Attributes', 'of poise,of harmony,of ascension', '+# to all attributes', 6, 85, 2, 28, 'amulet:1 ring:.6'],
  aspd: ['s', 'Offence', 'of ease,of haste,of frenzy', '#% attack speed', 6, 82, 3, 26, 'hit:1 quiver:.7 gloves:.6 ring:.4'],
  cspd: ['s', 'Offence', 'of talent,of fluency,of legerdemain', '#% cast speed', 6, 82, 3, 26, 'cast:1 tome:.7 gloves:.5 jew:.5'],
  crit: ['s', 'Offence', 'of aim,of puncture,of ruin', '#% increased critical chance', 6, 83, 8, 60, 'wpn:1 quiver:.6 tome:.6 helm:.4 gloves:.5 amulet:.6'],
  cmul: ['s', 'Offence', 'of ire,of rage,of slaughter', '+#% critical damage', 6, 83, 8, 60, 'wpn:1 quiver:.7 tome:.7 gloves:.5 jew:.6'],
  dbl: ['s', 'Offence', 'of echoes,of twins,of legion', '#% chance to deal double damage', 4, 86, 2, 12, 'wpn:1 amulet:.7'],
  area: ['s', 'Offence', 'of reach,of breadth,of the expanse', '#% larger skill area', 5, 80, 4, 28, 'mace:1 hammer:1.2 axe:.8 staff:1.2 sceptre:1 tome:.6 helm:.6 amulet:.6'],
  cdr: ['s', 'Offence', 'of recall,of urgency,of the hourglass', '#% faster skill cooldowns', 5, 81, 4, 25, ''], // no cooldowns to speed up until skills exist: give it item types then
  ign: ['s', 'Ailments', 'of sparks,of kindling,of immolation', '#% chance to ignite', 5, 78, 5, 40, 'wpn:1 quiver:.6 tome:.6 gloves:.5 ring:.4'],
  bleed: ['s', 'Ailments', 'of thorns,of gashes,of butchery', '#% chance to cause bleeding', 5, 78, 5, 40, 'hit:1 quiver:.6 gloves:.5 ring:.4'],
  poison: ['s', 'Ailments', 'of toxin,of venom,of the viper', '#% chance to poison', 5, 78, 5, 40, 'dagger:1.2 rapier:1 bow:1 spear:1 sword:.8 quiver:.7 gloves:.5 ring:.4'],
  shock: ['s', 'Ailments', 'of static,of jolts,of the storm', '#% chance to shock', 5, 78, 5, 40, 'wpn:1 quiver:.6 tome:.6 gloves:.5 ring:.4'],
  freeze: ['s', 'Ailments', 'of chills,of ice,of stillness', '#% chance to chill', 5, 78, 5, 40, 'wpn:1 quiver:.6 tome:.6 gloves:.5 ring:.4'],
  fire: ['s', 'Resistance', 'of the ember,of the kiln,of the furnace', '+#% fire resistance', 7, 82, 5, 46, 'armour:1 off:1 jew:.9'],
  cold: ['s', 'Resistance', 'of the frost,of the floe,of the glacier', '+#% cold resistance', 7, 82, 5, 46, 'armour:1 off:1 jew:.9'],
  light: ['s', 'Resistance', 'of the spark,of the squall,of the tempest', '+#% lightning resistance', 7, 82, 5, 46, 'armour:1 off:1 jew:.9'],
  chaos: ['s', 'Resistance', 'of the lost,of the exile,of the abyss', '+#% chaos resistance', 6, 85, 4, 35, 'armour:1 off:1 jew:.9'],
  ares: ['s', 'Resistance', 'of balance,of the prism,of the rainbow', '+#% to fire, cold and lightning resistance', 5, 85, 3, 18, 'shield:1 jew:1'],
  block: ['s', 'Defence', 'of parrying,of the wall,of the fortress', '+#% chance to block', 6, 84, 1, 15, 'shield:1 mace:.4 sword:.4 rapier:.4'],
  less: ['s', 'Defence', 'of padding,of the bulwark,of the citadel', '#% less damage taken', 4, 86, 1, 7, 'chest:1 helm:.8 shield:1'],
  thorns: ['s', 'Defence', 'of nettles,of spines,of razors', 'Damage back to attackers', 6, 80, 2, 160, 'chest:1 shield:1.3 helm:.6'],
  leech: ['s', 'Recovery', 'of the leech,of the bat,of the lamprey', '#% of damage leeched as life', 4, 80, 1, 5, 'hit:1 gloves:.8 ring:.6'],
  loh: ['s', 'Recovery', 'of thirst,of hunger,of feasting', '+# life on hit', 5, 79, 1, 11, 'hit:1 cast:.8 gloves:.7 jew:.6'],
  lok: ['s', 'Recovery', 'of the crow,of the jackal,of the reaper', '+# life on kill', 5, 76, 1, 25, 'wpn:1 quiver:.7 gloves:.7 ring:.6'],
  mreg: ['s', 'Mana', 'of the brook,of the river,of the tide', '+# mana regained per second', 5, 78, 1, 12, 'cast:1 tome:1 helm:.7 jew:.7'],
  heal: ['s', 'Group', 'of balm,of mercy,of salvation', '#% stronger healing from every source', 6, 82, 6, 60, 'sceptre:1.3 tome:1 helm:.6 amulet:.8'],
  aDmg: ['s', 'Group', 'of the drum,of the banner,of the warlord', 'You and allies deal #% more damage', 5, 85, 1, 10, 'sceptre:1 shield:.6 amulet:.6'],
  aLess: ['s', 'Group', 'of shelter,of guardians,of the aegis', 'You and allies take #% less damage', 4, 85, 1, 6, 'shield:1 sceptre:.8 chest:.6'],
  quant: ['s', 'Magic find', 'of scraps,of spoils,of the caravan', '#% increased item quantity', 6, 86, 4, 34, 'helm:.7 gloves:.7 boots:.8 jew:1'],
  find: ['s', 'Magic find', 'of luck,of plunder,of hoards', '#% increased item rarity', 6, 84, 5, 55, 'helm:.7 gloves:.7 boots:.7 jew:1'],
  goldf: ['s', 'Plunder', 'of coppers,of coin,of the vault', '#% more gold found', 5, 75, 8, 60, 'chest:.8 gloves:1 boots:1 ring:1'],
  xpg: ['s', 'Plunder', 'of study,of insight,of the sage', '#% more experience', 4, 80, 3, 16, 'helm:1 amulet:1 tome:1'],
};
// Local affixes change the weapon they are on, before anything else you wear or learn is counted. On anything but a weapon the same affix is global.
const LOCAL = new Set(['fphys', 'ffire', 'fcold', 'flight', 'fchaos', 'iphys', 'aspd', 'crit']), isLocal = (k, ty) => LOCAL.has(k) && !!KITS[ty] && !(KITS[ty].cast && k === 'crit'); // casters' weapons lend their critical chance to spells, so there it stays global
const AFFIX = {};
for (const k in AFF) { const [kd, g, n, t, T, top, lo, hi, on] = AFF[k], a = AFFIX[k] = { p: kd[0] === 'p' ? 1 : 0, need: kd[1] || '', g, n: n.split(','), t, T, on: {} };
  for (const e of on.split(' ').filter(Boolean)) { const [w, f] = e.split(':'); for (const ty of GROUPS[w] || [w]) { let m = +f; const Kt = KITS[ty], lo1 = Kt && isLocal(k, ty); if (Kt && Kt.th && /damage/.test(g) && !lo1) m *= 1.4; if (lo1 && g === 'Added damage') m *= Kt.dps * Kt.sec * .5; /* heavy weapons roll more per hit, so added damage is worth the same on all of them */ const own = lo1 && { iphys: [20, 150], aspd: [6, 30], crit: [15, 100] }[k], lo2 = own ? own[0] : lo1 ? lo * 2.5 : lo, hi2 = own ? own[1] : hi; if (own) m = 1; const H = Math.max(1, Math.round(hi2 * m)), L = Math.min(H, Math.max(1, Math.round(lo2 * m))), n2 = Math.min(T, H - L + 1), q = Math.pow(H / L, 1 / n2), rows = []; let prev = L - 1;
    for (let i = 0; i < n2; i++) { const left = n2 - 1 - i, a0 = Math.max(prev + 1, Math.min(H - left, Math.round(L * Math.pow(q, i)))), b0 = i === n2 - 1 ? H : clamp(Math.round(L * Math.pow(q, i + 1)) - 1, a0, H - left); prev = b0; rows.unshift({ t: n2 - i, lvl: n2 === 1 ? 40 : Math.round(1 + (top - 1) * i / (n2 - 1)), lo: a0, hi: b0 }); } a.on[ty] = rows; } } }
const rowsFor = (k, type) => (type === 'map' ? MAPFIX : AFFIX)[k] && (type === 'map' ? MAPFIX : AFFIX)[k].on[type];
/* Map affixes: same shape as above without the item types. They make a map harder, and each one adds loot. */
const MAFF = { // the last number, where there is one, says how much more loot a mod is worth than usual
  mtwin: ['p', 'Twinned,Rival,Conclave', 'Additional bosses: #', 2, 68, 1, 2, 2.2], mproj: ['p', 'Splitting,Scattering,Volleying', 'Monsters fire # more projectiles', 3, 80, 1, 3], mpen: ['p', 'Piercing,Searing,Sundering', 'Monsters penetrate #% of fire, cold and lightning resistance', 5, 88, 4, 25, 1.2], mstun: ['p', 'Jarring,Concussive,Crushing', 'Monster hits have #% chance to stun', 5, 82, 4, 22],
  mign: ['p', 'Singeing,Kindling,Immolating', 'Monster hits have #% chance to ignite', 5, 80, 10, 60], mpois: ['p', 'Venomous,Toxic,Virulent', 'Monster hits have #% chance to poison', 5, 82, 10, 60], mbld: ['p', 'Barbed,Rending,Flaying', 'Monster hits have #% chance to cause bleeding', 5, 78, 10, 60], mground: ['p', 'Scorched,Smoking,Volcanic', 'Patches of burning ground in every room: #', 4, 84, 1, 4],
  mrec: ['s', 'of steadiness,of resolve,of the juggernaut', 'Monsters recover #% faster from knockback, slows and freezes', 5, 78, 20, 85, .8], mblk: ['s', 'of shields,of bulwarks,of the phalanx', 'Monsters have #% chance to block', 5, 86, 5, 30], mavoid: ['s', 'of cleansing,of purity,of the untouched', 'Monsters have #% chance to avoid ailments', 5, 76, 20, 90, .8], mcritr: ['s', 'of toughness,of fortitude,of the unbroken', 'Monsters take #% less extra damage from critical hits', 5, 80, 15, 70, .8], mregen: ['s', 'of renewal,of regrowth,of the hydra', 'Monsters regain #% of their life every second', 3, 78, 1, 3],
  hcap: ['s', 'of thin skin,of brittleness,of shattering', 'Heroes have -#% maximum resistances', 5, 90, 2, 14, 1.3], hdef: ['s', 'of rust,of corrosion,of decay', 'Heroes have #% less armour, evasion and chance to block', 5, 84, 8, 45], hsteal: ['s', 'of congealment,of dry veins,of the bloodless', 'Heroes gain #% less life from leech, hits and kills', 5, 80, 20, 90], harea: ['s', 'of confinement,of narrow halls,of the cage', 'Hero skills have #% less area', 4, 74, 8, 30, .8], hslow: ['s', 'of lethargy,of heavy limbs,of stopped clocks', 'Heroes attack, cast and recover skills #% slower', 5, 88, 5, 28], hmana: ['s', 'of fog,of silence,of the empty mind', 'Heroes regain #% less mana', 5, 78, 12, 70, .8],
  mdmg: ['p', 'Menacing,Savage,Merciless', '#% increased monster damage', 6, 86, 5, 200], mfire: ['p', 'Smouldering,Blazing,Hellforged', 'Monsters deal #% of their damage as extra fire', 6, 86, 5, 100], mcold: ['p', 'Chilling,Freezing,Polar', 'Monsters deal #% of their damage as extra cold', 6, 86, 5, 100], mlight: ['p', 'Charged,Surging,Tempestuous', 'Monsters deal #% of their damage as extra lightning', 6, 86, 5, 100], mchaos: ['p', 'Corrupted,Blighted,Abyssal', 'Monsters deal #% of their damage as extra chaos', 6, 86, 5, 90],
  mspd: ['p', 'Restless,Hasty,Frenzied', 'Monsters move and attack #% faster', 5, 85, 4, 45], mcrit: ['p', 'Deadly,Lethal,Executing', 'Monsters have #% chance to land critical hits for double damage', 5, 86, 3, 40],
  mlife: ['s', 'of vigour,of endurance,of immortals', '#% more monster life', 6, 86, 5, 200], mcount: ['s', 'of crowds,of swarms,of legions', '#% more monsters', 5, 86, 6, 80], mless: ['s', 'of hide,of scales,of adamant', 'Monsters take #% less damage', 5, 88, 5, 36], mres: ['s', 'of wards,of insulation,of nullity', 'Monsters resist #% of elemental and chaos damage', 5, 84, 8, 45], mrare: ['s', 'of nobles,of champions,of tyrants', '#% more magic and rare monsters', 5, 80, 25, 160], mboss: ['s', 'of the warlord,of the overlord,of the dread king', 'The boss has #% more life and damage', 5, 86, 8, 200], hreg: ['s', 'of thirst,of drought,of desolation', 'Heroes regain #% less life', 5, 82, 10, 70], hres: ['s', 'of exposure,of frailty,of ruin', 'Heroes have #% lower resistances', 5, 86, 4, 50],
};
const MAPFIX = {}; for (const k in MAFF) { const [kd, n, t, T, top, lo, hi, W] = MAFF[k], q = Math.pow(hi / lo, 1 / T), rows = []; let prev = lo - 1; for (let i = 0; i < T; i++) { const a = Math.max(prev + 1, Math.round(lo * Math.pow(q, i))), b = i === T - 1 ? hi : Math.max(a, Math.round(lo * Math.pow(q, i + 1)) - 1); prev = b; rows.unshift({ t: T - i, lvl: Math.round(1 + (top - 1) * i / (T - 1)), lo: a, hi: b }); } MAPFIX[k] = { p: kd === 'p' ? 1 : 0, g: 'Map', n: n.split(','), t, T, W: W || 1, on: { map: rows } }; }
const maxAff = it => it.slot === 'map' && it.r === 2 ? 8 : RARITY[it.r].max; // rare maps hold up to eight: four prefixes and four suffixes
const tableOf = it => it.slot === 'map' ? MAPFIX : AFFIX, fixOf = (it, k) => tableOf(it)[k];
const mapBonus = m => { let q = 0; for (const a of m.aff) { const F = MAPFIX[a.k]; q += F.W * (10 + 30 * (F.T - a.t) / (F.T - 1)); } return { quant: Math.round(q * (1 + (m.q || 0) / 40)), find: Math.round(q * .7 * (1 + (m.q || 0) / 40)) }; }; // extra loot for the danger: more of everything that drops, and better rarity
const GEARQ = .7; // how much gear drops, against the original amount. Maps, gems, orbs and materials are not touched by it
const ORBS = {
  kindle: { n: 'Kindling orb', d: 'Turns a common item magic', rk: 0, w: 39, ok: i => i.r === 0 },
  shift:  { n: 'Shifting orb', d: 'Rerolls the affixes on a magic item', rk: 0, w: 21.5, ok: i => i.r === 1 },
  graft:  { n: 'Grafting orb', d: 'Adds a second affix to a magic item with one', rk: 1, w: 10.5, ok: i => i.r === 1 && i.aff.length < 2 },
  heave:  { n: 'Upheaval orb', d: 'Turns a common item rare', rk: 2, w: 5, ok: i => i.r === 0 },
  crown:  { n: 'Crowning orb', d: 'Turns a magic item rare, keeping its affixes and adding one', rk: 3, w: 2, ok: i => i.r === 1 },
  tumult: { n: 'Tumult orb', d: 'Rerolls every affix on a rare item', rk: 2, w: 2.2, ok: i => i.r === 2 },
  zenith: { n: 'Zenith orb', d: 'Adds one affix to a rare item or map with room', rk: 3, w: 1, ok: i => i.r === 2 && i.aff.length < maxAff(i) },
  sever:  { n: 'Severing orb', d: 'Removes one random affix', rk: 1, w: 4.3, ok: i => i.r > 0 && i.aff.length > 0 },
  hollow: { n: 'Hollowing orb', d: 'Strips an item back to common', rk: 0, w: 12, ok: i => i.r > 0 },
  whet:   { n: 'Whetstone', d: 'Adds 5% quality to a weapon, up to 20%', rk: 2, w: 1, ok: i => i.slot === 'weapon' && i.q < 20 },
  scrap:  { n: 'Armour scrap', d: 'Adds 5% quality to armour or an off-hand item, up to 20%', rk: 2, w: 1.5, ok: i => (!!ARMOURT[i.slot] || i.slot === 'offhand') && i.q < 20 },
};
const ORBRANK = ['Common', 'Uncommon', 'Rare', 'Very rare'];
const MATS = { iron: 'Iron shards', hide: 'Beast hide', dust: 'Arcane dust' };
// Materials make blank bases and nothing else. Each base takes one material, so every one forged is another one not forged. Finds stay level while the price climbs
const MATQ = { iron: .2, hide: .12, dust: .22 }; // the chance that a pile holds one, for a lone hero
const FORGE = { iron: ['sword', 'axe', 'mace', 'hammer', 'dagger', 'rapier', 'spear', 'greatsword', 'greataxe', 'shield:s', 'helm:s', 'chest:s', 'gloves:s', 'boots:s'], hide: ['bow', 'quiver', 'shield:d', 'helm:d', 'chest:d', 'gloves:d', 'boots:d'], dust: ['wand', 'staff', 'sceptre', 'tome', 'ring', 'amulet', 'shield:i', 'helm:i', 'chest:i', 'gloves:i', 'boots:i'] };
const forgeCost = () => 5 + Math.round(topFree() * .9);
function forgeItem(k, n) { const c = forgeCost(); if (!FORGE[k].includes(n) || (G.mats[k] || 0) < c) return null; G.mats[k] -= c; const [t, at] = n.split(':'); return makeItem(mlvl(topFree()), 0, t, at); }
const BIOMES = [
  { n: 'Greenreach', el: 'phys', boss: 'Mama Bear', lean: ['helm','chest','gloves','boots'], ln: "armour" },
  { n: 'Saltmarsh shore', el: 'lightning', boss: 'Mother of Brine', lean: ['ring','amulet','quiver','bow','spear'], ln: "jewellery and ranged gear" },
  { n: 'Rime heights', el: 'cold', boss: 'Old Hoarfang', lean: ['wand','staff','sceptre','tome'], ln: "casters' gear" },
  { n: 'Cinder fells', el: 'fire', boss: 'The Slag King', lean: ['sword','greatsword','axe','greataxe','mace','hammer','shield'], ln: "melee weapons and shields" },
  { n: 'Sunblight dunes', el: 'fire', boss: 'Heretic of Noon', lean: ['ring','amulet','dagger','rapier','bow','staff'], ln: "jewellery and fine weapons" },
];
const MAX_TIER = 100, STASH = 60, MAX_HEROES = 6, RECRUIT = [250, 1200, 5000, 20000, 60000];
const mlvl = tier => Math.round(1 + (tier - 1) * .9); // item level: tier 96 and up can drop every tier 1 affix
const biomeOf = tier => BIOMES[(tier - 1) % BIOMES.length];
// Play is balanced around 4x speed: a good hero clears a map in about 25 seconds there.
// Experience for the next level. It climbs exponentially, and the last few levels climb hardest: on maps that suit the hero's level,
// going from 99 to 100 takes as long as the whole way from 1 to 99. XPMAP is what one such map gives a lone hero without bonuses
const XPMAP = l => 170 + 162 * Math.max(1, l - 3), XPTABLE = (() => { const END = 2.35, m = l => 180 * Math.pow(l, 1.75) * Math.exp(.015 * l) / XPMAP(l); let M = 0, S = 0; for (let l = 1; l < 99; l++) { M += m(l); S += END ** (l - 99); } const C = (M - m(99)) / (1 - S); return Array.from({ length: 100 }, (_, l) => l ? Math.floor((m(l) + C * END ** (l - 99)) * XPMAP(l)) : 0); })();
const xpNeed = l => XPTABLE[Math.min(99, l)];
const MAMA = { cubs: 3, fury: .3, everywhere: 1 }; // how many cubs she calls, how much faster she attacks for each one lost, and whether she guards every area for now. Set everywhere to 0 to leave her in Greenreach only
const KINDS = {
  swarm:  { life: .5, dmg: .55, spd: 5, r: .4, range: 1.2, aps: 1.2, xp: .6 },
  grunt:  { life: 1, dmg: 1, spd: 3.6, r: .55, range: 1.6, aps: .8, xp: 1 },
  caster: { life: .8, dmg: 1.1, spd: 2.8, r: .5, range: 8.5, aps: .5, xp: 1.2, ranged: 1 },
  brute:  { life: 3, dmg: 2, spd: 2.7, r: .9, range: 2.3, aps: .5, xp: 3 },
  boss:   { life: 24, dmg: 2.3, spd: 3, r: 1.5, range: 3.2, aps: .6, xp: 25 },
};
const PROPS = { // hits to break
  barrel: { hp: 1, r: .5 }, crate: { hp: 1, r: .55 }, urn: { hp: 1, r: .45 }, volatile: { hp: 1, r: .5 }, tree: { hp: 1, r: .5 },
  house: { hp: 4, r: 1 }, wtower: { hp: 4, r: .7 }, tower: { hp: 4, r: .8 }, crystal: { hp: 2, r: .65 }, chest: { hp: 2, r: .6 },
};

/* ---------- items ---------- */
const affixAllowed = (k, it) => { const A = fixOf(it, k); return !!A.on[typeOf(it)] && (!A.need || !(it.at || GROUPS.armour.includes(it.slot)) || (it.at || 's').includes(A.need)) && A.on[typeOf(it)].some(r => r.lvl <= it.lvl); };
const RESK = new Set(['fire', 'cold', 'light', 'chaos', 'ares']); // resistances turn up twice as often as other affixes, because harder maps demand them
function rollAffix(it) { // up to half the affixes may be prefixes, half suffixes
  const half = maxAff(it) / 2, pre = it.aff.filter(a => fixOf(it, a.k).p).length, suf = it.aff.length - pre;
  const pool = Object.keys(tableOf(it)).filter(k => affixAllowed(k, it) && !it.aff.some(a => a.k === k) && (fixOf(it, k).p ? pre < half : suf < half));
  if (!pool.length) return false;
  const k = weighted(pool.map(k => [k, RESK.has(k) ? 2 : 1])), open = rowsFor(k, typeOf(it)).filter(r => r.lvl <= it.lvl); // item level decides which tiers can roll
  const row = it.slot === 'map' ? weighted(open.slice(0, 2).map((r, i) => [r, [60, 40][i]])) : weighted(open.map((r, i) => [r, [10, 18, 24, 20, 14, 8, 5][i]])); // a map always rolls near the top of what its tier allows, so high maps are never harmless
  it.aff.push({ k, t: row.t, v: Math.max(1, ri(row.lo, row.hi)) });
  return true;
}
const RN1 = ['Grim', 'Dusk', 'Raven', 'Bramble', 'Storm', 'Hollow', 'Gore', 'Oath', 'Pale', 'Doom', 'Wyrm', 'Ash'],
  RN2 = { weapon: ['bite', 'song', 'reaver', 'thorn', 'call'], offhand: ['guard', 'keep', 'watch', 'oath'], helm: ['brow', 'veil', 'crest'], chest: ['shell', 'hide', 'ward'], gloves: ['grasp', 'fist', 'claw'], boots: ['stride', 'trail', 'spur'], ring: ['loop', 'coil', 'band'], map: ['reach', 'march', 'waste', 'hollow', 'depths'], amulet: ['heart', 'locket', 'eye'] };
function fillAffixes(it) {
  it.aff = [];
  const n = it.r === 1 ? ri(1, 2) : it.r === 2 ? weighted(it.slot === 'map' ? [[3, 30], [4, 34], [5, 24], [6, 14], [7, 7], [8, 3]].map(e => [e[0], e[1] * Math.pow(e[0] / 3, it.tier / 14)]) : [[3, 30], [4, 38], [5, 22], [6, 10]]) : 0; // harder maps carry more affixes
  for (let i = 0; i < n; i++) rollAffix(it);
  it.rn = it.r === 2 ? pick(RN1) + pick(RN2[it.slot]) : '';
}
const baseName = it => { if (it.slot === 'gem') return GEMS[it.gem].n; if (it.slot === 'map') return BIOMES[it.area].n + ' map'; const m = clamp(Math.floor(it.lvl / 22), 0, 3), ty = typeOf(it); if (it.slot === 'weapon') return METALS[m] + ' ' + it.wt; if (JEWN[ty]) return JEWN[ty][m]; const a = it.at || 's'; return ARMOURN[a][m] + ' ' + ARMOURT[ty][a === 's' || a === 'sd' ? 0 : a === 'd' || a === 'di' ? 1 : 2]; };
function itemName(it) {
  if (it.slot === 'gem') return (it.r ? GEMR[it.r] + ' ' + GEMS[it.gem].n.toLowerCase() : GEMS[it.gem].n);
  if (it.r === 2) return it.rn;
  let n = baseName(it);
  if (it.r === 1) { const w = a => fixOf(it, a.k).n[clamp(Math.floor((fixOf(it, a.k).T - a.t) / fixOf(it, a.k).T * 3), 0, 2)], p = it.aff.find(a => fixOf(it, a.k).p), s = it.aff.find(a => !fixOf(it, a.k).p);
    if (p) n = w(p) + ' ' + n[0].toLowerCase() + n.slice(1); if (s) n += ' ' + w(s); }
  return n;
}
const DROPW = [...Object.keys(KITS).map(k => [k, 2.5]), ['shield', 7], ['quiver', 3.5], ['tome', 3.5], ['helm', 11], ['chest', 11], ['gloves', 11], ['boots', 11], ['ring', 14], ['amulet', 9]];
function makeItem(lvl, r = 0, type, sub) { // type: any entry of TYPES, or 'weapon'. sub: weapon type or armour attributes
  if (type === 'weapon') type = sub || pick(Object.keys(KITS)); type = type || weighted(DROPW); lvl = Math.min(90, lvl);
  const slot = KITS[type] ? 'weapon' : GROUPS.off.includes(type) ? 'offhand' : type, it = { id: uid(), slot, lvl, r, aff: [], q: 0, roll: +rnd(.88, 1.12).toFixed(2), ic: ri(0, 29) };
  if (slot === 'weapon') it.wt = type; if (slot === 'offhand') it.ot = type; if (ARMOURT[type]) it.at = KITS[sub] ? 's' : ARMOURN[sub] ? sub : pick(['s', 's', 'd', 'd', 'i', 'i', 'sd', 'si', 'di']);
  fillAffixes(it); return it;
}
function makeMap(tier, r, area) { tier = clamp(Math.round(tier), 1, MAX_TIER); const it = { id: uid(), slot: 'map', tier, area: area === undefined ? ri(0, BIOMES.length - 1) : area, lvl: mlvl(tier), r, aff: [], q: 0, roll: 1, ic: ri(0, 29) }; fillAffixes(it); return it; }
function rollMapTier(t) { const h = 1 - t / 150; return clamp(t + weighted([[-2, 14], [-1, 22], [0, 28], [1, 25 * h], [2, 13 * h * h]]), 1, MAX_TIER); } // two either way, and climbing gets rarer
function rollRarity(find = 0, bonus = 0) {
  const f = 1 + find / 100 + bonus;
  return weighted([[0, 64], [1, 28 * f], [2, 6 * f]]);
}
function baseStats(it) { if (it.slot === 'gem') return []; if (it.slot === 'map') { const b = mapBonus(it); return b.quant ? [{ v: b.quant, t: '% more loot' }, { v: b.find, t: '% better item rarity' }] : []; } // what an item gives before affixes
  const q = (1 + it.q / 100) * it.roll, l = it.lvl, B = (k, v, t) => ({ k, v: Math.max(1, Math.round(v * q)), t });
  if (it.slot === 'weapon') return [];
  if (it.slot === 'ring') return [B('life', 6 + l * .7, 'maximum life')];
  if (it.slot === 'amulet') return [B('iall', 5 + l * .25, '% increased damage of every type')];
  if (it.ot === 'quiver') return [B('aspd', 5 + l * .12, '% attack speed'), (b => (b.t = statText('fphys', b.v), b.full = 1, b))(B('fphys', 1 + l * .16, ''))];
  if (it.ot === 'tome') return [B('ispell', 9 + l * .42, '% increased spell damage'), B('mana', 8 + l * .4, 'maximum mana')];
  const f = { chest: 1, shield: .85, helm: .55, gloves: .45, boots: .45 }[typeOf(it)], a = it.at || 's', h = a.length > 1 ? .6 : 1, o = [];
  if (a.includes('s')) o.push(B('arm', (10 + l * 1.7) * f * h, 'armour')); if (a.includes('d')) o.push(B('ev', (10 + l * 1.7) * f * h, 'evasion')); if (a.includes('i')) o.push(B('ward', (8 + l * .95 + l * l * .21) * f * h, 'ward'));
  if (it.ot === 'shield') o.unshift({ k: 'block', v: Math.round(14 * it.roll + it.q / 5), t: '% chance to block' });
  return o;
}
function weaponStats(it) { // the weapon as it is in the hand: base, then its own affixes
  const K = it ? KITS[it.wt] : FIST, v = k => it ? it.aff.reduce((a, f) => a + (f.k === k && isLocal(k, it.wt) ? f.v : 0), 0) : 0, l = it ? it.lvl : 0, q = it ? (1 + it.q / 100) * it.roll : 1;
  const base = (it ? 7 + l * 1.25 : 4) * K.dps * K.sec * q, phys = (base + v('fphys')) * (1 + v('iphys') / 100), sec = K.sec / (1 + v('aspd') / 100), crit = K.crit * (1 + v('crit') / 100), fl = v('fphys'), sp = (base * K.sp + fl * SPREAD.phys) / (base + fl), [lo, hi] = rangeOf(phys, sp);
  const el = { fire: v('ffire'), cold: v('fcold'), lightning: v('flight'), chaos: v('fchaos') }; let hit = phys; for (const e in el) hit += el[e];
  return { K, lo, hi, sp, phys, el, sec, crit, dps: hit / sec * (1 + crit / 200), mod: { phys: v('fphys') + v('iphys') > 0, sec: v('aspd') > 0, crit: v('crit') > 0 } };
}
function useOrb(it, k) { if (it.slot === 'gem') return false;
  if (!ORBS[k].ok(it)) return false;
  if (k === 'kindle') { it.r = 1; fillAffixes(it); }
  if (k === 'shift' || k === 'tumult') fillAffixes(it);
  if ((k === 'graft' || k === 'zenith') && !rollAffix(it)) return false;
  if (k === 'heave') { it.r = 2; fillAffixes(it); }
  if (k === 'sever') it.aff.splice(ri(0, it.aff.length - 1), 1);
  if (k === 'crown') { it.r = 2; it.rn = pick(RN1) + pick(RN2[it.slot]); rollAffix(it); }
  if (k === 'whet' || k === 'scrap') it.q = Math.min(20, it.q + 5);
  if (k === 'hollow') { it.r = 0; it.aff = []; it.rn = ''; }
  return true;
}
const SELLQ = .16, GOLDQ = .31, worth = it => it.slot === 'map' ? (4 + it.tier * 2) * [1, 2, 4][it.r] : (2 + it.lvl * .7) * [1, 3, 9][it.r] * (1 + it.aff.reduce((a, f) => a + (8 - f.t) * .05, 0)) * (1 + it.q / 40);
/* ---- the shop in camp: eight things at the highest tier cleared, each sold once. New stock every six hours, or at once for gold ---- */
const SHOP_MS = 6 * 3600e3, REROLL = 10000, ORBP = { kindle: 60, shift: 90, hollow: 90, graft: 400, sever: 700, scrap: 1800, heave: 2000, whet: 2500, tumult: 3000, crown: 4000, zenith: 8000 };
function shopStock() { const t = topFree(), nice = n => Math.max(5, Math.round(n / 5) * 5), L = []; for (let i = 0; i < 5; i++) { const item = makeItem(mlvl(t), weighted([[0, 25], [1, 50], [2, 25]])); L.push({ kind: 'item', item, qty: 1, price: nice(worth(item) * 10) }); }
  for (let i = 0; i < 3; i++) if (R() < .5) { const item = makeMap(t, weighted([[0, 45], [1, 40], [2, 15]])); L.push({ kind: 'item', item, qty: 1, price: nice(worth(item) * 10) }); } else { const key = weighted(Object.keys(ORBS).map(k => [k, Math.sqrt(ORBS[k].w)])), qty = ORBS[key].rk ? 1 : ri(3, 5); L.push({ kind: 'orb', key, qty, price: nice(ORBP[key] * qty * (.3 + t * .0175)) }); }
  return L; }
function shopNow(now = Date.now()) { const s = G.shop; if (!s || !Array.isArray(s.list) || now - s.at >= SHOP_MS || s.at > now + 6e4) G.shop = { at: now, list: shopStock() }; return G.shop; }
function shopBuy(i) { const s = shopNow(), o = s.list[i]; if (!o || G.gold < o.price) return null; // bought goods never go to the New loot tab if another has room: that one sells its poorest item when it fills up
  if (o.item) { const room = t => G.stash.filter(q => (q.tab || 0) === t).length < STASH, tab = o.item.slot === 'map' ? (room('maps') ? 'maps' : undefined) : [...G.tabs.keys()].slice(1).concat(0).find(room); if (tab === undefined) return { full: 1 }; o.item.tab = tab; G.stash.push(o.item); } else addTo(G.orbs, { [o.key]: o.qty });
  G.gold -= o.price; s.list.splice(i, 1); return o; }
function shopReroll() { if (G.gold < REROLL) return false; G.gold -= REROLL; shopNow().list = shopStock(); return true; } // the six hours keep running
function sellValue(it) { if (it.slot === 'gem') return [16, 30, 2000, 20000][it.r || 0]; return Math.ceil(worth(it) * SELLQ); }

/* ---------- heroes ---------- */
const NAMES = ['Brannoc', 'Isolde', 'Tamsin', 'Corvane', 'Merrit', 'Oswin', 'Hesper', 'Dagny', 'Ruark', 'Ysolt', 'Fenn', 'Maelis', 'Torvald', 'Wren', 'Sable', 'Iden'];
const LOOKS = ['warrior', 'archer', 'rogue', 'mage', 'wanderer', 'knight', 'storm', 'monk'];
function makeHero(cls, name, look) { // cls: the chosen starting point on the tree. look: only how they are drawn
  look = look || LOOKOF[cls] || pick(LOOKS);
  const h = { id: uid(), name, cls, look, lvl: 1, xp: 0, gear: {}, tree: [], auto: '', clears: 0, deaths: 0, kills: 0 };
  h.gear.weapon = makeItem(1, 0, 'sword'); return h;
}
// Off-hand rules: two-handed weapons leave no room, except a quiver with a bow. Shields and tomes want a one-handed weapon, and a second weapon wants one of its own kind (melee or casting).
const offFits = (w, o) => !o || (o.slot === 'weapon' ? !!w && !KITS[w.wt].th && !KITS[o.wt].th && KITS[w.wt].ai === KITS[o.wt].ai : o.ot === 'quiver' ? !!w && w.wt === 'bow' : !w || !KITS[w.wt].th);
function attrs(h, skip) { const c = HERO, a = { str: c.str, dex: c.dex, int: c.int }, add = (k, v) => { if (k === 'attr') { a.str += v; a.dex += v; a.int += v; } else if (k in a) a[k] += v; }; let m = 0;
  for (const sl of SLOTS) { const it = h.gear[sl]; if (it && it !== skip) for (const f of it.aff) add(f.k, f.v); } for (const id of h.tree || []) { const n = TREE.nodes[id]; if (n) for (const k in n.s) k === 'mAttr' ? m += n.s[k] : add(k, n.s[k]); }
  if (m) for (const k in a) a[k] = Math.round(a[k] * (1 + m / 100)); return a; }
const meets = (a, it) => { const r = reqs(it); for (const k in r) if (a[k] < r[k]) return false; return true; };
const wearing = (h, it, key) => { const g = Object.assign({}, h.gear, { [key]: it }); if (key === 'weapon' && !offFits(it, g.offhand)) delete g.offhand; return Object.assign({}, h, { gear: g }); };
const keysFor = it => it.slot === 'ring' ? ['ring', 'ring2'] : it.slot === 'weapon' && !KITS[it.wt].th ? ['weapon', 'offhand'] : [it.slot];
function whyNot(h, it, key = it.slot) { // '' when the hero can wear it, otherwise the reason
  if (key === 'offhand' && !offFits(h.gear.weapon, it)) return it.slot === 'weapon' ? 'A second weapon needs a one-handed weapon of the same kind in the main hand' : it.ot === 'quiver' ? 'A quiver needs a bow' : 'Both hands are full. This needs a one-handed weapon';
  const a = attrs(wearing(h, it, key), it), r = reqs(it), m = Object.keys(r).filter(k => a[k] < r[k]); return m.length ? 'Needs ' + m.map(k => `${r[k]} ${ATTRN[k].toLowerCase()} (has ${a[k]})`).join(' and ') : ''; }
const canUse = (h, it) => !whyNot(h, it);
// Every map tier takes half a percent off fire, cold and lightning resistance. What is left counts up to the maximum; anything above it is not lost, it makes up for harder maps
const RES_CAP = 75, BLOCK_CAP = 50, RES_TIER = .5, resIn = (v, e, tier, mod) => clamp(v - (e === 'chaos' ? 0 : tier * RES_TIER) - (mod ? mod.hres : 0), -200, RES_CAP - (mod ? mod.hcap : 0));
// Dodging grows slowly at first and quickly once a hero really builds for evasion, so a full set of light gear protects about as well as heavy armour. Physical hits that do land are glancing ones, up to a quarter weaker
const DODGE = { cap: 75, top: 88, k: .46, glance: .35 }, WARD = { phys: .4, wait: 1.2, back: .5 }, dodgeOf = (ev, lvl) => { const k = (70 + lvl * 11) * DODGE.k; return DODGE.top * ev * ev / (ev * ev + k * k); };
function calc(h) { // with two weapons, a hero has two sets of numbers and switches between them with every attack
  const o = calcHand(h, h.gear.weapon), w2 = h.gear.offhand; if (!w2 || w2.slot !== 'weapon' || o.off.includes('offhand')) return o;
  const b = calcHand(h, w2); for (const q of [o, b]) { q.aps *= PAIR; for (const k of q.sks) if (k.g.kind !== 'spell') { k.aps *= PAIR; k.mp = +(k.mp / PAIR).toFixed(1); } } o.alt = b; finish(b, h, b.sum); finish(o, h, o.sum); return o; }
function calcHand(h, hand) {
  const c = HERO, K = hand ? KITS[hand.wt] : FIST, s = {}; for (const k in AFFIX) s[k] = 0; for (const k in STATX) s[k] = 0; const off = [];
  for (const sl of SLOTS) { const it = h.gear[sl]; if (!it) continue; if (!h.scaled && !meets(attrs(h, it), it) || sl === 'offhand' && !offFits(h.gear.weapon, it)) { off.push(sl); continue; } // unmet requirements switch an item off
    for (const b of baseStats(it)) s[b.k] += b.v; for (const a of it.aff) if (a.k in s && !(it.slot === 'weapon' && isLocal(a.k, it.wt))) s[a.k] += a.v; }
  const W = weaponStats(hand && !off.includes(hand === h.gear.weapon ? 'weapon' : 'offhand') ? hand : null);
  for (const id of h.tree || []) { const n = TREE.nodes[id]; if (n) for (const k in n.s) s[k] += n.s[k]; }
  // Attributes: every 10 points of one gives 1% and 1 point of what it governs.
  const at = attrs(h), S10 = at.str / 10, D10 = at.dex / 10, I10 = at.int / 10;
  const el0 = K.cast ? K.el : 'phys', ad = W.K.dps * W.K.sec / 1.35, parts = { phys: s.fphys * ad + W.phys, fire: s.ffire * ad + W.el.fire, cold: s.fcold * ad + W.el.cold, lightning: s.flight * ad + W.el.lightning, chaos: s.fchaos * ad + W.el.chaos }; // damage added by rings, gloves and so on is scaled the same way, so it suits every weapon
  const sps = Object.assign({}, SPREAD, { phys: (W.phys * W.sp + s.fphys * ad * SPREAD.phys) / Math.max(.01, parts.phys) }); // how widely each kind of damage rolls
  { const mix = (e, add) => { const t = parts[e] + add; if (t > 0) sps[e] = (parts[e] * sps[e] + add * sps.phys) / t; }; if (!s.allFire) { mix('fire', parts.phys * s.xfire / 100); mix('cold', parts.phys * s.xcold / 100); mix('lightning', parts.phys * s.xlight / 100); } }
  if (s.allFire) { parts.fire += parts.phys + parts.cold + parts.lightning + parts.chaos; parts.phys = parts.cold = parts.lightning = parts.chaos = 0; }
  { const b = parts.phys; parts.fire += b * s.xfire / 100; parts.cold += b * s.xcold / 100; parts.lightning += b * s.xlight / 100; }
  const raw = Object.assign({}, parts), all = s.iall + (K.cast ? s.ispell + I10 : 0), inc = { phys: s.iphys + S10, fire: s.ifire + s.iele, cold: s.icold + s.iele, lightning: s.ilight + s.iele, chaos: s.ichaos }; let hit = 0, show = el0, top = 0;
  for (const e in parts) { parts[e] *= (1 + (inc[e] + all) / 100 + h.lvl * .02) * Math.max(.2, 1 + s.mDmg / 100); hit += parts[e]; if (parts[e] > top) { top = parts[e]; show = e; } }
  const au = Math.max(0, 1 + s.mAura / 100) * (1 + s.buffx / 100), spd = K.cast ? s.cspd : s.aspd, ev = Math.round((6 + h.lvl * .8 + s.ev) * (1 + (s.iev + D10) / 100));
  const o = {
    K, at, off, parts, inc, hit, show, aps: Math.max(.4, 1 + spd / 100) / W.sec, sps, sum: s, W, crit: clamp(W.crit * (1 + (s.crit + D10) / 100), 0, 80), cmul: 150 + s.cmul, dbl: s.dbl,
    life: Math.round((c.life + c.lifeL * (h.lvl - 1) + s.life + S10) * (1 + s.ilife / 100) * Math.max(.3, 1 + s.mLife / 100)), arm: s.noArm ? 0 : Math.round((c.armour + h.lvl * 1.2 + s.arm) * (1 + s.iarm / 100)),
    ev, ward: Math.round(s.ward * (1 + s.iward / 100)), mana: Math.round(50 + h.lvl * 2 + s.mana + I10), mreg: 3 + h.lvl * .05 + s.mreg, block: Math.min(BLOCK_CAP, s.block), thorns: s.thorns, mom: s.mom,
    fire: s.fire + s.ares, cold: s.cold + s.ares, lightning: s.light + s.ares, chaos: s.chaos, /* before the map's penalty and the cap, see resIn */ less: Math.min(40, s.less), taken: 1 + s.mTaken / 100,
    move: c.move * (1 + s.move / 100), area: 1 + s.area / 100, cdr: 1 + s.cdr / 100, leech: s.leech, lok: s.lok, loh: s.loh, find: s.find, quant: s.quant, goldf: s.goldf, xpg: s.xpg,
    ign: s.ign, bleed: s.bleed, poison: s.poison, shock: s.shock, freeze: s.freeze + (s.chill ? 100 : 0), ail: 1 + s.ail / 100, lone: s.lone,
    heal: 1 + s.heal / 100, aDmg: s.aDmg * au, aReg: s.aReg * au, aLess: s.aLess * au, aLife: s.aLife * au, aDef: s.aDef * au, aRes: s.aRes * au, aSpd: s.aSpd * au, aCrit: s.aCrit * au, aMana: s.aMana * au, buffs: au, proj: s.proj, evade: Math.min(DODGE.cap, dodgeOf(ev, h.lvl) + s.evade), rollq: 1 + s.rollq / 100,
  };
  o.gem = mainGem(h) ? mainGem(h).gem : ''; o.sks = [];
  for (const gem of [mainGem(h), h.guest || slotOpen(AIDSLOT) ? secondGem(h) : null]) { const gd = gem && GEMS[gem.gem]; if (!gd || gd.kind === 'aid' || !gemWorks(gd, K, h)) continue;
    const more = Math.max(.2, 1 + s.mDmg / 100); let p;
    if (gd.kind === 'spell') { const own = { fire: s.sfire, cold: s.scold, lightning: s.slight }; own[gd.el] += (7 + h.lvl * 1.25) * (1 + h.lvl * .038); p = { phys: 0, fire: 0, cold: 0, lightning: 0, chaos: 0 }; // the gem and the hero's level, plus what gear adds to spells. Nothing from the weapon's own damage or from damage added to attacks
      for (const e in own) p[e] = own[e] * gd.base * (1 + (s.ispell + I10 + inc[e] + s.iall) / 100) * more; }
    else { const lvl = h.lvl * .02, mv = raw.phys * gd.conv; p = Object.assign({}, parts); p.phys = parts.phys * (1 - gd.conv); p[gd.el] += mv * (1 + (inc.phys + inc[gd.el] + all) / 100 + lvl) * more; } // converted damage is helped by increases to both what it was and what it became
    { const gp = gemPower(gem); for (const e in p) p[e] *= gp; }
    let sum = 0; for (const e in p) sum += p[e]; const sp = gd.kind === 'spell';
    const ss = Object.assign({}, sps); if (sp) for (const e of ['fire', 'cold', 'lightning']) ss[e] = SPREAD[e] * .8; else { const own = parts[gd.el], got = p[gd.el] - own; if (p[gd.el] > 0) ss[gd.el] = (own * sps[gd.el] + got * sps.phys) / p[gd.el]; }
    o.sks.push({ i: o.sks.length, id: gem.gem, g: gd, parts: p, sps: ss, hit: sum, ele: sum ? 1 - p.phys / sum : 0, el: gd.el, grow: 1 + (gd.grow || 0) * ((gem.lvl || 1) - 1), mp: +(gemCost(h) * (sp ? 1 : K.sec / .8) * (gd.cost || 1)).toFixed(1), range: gd.range || K.range, aps: sp ? gd.aps * Math.max(.4, 1 + s.cspd / 100) : o.aps * (gd.spd || 1), crit: sp ? clamp((5 + (gd.crit || 0)) * (1 + (s.crit + D10) / 100), 0, 80) : o.crit, cmul: o.cmul + (gd.cmul || 0) }); }
  o.sk = o.sks[0] || null;
  o.regen = (1 + o.life * (.012 + s.rgp / 100) + s.regen) * o.heal; o.leech *= o.heal; o.lok *= o.heal; o.loh *= o.heal; o.aReg *= o.heal; finish(o, h, s); return o;
}
function finish(o, h, s) { // the three summary numbers shown on the hero sheet
  // burning is fire damage and poison is chaos damage whatever caused them, so the part of a hit that those increases have not touched yet gets them here
  for (const q of [o, ...o.sks]) { const sum = Object.values(q.parts).reduce((a, b) => a + b, 0) || 1, part = e => { const f = q.parts[e] / sum; return f + (1 - f) * (1 + o.inc[e] / 100); }; q.burnK = part('fire'); q.toxK = part('chaos'); }
  const extra = ign => 1 + ((o.ign + ign + o.bleed + o.poison) * .009 * o.ail + o.shock * .0015), worthOf = (A, hit, ign) => hit * (1 + A.crit / 100 * (A.cmul / 100 - 1)) * (1 + o.dbl / 100) * extra(ign);
  const A = o.sk || o; if (!o.sk) o.dps = worthOf(o, o.hit, 0) * o.aps; else { const busy = k => (k.g.kind === 'spell' && o.sks.length > 1 ? BUSY : 1) / k.aps, cycle = Math.max(o.sks.reduce((a, k) => a + busy(k), 0), ...o.sks.map(k => k.g.kind === 'spell' ? 1 / k.aps : 0)); o.dps = o.sks.reduce((a, k) => a + worthOf(k, k.hit * k.g.eff, k.g.ign || 0), 0) / cycle; } // two skills take turns
  if (o.alt) { const B = o.alt.sk || o.alt, t1 = 1 / A.aps, t2 = 1 / B.aps; o.dps = (o.dps * t1 + o.alt.dps * t2) / (t1 + t2); }
  o.tough = (o.life + o.ward * 1.7) * (1 + o.arm / (80 + h.lvl * 9)) / (1 - .55 * ((t => resIn(o.fire, 'fire', t) + resIn(o.cold, 'cold', t) + resIn(o.lightning, 'lightning', t) + resIn(o.chaos, 'chaos', t) * .8)(G ? G.best || 0 : 0)) / 380) / (1 - o.less / 100) / o.taken * (1 + clamp((o.regen + o.lok * .4 + o.loh * o.aps) / o.life * 6, -.5, 3)) * (1 + o.leech * .03) / (1 - o.evade / 125) / (1 - o.block / 120);
  if (s) o.power = Math.pow(o.dps, h.auto === 'tank' ? .3 : .5) * Math.pow(o.tough, h.auto === 'tank' ? .7 : .5) * (1 + s.move / 400 + s.area / 300 + s.cdr / 350 + (s.mana / 400 + s.mreg / 60) + (s.find + s.quant) / 900 + (s.goldf + s.xpg) / 2000 + (s.aDmg + s.aLess * 1.5 + s.aLife + s.aSpd + s.aCrit * .1 + s.aDef * .3 + s.aRes * .5 + s.buffx * .12) / 100);
}
function groupStats(heroes) { // everyone in a group shares the ally bonuses
  const all = heroes.map(h => calc(h)), sum = k => all.reduce((a, o) => a + o[k], 0), D = sum('aDmg'), Rg = sum('aReg'), L = Math.min(35, sum('aLess'));
  const Li = 1 + sum('aLife') / 100, De = 1 + sum('aDef') / 100, Re = sum('aRes'), Sp = 1 + Math.min(40, sum('aSpd')) / 100, Cr = sum('aCrit'), Mn = sum('aMana');
  const one = (o, h) => { o.life = Math.round(o.life * Li); o.regen *= Li; o.arm = Math.round(o.arm * De); o.ev = Math.round(o.ev * De); o.ward = Math.round(o.ward * De); o.evade = Math.min(DODGE.cap, o.evade * (1 + (De - 1) * .5)); for (const e of ['fire', 'cold', 'lightning']) o[e] += Re; for (const q of [o, ...o.sks]) { q.aps *= Sp; q.crit = Math.min(80, q.crit * (1 + Cr / 100)); } o.mreg += Mn;
    const up = (o.lone && all.length === 1 ? 1 + o.lone / 100 : 1) * (1 + D / 100); o.hit *= up; for (const k of o.sks) k.hit *= up; o.regen += o.life * Rg / 100; o.less = Math.min(55, o.less + L); finish(o, h); }; all.forEach((o, i) => { if (o.alt) one(o.alt, heroes[i]); one(o, heroes[i]); }); return all;
}

/* ---------- a map run ---------- */
// The map is a grid of hexagons (rows shifted by half a tile). Open tiles can be walked on.
// Wall tiles are stacks of 3 to 6 layers; every solid hit takes layers off, and at 0 the tile is open ground.
const CELL = 2.2, ROW = CELL * .8660254, RS = 11, MG = 5, N = RS * MG, HX = N * CELL / 2, HZ = N * ROW / 2, SINK = .26, DEEP = 3;
const cx = i => (i % N + .5 * ((i / N | 0) & 1)) * CELL - HX, cz = i => (i / N | 0) * ROW - HZ;
const cellAt = (x, z) => { let b = -1, bd = 9e9; const r0 = Math.round((z + HZ) / ROW); for (let r = r0 - 1; r <= r0 + 1; r++) { if (r < 0 || r >= N) continue; const c = Math.round((x + HX) / CELL - .5 * (r & 1)); if (c < 0 || c >= N) continue; const i = r * N + c, d = (cx(i) - x) ** 2 + (cz(i) - z) ** 2; if (d < bd) { bd = d; b = i; } } return bd > CELL * CELL ? -1 : b; };
const NBR = Array.from({ length: N * N }, (_, i) => { const c = i % N, r = i / N | 0, o = r & 1; return [[c - 1, r], [c + 1, r], [c - 1 + o, r - 1], [c + o, r - 1], [c - 1 + o, r + 1], [c + o, r + 1]].filter(q => q[0] >= 0 && q[1] >= 0 && q[0] < N && q[1] < N).map(q => q[1] * N + q[0]); });
const EDGE = i => { const a = i % N, b = i / N | 0; return a < 1 || b < 1 || a > N - 2 || b > N - 2; }, newWall = () => ri(3, 5);
const emptyBag = () => ({ items: [], orbs: {}, mats: {}, gold: 0 });

const PORTALS = 3; // times each hero may come back into a map before they are out of it
// Every hero after the first multiplies how hard the map is, and how much it gives. Counts every hero on the map, whoever they belong to.
// Monsters are built for a hero whose gem has kept up with them, and then a little tougher than that
const TOUGH = 1.25, tough = tier => TOUGH * gemLvMul(gemLevelFor(tier + 3) + ((tier + 2) / 4.6) % 1);
// What a hero does in a group. Roles do nothing for a hero who goes alone
const ROLES = { tank: { n: 'Tank', d: 'Leads the way, and every few seconds taunts all nearby monsters into attacking them.' }, dps: { n: 'Damage', d: '15% faster attacks and casts, and 25% more damage over time. Ranged heroes keep their distance.' }, support: { n: 'Support', d: 'Every hit puts a small shield on the ally with the least life. It fades within seconds. Ranged heroes keep their distance.' } };
const BLOCK_TOP = 75, haste = h => (h.buff > 0 ? 1.2 : 1) * (h.rage > 0 ? 1 + h.rageP : 1); // Bulwark may lift block above its usual cap, up to BLOCK_TOP
const TAUNT = { every: 5, last: 3, r: 8 }, DPS = { speed: 1.15, dot: 1.25 }, SHIELD = { rate: .05, max: .15, fade: .35 }; // SHIELD: share of the ally's life for each second of attacking, the most it can hold, and how much of it is lost every second
// How much tougher monsters get for a group. Tuned so that two or three heroes with the right roles and builds clear about as often as one alone, for more and better loot
// How hard each stretch of the climb is, against the plain growth of monsters with tier: [tier, monster life, monster damage, extra damage against a full group].
// Gentle while people learn the game, entry level endgame from 50 to 75, farming around 83 to 88, and a wall from 90 to 100 that only the best gear gets through
const CLIMB = [[1, 1, 1, 1], [8, .9, .85, 1], [30, .85, .72, 1], [45, .85, .72, 1.05], [60, .9, .68, 1.15], [75, .95, .6, 1.45], [85, 1, .6, 1.8], [90, 1.08, .72, 2], [95, 1.18, .92, 2.3], [100, 1.3, 1.15, 2.7]];
const climb = t => { let i = 1; while (i < CLIMB.length - 1 && CLIMB[i][0] < t) i++; const a = CLIMB[i - 1], b = CLIMB[i], f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return [1, 2, 3].map(k => a[k] + (b[k] - a[k]) * f); };
// Plain maps pay less and less from tier 45 on. The loot of the endgame is in magic and rare maps
const PLAIN = { from: 45, to: 83, loot: .6 }, plainLoot = t => 1 - (1 - PLAIN.loot) * clamp((t - PLAIN.from) / (PLAIN.to - PLAIN.from), 0, 1);
const groupScale = n => ({ life: [1, 2.5, 4.8][n - 1] || 2 ** (n - 1), dmg: [1, 2.05, 3.45][n - 1] || 1.6 ** (n - 1), loot: 1.6 ** (n - 1), find: 1.3 ** (n - 1) });
function rollHit(parts, sps) { let a = 0, b = 0; for (const e in parts) if (parts[e] > 0) { a += parts[e]; b += parts[e] * rnd(1 - sps[e], 1 + sps[e]); } return a ? b / a : 1; } // every kind of damage in a hit rolls its own range
function hitRange(q, k = 1) { let lo = 0, hi = 0; for (const e in q.parts) { lo += q.parts[e] * (1 - q.sps[e]); hi += q.parts[e] * (1 + q.sps[e]); } return [Math.max(1, lo * k), Math.max(2, hi * k)]; }
const HEROAIL = [['mign', 'burn', .2], ['mbld', 'cut', .2], ['mpois', 'tox', .07, .6]]; // map mods that leave damage over 4 seconds on a hero, as a share of the hit each second. Poison adds up
// Land shaped by noise. Smooth hills, organic clearings, winding paths, lakes and woods
const LANDN = { on: 1 };
const vn = (x, y, s) => { const h = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }, X = Math.floor(x), Y = Math.floor(y), e = t => t * t * (3 - 2 * t), u = e(x - X), v = e(y - Y); return (h(X, Y) * (1 - u) + h(X + 1, Y) * u) * (1 - v) + (h(X, Y + 1) * (1 - u) + h(X + 1, Y + 1) * u) * v; };
const fbm = (x, y, s) => vn(x, y, s) * .6 + vn(x * 2.1, y * 2.1, s + 9) * .28 + vn(x * 4.3, y * 4.3, s + 21) * .12;
class World {
  constructor(party, map) {
    const tier = map.tier, biome = BIOMES[map.area], mod = {}; for (const k in MAPFIX) mod[k] = 0; for (const a of map.aff) mod[a.k] += a.v; const bonus = mapBonus(map);
    const heroes = party.members.map(heroOf).filter(Boolean).map(h => h.guest ? scaleHero(h, map.tier) : h), n = heroes.length;
    Object.assign(this, { party, map, mod, bonus, size: n, tier, lvl: mlvl(tier), biome, t: 0, events: [], mons: [], props: [], projs: [], zones: [], bag: emptyBag(), done: false, dead: false, xp: 0, kills: 0, id: uid(), low: 1, quiet: 0, fields: new Map(), fT: 0 });
    const gs = groupScale(n); const cl = climb(this.tier); this.sLife = gs.life * cl[0]; this.sDmg = gs.dmg * cl[1] * (1 + (cl[2] - 1) * (n - 1) / 2); this.sLoot = gs.loot * (map.aff.length ? 1 + bonus.quant / 100 : plainLoot(this.tier)); this.sFind = gs.find;
    this.layout(); this.populate(); const S = groupStats(heroes), r = this.rooms[0];
    this.hs = heroes.map((h, i) => ({ id: h.id, hero: h, cls: h.cls, S: S[i], x: r.x + (n > 1 ? Math.cos(i * 6.28 / n) * 1.3 : 0), z: r.z + (n > 1 ? Math.sin(i * 6.28 / n) * 1.3 : 0), life: S[i].life, ward: S[i].ward, wardT: 0, mana: S[i].mana, face: 0, cd: [0, 1, 3], swing: 0, whirl: 0, whT: 0, slow: 0, roll: 0, rollCd: 0, leap: null, moving: false, anim: 0, castT: 0, buff: 0, guard: 0, down: false, up: 0, portals: PORTALS })); for (const h of this.hs) { h.role = n > 1 && ROLES[h.hero.role] ? h.hero.role : ''; h.shield = 0; h.shT = 0; h.tauntCd = 1; h.discT = 0; h.bul = 0; h.bulP = 0; h.rage = 0; h.rageP = 0; h.skCd = [0, 0]; h.wind = 0; h.windD = 1; h.windAt = null; h.post = 0; h.lastSk = 1; h.aidCd = 1.5; h.aid = h.hero.guest || slotOpen(AIDSLOT) ? aidGem(h.hero) : null; if (h.role === 'dps') for (const S of new Set([h.S, h.S.alt].filter(Boolean))) { S.aps *= DPS.speed; for (const k of S.sks) k.aps *= DPS.speed; S.ail *= DPS.dot; } this.curse(h); } this.tank = this.hs.find(h => h.role === 'tank') || null;
  }
  curse(h) { if (h.S.alt && !h.S.alt.alt) { h.S.alt.alt = h.S; } for (const S of h.S.alt ? [h.S, h.S.alt] : [h.S]) this.curse1(S); }
  curse1(S) { const M = this.mod, c = k => 1 - M[k] / 100; S.regen *= c('hreg'); S.mreg *= c('hmana'); for (const e of ['fire', 'cold', 'lightning', 'chaos']) S[e] = resIn(S[e], e, this.tier, M);
    S.arm *= c('hdef'); S.evade *= c('hdef'); S.block *= c('hdef'); S.leech *= c('hsteal'); S.lok *= c('hsteal'); S.loh *= c('hsteal'); S.area *= c('harea'); S.aps *= c('hslow'); S.cdr *= c('hslow'); for (const k of S.sks) k.aps *= c('hslow'); }
  alive() { return this.hs.filter(h => !h.down); }
  layout() {
    const w = this.walk = new Uint8Array(N * N), count = Math.min(8, 5 + Math.floor(this.tier / 4));
    let path; // self-avoiding walk over a coarse grid of rooms
    do { let p = [ri(0, MG - 1), ri(0, MG - 1)]; path = [p];
      while (path.length < count) { const o = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(d => [p[0] + d[0], p[1] + d[1]]).filter(q => q[0] >= 0 && q[1] >= 0 && q[0] < MG && q[1] < MG && !path.some(e => e[0] === q[0] && e[1] === q[1]));
        if (!o.length) break; p = pick(o); path.push(p); }
    } while (path.length < count);
    this.rooms = path.map((p, i) => {
      const s = i === count - 1 ? 9 : ri(6, 8), s2 = i === count - 1 ? 9 : ri(5, 8), a = p[0] * RS + ri(1, RS - s - 1), b = p[1] * RS + ri(1, RS - s2 - 1), cut = i && R() < .5;
      for (let y = 0; y < s2; y++) for (let x = 0; x < s; x++) if (!(cut && (x === 0 || x === s - 1) && (y === 0 || y === s2 - 1))) w[(b + y) * N + a + x] = 1;
      const ca = a + (s >> 1), cb = b + (s2 >> 1); return { a, b, w: s, h: s2, ca, cb, x: cx(ca), z: cz(cb * N), i, seen: i === 0 };
    });
    for (let i = 1; i < count; i++) { let { ca: x, cb: y } = this.rooms[i - 1]; const { ca: X, cb: Y } = this.rooms[i], horiz = path[i][1] === path[i - 1][1];
      const dig = () => { w[y * N + x] = 1; if (y + 1 < N - 1) w[(y + 1) * N + x] = 1; if (x + 1 < N - 1) w[y * N + x + 1] = 1; };
      const gx = () => { while (x !== X) { dig(); x += Math.sign(X - x); } }, gy = () => { while (y !== Y) { dig(); y += Math.sign(Y - y); } };
      horiz ? (gx(), gy()) : (gy(), gx()); dig(); }
    if (LANDN.on) this.shape(w);
    this.dent = new Uint8Array(N * N); this.wall = new Uint8Array(N * N);
    let ring = []; for (let i = 0; i < N * N; i++) if (w[i]) ring.push(i); const sd = this.sd || 0, far = LANDN.on ? 9 : 3, seen = new Uint8Array(N * N); this.pond = new Uint8Array(N * N);
    for (let d = 0; d < far; d++) { const next = []; for (const i of ring) for (const q of NBR[i]) if (!w[q] && !seen[q]) { seen[q] = 1; next.push(q); if (!LANDN.on) { this.wall[q] = newWall() + (d ? ri(0, d) : 0); continue; }
      const x = cx(q), z = cz(q), lake = fbm(x * .07, z * .07, sd + 3); if (d && lake < .4) { this.pond[q] = 1; continue; } if (!d && lake < .36) { this.pond[q] = 1; continue; }
      const m = fbm(x * .11, z * .11, sd + 5); this.wall[q] = d ? clamp(Math.round(2 + (m - .32) * 9 + Math.min(d, 5) * .55), 1, 9) : 2 + (m > .5 ? 1 : 0); } ring = next; }
    if (LANDN.on) this.raise(w, seen);
  }
  shape(w) { const sd = this.sd = R() * 900; w.fill(0); const put = (x, z, r) => { for (let b = Math.max(1, Math.floor((z - r * 1.6 + HZ) / ROW)); b <= Math.min(N - 2, Math.ceil((z + r * 1.6 + HZ) / ROW)); b++) for (let a = Math.max(1, Math.floor((x - r * 1.6 + HX) / CELL) - 1); a <= Math.min(N - 2, Math.ceil((x + r * 1.6 + HX) / CELL)); a++) { const i = b * N + a, X = cx(i), Z = cz(i), k = .62 + fbm(X * .16, Z * .16, sd) * .95; if (Math.hypot(X - x, Z - z) < r * k) w[i] = 1; } };
    this.rooms.forEach((r, i) => { put(r.x, r.z, Math.max(r.w * CELL, r.h * ROW) * .6); if (i) { const p = this.rooms[i - 1], L = Math.hypot(r.x - p.x, r.z - p.z), nx = -(r.z - p.z) / L, nz = (r.x - p.x) / L, n = Math.ceil(L / 1); for (let k = 0; k <= n; k++) { const t = k / n, o = (fbm(t * 2.6 + i * 7, 3, sd + 2) - .5) * 17 * Math.sin(t * Math.PI); put(p.x + (r.x - p.x) * t + nx * o, p.z + (r.z - p.z) * t + nz * o, 2.5 + fbm(t * 4, i * 5, sd + 4) * 1.9); } } });
    const c0 = this.rooms[0].cb * N + this.rooms[0].ca, seen = new Uint8Array(N * N), q = [c0]; seen[c0] = 1; for (let i = 0; i < q.length; i++) for (const e of NBR[q[i]]) if (w[e] && !seen[e]) { seen[e] = 1; q.push(e); } for (let i = 0; i < N * N; i++) if (!seen[i]) w[i] = 0; }
  raise(w, near) { const H = this.hgt = new Int8Array(N * N), sd = this.sd; for (let i = 0; i < N * N; i++) { if (!w[i] && !near[i]) continue; const x = cx(i), z = cz(i); H[i] = clamp(Math.round((fbm(x * .055, z * .055, sd + 8) - .28) * 20), 0, 11); }
    { const D = new Int16Array(N * N).fill(99), q = []; for (let i = 0; i < N * N; i++) if (this.pond[i]) { D[i] = 0; q.push(i); } for (let i = 0; i < q.length; i++) for (const e of NBR[q[i]]) if (D[e] > D[q[i]] + 1) { D[e] = D[q[i]] + 1; q.push(e); } for (let i = 0; i < N * N; i++) H[i] = this.pond[i] ? 0 : Math.min(H[i], Math.round((D[i] - 1) * .9)); }
    for (let k = 0; k < 9; k++) for (let i = 0; i < N * N; i++) if (w[i]) for (const e of NBR[i]) if (w[e] && H[i] > H[e] + 1) H[i] = H[e] + 1; // never more than one small step at a time on foot
    this.tone = new Float32Array(N * N); this.wood = new Float32Array(N * N); for (let i = 0; i < N * N; i++) { if (!w[i] && !near[i]) continue; this.wood[i] = fbm(cx(i) * .1, cz(i) * .1, sd + 13); this.tone[i] = NBR[i].some(e => this.pond[e]) ? 1 : NBR[i].some(e => NBR[e].some(q => this.pond[q])) ? .4 : 0; } }
  spot(r, m = 1) { for (let k = 0; k < 20; k++) { const x = cx(r.a) + rnd(m - 1, (r.w - 1) * CELL - m + 1), z = cz(r.b * N) + rnd(m - 1, (r.h - 1) * ROW - m + 1); if (this.open(x, z)) return { x, z }; } return { x: r.x, z: r.z }; }
  populate() {
    const L = this.lvl, last = this.rooms.length - 1;
    this.rooms.forEach((r, i) => {
      if (i) { const packs = i === last ? 1 : Math.floor(ri(2, 3) * (1 + this.mod.mcount / 100) + R());
        for (let p = 0; p < packs; p++) { const c = this.spot(r, 2), kind = weighted([['swarm', 30], ['grunt', 40], ['caster', 20], ['brute', 12]]), n = { swarm: ri(4, 6), grunt: ri(2, 4), caster: ri(2, 3), brute: 1 }[kind], mr = 1 + this.mod.mrare / 100, rar = weighted([[0, 78], [1, 16 * mr], [2, 6 * mr]]);
          for (let k = 0; k < n; k++) this.addMon(kind, c.x + rnd(-1.6, 1.6), c.z + rnd(-1.6, 1.6), rar === 2 && k ? 0 : rar, i); }
        if (i === last) this.boss = this.addMon('boss', r.x, r.z, 2, i); if (i === last) for (let k = 0; k < this.mod.mtwin; k++) this.addMon('boss', r.x + (k ? -3.4 : 3.4), r.z + 1.5, 2, i);
        for (let k = 0; k < this.mod.mground; k++) { const c = this.spot(r, 1); this.zones.push({ id: uid(), hot: 1, x: c.x, z: c.z, r: rnd(1.5, 2.3), t: rnd(0, .25), T: .25, left: 1e9, dps: this.sDmg * 6.2 * Math.pow(1 + L * .16, 1.55) * Math.pow(1.0105, this.tier) * .8, el: 'fire', look: 'burn' }); } }
      const n = ri(5, 9), kinds = [['barrel', 16], ['crate', 15], ['urn', 16], ['tree', 26], ['volatile', 9], ['house', 5], ['wtower', 7], ['tower', 4], ['crystal', 8], ['chest', 3]];
      for (let k = 0; k < n; k++) { const kind = weighted(kinds), cl = kind === 'urn' || kind === 'crate' || kind === 'barrel' || kind === 'tree' ? ri(1, 3) : 1, c = this.spot(r, 1);
        for (let q = 0; q < cl; q++) { const x = c.x + (q ? rnd(-1.4, 1.4) : 0), z = c.z + (q ? rnd(-1.4, 1.4) : 0); if (!this.open(x, z) || Math.hypot(x - r.x, z - r.z) < 2.6 || this.props.some(o => Math.hypot(o.x - x, o.z - z) < 1.1)) continue;
          this.props.push({ id: uid(), kind, x, z, hp: PROPS[kind].hp, r: PROPS[kind].r, rot: rnd(0, 6.3), s: rnd(.9, 1.15), room: i }); } }
    });
    this.total = this.mons.length;
  }
  addMon(kind, x, z, rar, room) {
    if (!this.open(x, z)) { x = this.rooms[room].x + rnd(-1, 1); z = this.rooms[room].z + rnd(-1, 1); }
    const k = KINDS[kind], L = this.lvl, bs = kind === 'boss' ? 1 + this.mod.mboss / 100 : 1, life = this.sLife * tough(this.tier) * bs * (1 + this.mod.mlife / 100) * 11 * Math.pow(1 + L * .17, 2) * Math.pow(1.04, this.tier) * (1 + Math.max(0, this.tier - 50) * .006) * k.life * [1, 1.8, 3][kind === 'boss' ? 0 : rar];
    const m = { id: uid(), kind, x, z, rar, room, life, max: life, dmg: this.sDmg * bs * (1 + this.mod.mdmg / 100) * 6.2 * Math.pow(1 + L * .16, 1.55) * Math.pow(1.0105, this.tier) * (1 + Math.max(0, this.tier - 50) * .005) * k.dmg * (rar && kind !== 'boss' ? 1.2 : 1), el: kind === 'caster' || kind === 'boss' ? this.biome.el : 'phys', spd: k.spd * (1 + this.mod.mspd / 100), r: k.r * (rar && kind !== 'boss' ? 1.12 : 1), cd: rnd(0, 1), slam: 3, slow: 0, aggro: false, face: rnd(0, 6), hitT: 0, atkT: 0, ph: rnd(0, 6), moving: false };
    if (kind === 'boss' && (MAMA.everywhere || this.biome === BIOMES[0])) m.mama = 1; this.mons.push(m); return m;
  }
  // Mama Bear: roars when she first sees the group, and again at half life, when three cubs come running. Every one of those cubs that dies makes her attack faster.
  roar(m, t) { m.roarT = m.roarD = t; m.atkT = 0; m.cd = Math.max(m.cd, .3); this.ev('roar', { x: m.x, z: m.z, call: m.called ? 1 : 0 }); }
  callCubs(m) { m.called = 1; this.roar(m, 1.6); for (let i = 0; i < MAMA.cubs; i++) { let x = m.x, z = m.z; for (let k = 0; k < 14; k++) { const a = i / MAMA.cubs * 6.283 + rnd(-.5, .5), r = rnd(2.2, 3.4); if (this.open(m.x + Math.sin(a) * r, m.z + Math.cos(a) * r)) { x = m.x + Math.sin(a) * r; z = m.z + Math.cos(a) * r; break; } } const c = this.addMon('swarm', x, z, 0, m.room); c.mum = m.id; c.aggro = true; this.total++; this.ev('cub', { x: c.x, z: c.z }); } }
  ev(k, o) { this.events.push(Object.assign({ k }, o)); }
  open(x, z) { const c = cellAt(x, z); return c >= 0 && this.walk[c] === 1; }
  los(a, b) { const d = dist(a, b), n = Math.ceil(d / .3); for (let i = 1; i < n; i++) if (!this.open(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true; }
  bfs(cell) { const f = new Int16Array(N * N).fill(-1), q = [cell]; f[cell] = 0; for (let i = 0; i < q.length; i++) { const c = q[i], d = f[c] + 1; for (const e of NBR[c]) if (this.walk[e] && f[e] < 0) { f[e] = d; q.push(e); } } return f; }
  step1(o, dx, dz, sp) { // walk, sliding around corners when the way ahead is blocked
    const l = Math.hypot(dx, dz); if (l < .01) return; const a0 = Math.atan2(dx, dz); o.face = a0; o.moving = true; if (l < sp) sp = l;
    for (const t of [0, .5, -.5, 1, -1, 1.5, -1.5]) { const a = a0 + (o.side || 1) * t, X = Math.sin(a), Z = Math.cos(a); if (this.open(o.x + X * (sp + .3), o.z + Z * (sp + .3))) { o.x += X * sp; o.z += Z * sp; if (t) o.side = (o.side || 1) * Math.sign(t); return; } }
  }
  follow(o, f, sp) { const c = cellAt(o.x, o.z); if (c < 0) return; let b = c, bd = f[c] < 0 ? 1e9 : f[c]; for (const e of NBR[c]) if (f[e] >= 0 && f[e] < bd) { bd = f[e]; b = e; }
    const dx = cx(b) - o.x, dz = cz(b) - o.z, l = Math.hypot(dx, dz) || 1; o.x += dx / l * Math.min(sp, l); o.z += dz / l * Math.min(sp, l); o.face = Math.atan2(dx, dz); o.moving = true; }
  toField(cell) { let f = this.fields.get(cell); if (!f) { if (this.fields.size > 40) this.fields.clear(); this.fields.set(cell, f = this.bfs(cell)); } return f; }
  heroTo(h, g, sp) { if (dist(h, g) < 14 && this.los(h, g)) { const px = h.x, pz = h.z; this.step1(h, g.x - px, g.z - pz, sp); h.jam = (g.x - px) ** 2 + (g.z - pz) ** 2 - (g.x - h.x) ** 2 - (g.z - h.z) ** 2 < .0001 ? 12 : (h.jam || 0) - 1; if (h.jam < 1) return; h.x = px; h.z = pz; } this.follow(h, this.toField(cellAt(g.x, g.z)), sp); }

  step(dt) {
    if (this.done || this.dead) return; this.t += dt; if (this.t > 1500) { this.dead = true; return; }
    if ((this.quiet += dt) > 25) { const g = this.mons[0], r = this.rooms[g ? g.room : this.rooms.length - 1]; for (const h of this.hs) { h.x = r.x; h.z = r.z; } r.seen = true; this.quiet = 10; this.stuckN = (this.stuckN || 0) + 1; if (g) { g.x = r.x + 1; g.z = r.z; g.aggro = true; } if (this.stuckN > 1) { this.props = []; for (const q of this.rooms) q.seen = true; } if (this.stuckN > 5) this.dead = true; } // safety net if nobody makes progress
    const up = this.alive(); this.pace = up.length ? Math.min(...up.map(h => h.S.move)) : 5;
    for (const h of this.hs) {
      const S = h.S; h.moving = false;
      if (h.down) { if (h.portals > 0 && (h.up += dt) > 3) { const r = this.rooms[0]; h.portals--; h.down = false; h.ails = null; h.stunT = 0; h.life = S.life; h.ward = S.ward; h.mana = S.mana; h.x = r.x; h.z = r.z; this.quiet = 0; this.ev('revive', { x: h.x, z: h.z }); } continue; } // back in through a portal at the entrance
      h.life = Math.min(S.life, h.life + S.regen * dt); if ((h.wardT -= dt) <= 0) h.ward = Math.min(S.ward, h.ward + S.ward * WARD.back * dt); h.mana = Math.min(S.mana, h.mana + S.mreg * dt); h.swing -= dt; h.slow -= dt; h.rollCd -= dt * S.rollq; h.castT -= dt; h.buff -= dt; h.guard -= dt; h.stunCd -= dt; h.shT += dt; h.discT -= dt; h.bul -= dt; h.rage -= dt; h.skCd[0] -= dt; h.skCd[1] -= dt; h.post -= dt; h.aidCd -= dt * S.cdr; if (h.shield > 0) h.shield = Math.max(0, h.shield - (h.shield * (h.discT > 0 ? .15 : SHIELD.fade) + S.life * .004) * dt); if (h.role === 'tank') this.taunt(h, dt); if (h.ails) for (const k in h.ails) { const o = h.ails[k]; if (o.t > 0) { o.t -= dt; h.life -= o.d * dt; } }
      for (let i = 1; i < 3; i++) h.cd[i] -= dt * S.cdr;
      if (h.leap) { const l = h.leap; l.t += dt / .45; h.x = l.x0 + (l.x1 - l.x0) * Math.min(1, l.t); h.z = l.z0 + (l.z1 - l.z0) * Math.min(1, l.t); if (l.t >= 1) { h.leap = null; this.blast(h, h.x, h.z, 3.4 * S.area, 2.4, 'phys', 1); } }
      else if (h.roll > 0) { h.roll -= dt; this.step1(h, h.rx, h.rz, S.move * 2.4 * dt); }
      else if (h.wind > 0) { if (h.windAt && h.windAt.x !== undefined) h.face = Math.atan2(h.windAt.x - h.x, h.windAt.z - h.z); if ((h.wind -= dt) <= 0) this.slamDown(h); }
      else if (h.stunT > 0) h.stunT -= dt;
      else this.think(h, dt);
      if (h.whirl > 0) { h.whirl -= dt; h.whT -= dt; if (h.whT <= 0) { h.whT = .22; this.blast(h, h.x, h.z, 2.7 * S.area, .6, 'phys', 0, 1); } }
      for (const o of up) if (o !== h && !o.leap && !h.leap) { const dx = h.x - o.x, dz = h.z - o.z, l = Math.hypot(dx, dz); if (l < 1 && l > .01) { const k = (1 - l) * .15 / l; if (this.open(h.x + dx * k, h.z + dz * k)) { h.x += dx * k; h.z += dz * k; } } }
    }
    this.monsters(dt); this.shots(dt); this.areas(dt);
    for (const h of this.hs) if (!h.down) { this.low = Math.min(this.low, h.life / h.S.life); if (h.life <= 0) { h.down = true; h.wind = 0; h.windAt = null; h.up = 0; h.whirl = 0; h.leap = null; this.low = 0; this.ev('herodown', { x: h.x, z: h.z, n: h.hero.name }); } }
    if (!this.done && this.hs.every(h => h.down && h.portals <= 0)) this.dead = true;
  }
  // Discipline: cast when a fight is on and the group needs it. Half strength on the caster, and a second one does nothing to a hero who was shielded moments ago
  aidNow(h) { const mp = 2 * gemCost(h.hero); if (!h.aid || h.aidCd > 0 || h.swing > 0 || h.mana < mp) return false; const g = GEMS[h.aid.gem], on = this.mons.filter(m => m.aggro && dist(m, h) < 12);
    if (h.aid.gem === 'bulwark' || h.aid.gem === 'enrage') { const near = h.aid.gem === 'bulwark' ? on.filter(m => dist(m, h) < 5 + m.r) : on; if (near.length < 3 && !near.some(m => m.kind === 'boss' || m.rar === 2)) return false; const p = aidPct(h.aid, h.S.buffs); h.aidCd = g.cd; h.mana -= mp; h.castT = .3; h.anim = 0; if (h.aid.gem === 'bulwark') { h.bul = g.last; h.bulP = p; } else { h.rage = g.last; h.rageP = p; } this.ev('cast', { id: h.id, cls: 'aid', el: g.el }); this.ev(h.aid.gem, { x: h.x, z: h.z, id: h.id, t: g.last }); return true; }
    const all = this.alive().filter(o => dist(o, h) < g.r);
    if (!on.length || !(on.length > 2 || on.some(m => m.kind === 'boss' || m.rar === 2) || all.some(o => o.life < o.S.life * .8)) || !all.some(o => o.discT <= 0)) return false;
    const pct = aidPct(h.aid, h.S.buffs), ids = []; h.aidCd = g.cd; h.mana -= mp; h.swing = .5; h.castT = .3; h.anim = 0; for (const o of all) if (o.discT <= 0) { o.discT = 6; o.shield = Math.max(o.shield, o.S.life * pct * (o === h ? .5 : 1)); ids.push({ x: o.x, z: o.z }); }
    this.ev('cast', { id: h.id, cls: 'aid', el: g.el }); this.ev('disc', { x: h.x, z: h.z, r: g.r, on: ids }); return true; }
  taunt(h, dt) { if ((h.tauntCd -= dt) > 0) return; const L = this.mons.filter(m => dist(h, m) < TAUNT.r + m.r && (m.aggro || this.los(h, m))); if (!L.length) return; h.tauntCd = TAUNT.every; for (const m of L) { m.taunt = h; m.tauntT = TAUNT.last; m.aggro = true; } this.ev('taunt', { x: h.x, z: h.z, r: TAUNT.r }); }
  cover(h) { // a support's hit shields whoever is worst off. Counted by time, so slow and fast weapons give the same, and one swing through a crowd counts once
    if (h.shT < .15) return; const t = Math.min(1.5, h.shT); h.shT = 0; let b = null, s = 9; for (const o of this.hs) { if (o.down || dist(h, o) > 14) continue; const q = o.life / o.S.life + (o === h ? .05 : 0) - (o.role === 'tank' ? .05 : 0); if (q < s) { s = q; b = o; } }
    if (b) { b.shield = Math.max(b.shield, Math.min(b.S.life * SHIELD.max, b.shield + b.S.life * SHIELD.rate * t * h.S.buffs)); this.ev('shield', { x: b.x, z: b.z }); } }
  think(h, dt) {
    if (h.aid && this.aidNow(h)) return;
    const S = h.S, c = S.K, ai = c.ai, sp = S.move * (h.slow > 0 ? .6 : 1) * dt, rush = this.party.orders === 'rush';
    for (const z of this.zones) if (z.foe && z.t > 0 && z.t < .75 && h.rollCd <= 0 && Math.hypot(z.x - h.x, z.z - h.z) < z.r) { h.rollCd = 3.2; if (R() < .7) { let a = Math.atan2(h.x - z.x, h.z - z.z) + rnd(-.6, .6); if (!this.open(h.x + Math.sin(a) * 3, h.z + Math.cos(a) * 3)) a += 2.2; h.rx = Math.sin(a); h.rz = Math.cos(a); h.roll = .38; return; } }
    let tg = null, bd = rush ? 7 : 13;
    for (const m of this.mons) { const d = dist(h, m) - (m === this.boss ? 2 : 0); if (d < bd && this.los(h, m)) { bd = d; tg = m; } }
    let prop = false;
    if (!tg && !rush && !this.mons.some(m => m.aggro && dist(m, h) < 16)) { bd = 8; for (const p of this.props) { const d = dist(h, p) + (this.hs.some(o => o !== h && o.pt === p) ? 3 : 0); if (d < bd && p.kind !== 'volatile' && this.los(h, p)) { bd = d; tg = p; prop = true; } } }
    h.pt = prop ? tg : null;
    if (tg && !prop && h.role) { const T = this.tank, far = c.ai !== 'melee' || S.sks.some(k => k.range > 5);
      if (T && T !== h && !T.down && !tg.aggro && dist(h, T) < 16 && (h.hold = (h.hold || 0) + dt) < 3) { if (dist(h, T) > 4) this.heroTo(h, T, sp); return; } h.hold = 0; // the tank goes in first
      if (far && h.role !== 'tank' && h.swing > .12 && bd < 3.4) { const l = dist(h, tg) || 1, x = (h.x - tg.x) / l, z = (h.z - tg.z) / l; if (this.open(h.x + x * 1.2, h.z + z * 1.2)) { this.step1(h, x, z, sp * .8); return; } } }
    if (tg && !prop && S.sk && S.sk.range > 5 && c.ai === 'melee' && !S.sks.some(k => h.mana >= k.mp) && (S.sk.mp - h.mana) / S.mreg < 2.5 && dist(h, tg) > 3.5) { h.face = Math.atan2(tg.x - h.x, tg.z - h.z); return; } // a caster with a staff or sceptre waits for mana rather than running in
    if (tg) {
      const nx = prop ? null : this.pickSk(h, S), reach = (nx ? nx.range : nx === 0 ? Math.max(...S.sks.filter(k => h.mana >= k.mp).map(k => k.range)) : c.range) + tg.r;
      if (dist(h, tg) > reach) this.heroTo(h, tg, sp);
      if (dist(h, tg) <= reach + .2) { if (h.whirl > 0) { this.heroTo(h, tg, sp * .7); return; } if (h.swing <= 0 && nx !== 0) this.attack(h, tg, prop); else if (!h.moving) h.face = Math.atan2(tg.x - h.x, tg.z - h.z); }
      return;
    }
    const pace = Math.min(sp, this.pace * dt * 1.08), help = this.hs.find(o => o !== h && !o.down && this.mons.some(m => m.aggro && dist(m, o) < 9));
    if (help) return this.heroTo(h, help, sp);
    const lead = this.tank && !this.tank.down ? this.tank : this.alive()[0]; if (h !== lead) { if (dist(h, lead) > 9) return this.heroTo(h, lead, sp); } else if (this.hs.some(o => o !== h && (o.down && o.portals > 0 || !o.down && dist(o, h) > 13))) { this.quiet = Math.min(this.quiet, 14); return; } // wait for friends coming back through a portal
    const room = this.rooms.find(r => { if (dist(h, r) < 2.5) r.seen = true; return rush ? !r.seen : !r.seen || this.mons.some(m => m.room === r.i); });
    if (room) return this.heroTo(h, this.mons.find(m => m.room === room.i && room.seen) || room, pace);
    if (this.boss) return this.heroTo(h, this.boss, pace);
    const end = this.rooms[this.rooms.length - 1];
    if (!this.portal) { this.portal = { x: end.x, z: end.z, t: 0 }; this.ev('portal', this.portal); }
    if (h === this.alive()[0]) this.portal.t += dt;
    if (dist(h, end) > 1.1) this.heroTo(h, end, sp); else if (this.portal.t > 2 && !this.done) { this.done = true; this.times(.5 * GEARQ, () => this.dropItem(h, .8)); if (R() < .4) this.dropOrb(h); }
  }
  near(p, r) { let n = 0; for (const m of this.mons) if (dist(p, m) < r + m.r) n++; return n; }
  // The next skill to use: whichever is ready and was not used last, so two skills take turns. 0 means wait for a cooldown, null means no mana or no skill, so a basic attack
  pickSk(h, S) { const L = S.sks.filter(k => h.mana >= k.mp); if (!L.length) return null; const ok = L.filter(k => h.skCd[k.i] <= 0); return ok.length ? ok.find(k => k.i !== h.lastSk) || ok[0] : 0; }
  attack(h, t, prop) {
    if (h.S.alt) { h.S = h.S.alt; h.hand = h.hand ? 0 : 1; } const S = h.S, a = S.area, cls = S.K.ai; h.face = Math.atan2(t.x - h.x, t.z - h.z);
    const nx = prop ? null : this.pickSk(h, S); if (nx) { h.lastSk = nx.i; return this[nx.g.kind](h, t, nx); }
    h.anim = 0; h.castT = .3; h.swing = 1 / (S.aps * haste(h)); this.ev('cast', { id: h.id, cls });
    if (cls === 'melee') return this.swing(h, prop);
    const n = 1 + S.proj; // one shot that stops at the first thing it hits, plus any extra projectiles from gear or the tree
    for (let i = 0; i < n; i++) { const b = h.face + (i - (n - 1) / 2) * .12; this.projs.push({ id: uid(), by: h, x: h.x, z: h.z, vx: Math.sin(b) * 20, vz: Math.cos(b) * 20, t: .8, mult: 1, el: S.K.cast ? S.show : 'phys', look: S.K.cast ? 'bolt' : 'arrow', r: .35, pierce: 0, hit: [], free: dist(h, t) }); }
  }
  swing(h, prop) { // the melee basic attack, the same for every melee weapon
    const S = h.S, a = S.area, r = S.K.range + .35;
    if (!prop && R() < .25) this.chip(h.x + Math.sin(h.face) * 1.6, h.z + Math.cos(h.face) * 1.6, 1.4);
    this.ev('arc', { x: h.x, z: h.z, face: h.face, r: (r + .2) * a });
    const inArc = o => { const d = dist(h, o); if (d > r * a + o.r) return false; let q = Math.abs(Math.atan2(o.x - h.x, o.z - h.z) - h.face); if (q > Math.PI) q = 2 * Math.PI - q; return q < 1.25 || d < .9; };
    for (const m of [...this.mons]) if (inArc(m)) this.hit(h, m, 1, 'phys'); for (const p of [...this.props]) if (inArc(p)) this.crack(p, h);
  }
  // Glacial hammer: the hero stands still and raises the weapon, and the blow lands a moment later wherever the target is by then
  windup(h, t, sk) { const T = Math.min(sk.g.wind / haste(h), h.swing * .5); h.castT = 0; h.wind = h.windD = T; h.windAt = t; h.windSk = sk; h.windS = h.S; this.ev('windup', { id: h.id, t: T, x: h.x, z: h.z }); }
  slamDown(h) { const t = h.windAt, sk = h.windSk, g = sk.g, was = h.S; h.windAt = null; if (!t) return; h.S = h.windS; let x = t.x, z = t.z; const d = Math.hypot(x - h.x, z - h.z), far = was.K.range + 2.2; if (d > far) { x = h.x + (x - h.x) / d * far; z = h.z + (z - h.z) / d * far; } const r = g.slam * h.S.area * sk.grow; h.post = .22; h.castT = .22;
    this.ev('icehammer', { x, z, r }); this.chip(x, z, r, 2); if (t.life > 0 && this.mons.includes(t) && d <= far + t.r) this.hit(h, t, g.hit, sk.el, 0, sk); for (const m of [...this.mons]) if (m !== t && Math.hypot(m.x - x, m.z - z) < r + m.r) this.hit(h, m, g.hit * g.extra, sk.el, 0, sk); for (const q of [...this.props]) if (Math.hypot(q.x - x, q.z - z) < r + q.r) this.crack(q, { x, z, by: h }); h.S = was; }
  strike(h, t, sk) { // a melee skill: hits everything the swing passes through, then its effect bursts from the main target
    const S = h.S, a = S.area, g = sk.g, r = S.K.range + .35, heavy = S.K.th; h.mana -= sk.mp; h.anim = 0; h.castT = .3; h.swing = 1 / (sk.aps * haste(h)); if (g.slam) return this.windup(h, t, sk);
    this.ev('cast', { id: h.id, sk: 0, cls: S.K.ai }); this.ev('arc', { x: h.x, z: h.z, face: h.face, r: (r + .2) * a, el: sk.el }); this.ev('strikehit', { x: t.x, z: t.z, el: sk.el, id: sk.id });
    if (heavy || R() < .3) this.chip(h.x + Math.sin(h.face) * 1.6, h.z + Math.cos(h.face) * 1.6, S.K.th ? 2 : 1.4);
    const inArc = o => { const d = dist(h, o); if (d > r * a + o.r) return false; let q = Math.abs(Math.atan2(o.x - h.x, o.z - h.z) - h.face); if (q > Math.PI) q = 2 * Math.PI - q; return q < 1.25 || d < .9; }, tx = t.x, tz = t.z;
    for (const m of [...this.mons]) if (m === t || inArc(m)) this.hit(h, m, g.hit, sk.el, 0, sk); for (const p of [...this.props]) if (inArc(p)) this.crack(p, h);
    const n = g.n2 ? g.n2 + S.proj : 0;
    if (sk.id === 'molten') for (let i = 0; i < n; i++) { const b = i / n * 6.283 + rnd(-.6, .6), d = rnd(1.1, 3) * Math.sqrt(a); this.zones.push({ id: uid(), by: h, sk, x0: tx, z0: tz, x: tx + Math.sin(b) * d, z: tz + Math.cos(b) * d, r: 1.5 * a, t: .42 + i * .05, T: .42 + i * .05, mult: g.extra, el: 'fire', look: 'ball' }); }
    if (sk.id === 'lightning') for (let i = 0; i < n; i++) { const b = h.face + (i - (n - 1) / 2) * .42; this.projs.push({ id: uid(), by: h, sk, x: tx, z: tz, vx: Math.sin(b) * 17, vz: Math.cos(b) * 17, t: .55, mult: g.extra, el: 'lightning', look: 'spark', r: .4, pierce: 4, hit: [t.id] }); }
  }
  use(h, sk) { h.mana -= sk.mp; h.anim = 0; h.castT = .3; h.swing = 1 / (sk.aps * haste(h)); if (sk.g.kind === 'spell') { h.skCd[sk.i] = h.swing; h.swing *= BUSY; } this.ev('cast', { id: h.id, cls: 'shot', el: sk.el, sk: sk.id }); }
  shoot(h, t, sk, n, gap, v, o) { for (let i = 0; i < n; i++) { const b = h.face + (i - (n - 1) / 2) * gap; this.projs.push(Object.assign({ id: uid(), by: h, sk, x: h.x, z: h.z, vx: Math.sin(b) * v, vz: Math.cos(b) * v, t: 16 / v, mult: 1, el: sk.el, r: .35, pierce: 0, hit: [], free: dist(h, t) }, o)); } }
  spell(h, t, sk) {
    const S = h.S, a = S.area, g = sk.g, n = 1 + S.proj; this.use(h, sk);
    if (sk.id === 'fireball') return this.shoot(h, t, sk, n, .3, 7.5, { look: 'fire', boom: g.boom * a, big: 1, r: .55 });
    if (sk.id === 'frostbolt') return this.shoot(h, t, sk, n, .14, 22, { look: 'lance', r: .4 });
    const pts = [{ x: h.x, z: h.z }], done = new Set(); let cur = t, mult = 1; // arc: straight to the target, then on to the nearest monster it has not touched
    for (let i = 0; i <= g.jumps + S.proj && cur; i++) { pts.push({ x: cur.x, z: cur.z }); done.add(cur); const from = { x: cur.x, z: cur.z }; this.hit(h, cur, mult, 'lightning', 0, sk); mult *= g.keep; cur = null; let b = 5 * a; for (const m of this.mons) { const d = dist(from, m); if (!done.has(m) && d < b) { b = d; cur = m; } } }
    this.ev('chain', { pts });
  }
  arrow(h, t, sk) { this.use(h, sk); this.shoot(h, t, sk, 1 + h.S.proj, .12, 22, { look: 'arrow', pierce: sk.g.pierce || 0, mult: sk.g.hit, burst: 1 }); }
  burst(p, o) { // what a skill arrow does to whatever stands around the monster it hit
    const h = p.by, sk = p.sk, g = sk.g, a = h.S.area;
    if (g.boom) { const r = g.boom * a; this.ev('boom', { x: o.x, z: o.z, r: r * .85, el: sk.el }); for (const m of [...this.mons]) if (m !== o && dist(m, o) < r + m.r) this.hit(h, m, g.extra, sk.el, 0, sk); for (const q of [...this.props]) if (dist(q, o) < r + q.r) this.crack(q, { x: o.x, z: o.z, by: h }); }
    if (g.pool) this.ground(h, o.x, o.z, g.pool * a, sk, this.dealt); // burns for a share of what the arrow just did, so big hits and criticals leave big fires
    if (g.cone) { const face = Math.atan2(p.vx, p.vz), r = g.cone * a; this.ev('cone', { x: o.x, z: o.z, face, r }); const inside = m => { if (dist(m, o) > r + m.r) return false; let q = Math.abs(Math.atan2(m.x - o.x, m.z - o.z) - face); if (q > Math.PI) q = 2 * Math.PI - q; return q < .65; }; for (const m of [...this.mons]) if (m !== o && inside(m)) this.hit(h, m, g.extra, sk.el, 0, sk); for (const q of [...this.props]) if (inside(q)) this.crack(q, { x: o.x, z: o.z, by: h }); }
  }
  // Burning ground from an arrow. dealt: what the arrow's hit did. The fire part of it burns on every second, raised again by anything that helps damage over time. Patches from one hero do not add up: the strongest counts
  ground(h, x, z, r, sk, dealt) { const g = sk.g, sum = Object.values(sk.parts).reduce((a, b) => a + b, 0) || 1, dps = dealt / g.hit * sk.parts.fire / sum * g.burn * h.S.ail, old = this.zones.find(q => q.look === 'burn' && q.by === h && Math.hypot(q.x - x, q.z - z) < r * .6);
    if (old) { old.left = g.last; old.x = x; old.z = z; old.dps = Math.max(dps, old.dps * .8); return; }
    this.zones.push({ id: uid(), by: h, x, z, r, t: .25, T: .25, left: g.last, dps, el: 'fire', look: 'burn' });
  }
  scorch(z) { if (z.hot) { for (const h of this.hs) if (!h.down && !h.leap && h.hotT !== this.t0 && Math.hypot(h.x - z.x, h.z - z.z) < z.r) { h.hotT = this.t0; h.life -= z.dps * .25 * (1 - (h.S.fire - this.mod.mpen) / 100) * (1 - h.S.less / 100) * h.S.taken; } return; } for (const m of [...this.mons]) if (Math.hypot(m.x - z.x, m.z - z.z) < z.r + m.r * .5) { if (m.scBy === z.by && this.t0 - m.scT < .2) continue; m.scT = this.t0; m.scBy = z.by; m.life -= z.dps * .25 * (1 - this.mod.mless / 100) * (1 - this.mod.mres / 100); m.aggro = true; this.quiet = 0; if (m.life <= 0) this.kill(m, z.by); } }
  freeze(m, sec) { sec *= 1 - this.mod.mrec / 100; if (m.life <= 0 || m.iceCd > 0) return; const boss = m.kind === 'boss'; m.ice = sec * (boss ? .4 : 1); m.iceCd = m.ice + (boss ? 5 : 1.5); m.atkT = 0; this.ev('freeze', { x: m.x, z: m.z, r: m.r }); }
  hit(h, m, mult, el, sure, sk) {
    if (m.life <= 0) return; if (this.mod.mblk && R() * 100 < this.mod.mblk) { m.aggro = true; this.quiet = 0; return this.ev('miss', { x: m.x, z: m.z, n: 'blocked' }); } const S = h.S, A = sk || S, crit = sure || R() * 100 < A.crit; let d = (sk ? sk.hit : S.hit) * mult * rollHit(A.parts, sk ? sk.sps : S.sps) * (crit ? 1 + (A.cmul / 100 - 1) * (1 - this.mod.mcritr / 100) : 1) * (R() * 100 < S.dbl ? 2 : 1) * (h.buff > 0 ? 1.25 : 1) * (m.shockT > 0 ? 1.2 : 1);
    if (!sk && (el === 'phys' || S.show === 'fire')) el = S.show; { const e = sk ? sk.ele : S.hit ? 1 - S.parts.phys / Math.max(.01, S.parts.phys + S.parts.fire + S.parts.cold + S.parts.lightning + S.parts.chaos) : 0; d *= (1 - this.mod.mless / 100) * (1 - e * this.mod.mres / 100); } if (m.kind !== 'boss') { const l = dist(h, m) || 1, k = (crit ? .5 : .22) / (m.kind === 'brute' ? 2.5 : 1) * (1 - this.mod.mrec / 100), nx = m.x + (m.x - h.x) / l * k, nz = m.z + (m.z - h.z) / l * k; if (this.open(nx, nz)) { m.x = nx; m.z = nz; } } /* knockback */ this.quiet = 0; if (!h.down) h.life = Math.min(S.life, h.life + Math.min(d, m.life) * S.leech / 100 + S.loh); this.ail(h, m, d, sk && sk.g.ign || 0, sk || S); if (sk && sk.g.slow) m.slow = Math.max(m.slow, sk.g.slow * (1 - this.mod.mrec / 100));
    if (h.role === 'support') this.cover(h); this.dealt = d; m.life -= d; m.hitT = .14; m.aggro = true; this.ev('hit', { x: m.x, z: m.z, d, crit, el, h: m.r * 2 });
    if (m.life <= 0) this.kill(m, h); else if (sk && sk.g.freeze && R() * 100 < sk.g.freeze) this.freeze(m, 1.4);
  }
  ail(h, m, d, ign, A) { const S = h.S; if (R() * 100 < this.mod.mavoid) return; // burning, bleeding and poison all do damage over 4 seconds; poison stacks, the others keep the strongest
    if (R() * 100 < S.ign + ign) { m.burn = Math.max(m.burn || 0, d * .22 * S.ail * A.burnK); m.burnT = 4; } if (R() * 100 < S.bleed) { m.cut = Math.max(m.cut || 0, d * .22 * S.ail); m.cutT = 4; }
    if (R() * 100 < S.poison) { m.tox = Math.min((m.tox || 0) + d * .1 * S.ail * A.toxK, d * 1.2 * S.ail * A.toxK); m.toxT = 4; } if (R() * 100 < S.shock) m.shockT = 4; if (R() * 100 < S.freeze) m.slow = Math.max(m.slow, 1.8 * (1 - this.mod.mrec / 100)); if (m.burnT > 0 || m.cutT > 0 || m.toxT > 0) m.dotBy = h; }
  dots(m, dt) { let d = 0; if (m.burnT > 0) { m.burnT -= dt; d += m.burn; } else m.burn = 0; if (m.cutT > 0) { m.cutT -= dt; d += m.cut; } else m.cut = 0; if (m.toxT > 0) { m.toxT -= dt; d += m.tox; } else m.tox = 0; if (m.shockT > 0) m.shockT -= dt; if (this.mod.mregen && m.life < m.max) m.life = Math.min(m.max, m.life + m.max * this.mod.mregen / 100 * (m.kind === 'boss' ? .2 : 1) * dt); if (d) { m.life -= d * dt; this.quiet = 0; if (m.life <= 0) this.kill(m, m.dotBy); } }
  blast(h, x, z, r, mult, el, wall, quiet, sk) {
    if (!quiet) this.ev('boom', { x, z, r, el });
    for (const m of [...this.mons]) if (Math.hypot(m.x - x, m.z - z) < r + m.r) this.hit(h, m, mult, el, 0, sk);
    for (const p of [...this.props]) if (Math.hypot(p.x - x, p.z - z) < r + p.r) this.crack(p, { x, z, by: h });
    if (wall) this.chip(x, z, r + .8, mult > 3 ? 2 : 1);
  }
  // Terrain damage: walls lose blocks and finally open up, floors sink into craters.
  // Terrain damage: wall stacks lose layers and finally open up, floors sink step by step.
  chip(x, z, r, pow = 1) {
    const n = Math.ceil(r / ROW) + 1, c0 = cellAt(x, z); if (c0 < 0) return; const C = c0 % N, Z = c0 / N | 0;
    for (let b = Math.max(0, Z - n); b <= Math.min(N - 1, Z + n); b++) for (let a = Math.max(0, C - n); a <= Math.min(N - 1, C + n); a++) { const i = b * N + a, d = Math.hypot(cx(i) - x, cz(i) - z);
      if (this.wall[i] && d < r + .5) { const was = this.wall[i]; this.wall[i] = Math.max(EDGE(i) ? 1 : 0, was - (d < r * .6 ? pow + 1 : pow)); this.ev('wall', { i, n: was - this.wall[i] });
        if (!this.wall[i]) { this.walk[i] = 1; this.fields.clear(); this.broken = (this.broken || 0) + 1; for (const q of NBR[i]) if (!this.walk[q] && !this.wall[q]) { this.wall[q] = newWall(); this.ev('wall', { i: q, n: 0 }); } if (R() < .2) this.dropMat({ x: cx(i), z: cz(i) }, 'iron'); } }
      else if (this.walk[i] && this.dent[i] < DEEP && d < r * .5 && (pow > 1 || R() < .3)) { this.dent[i]++; this.ev('dent', { i }); } }
  }
  // a sunken bowl: deepest in the middle, with walls and scenery around it blown apart. Hitting the same place again digs deeper
  crater(x, z, r) { const was = new Map(), n = Math.ceil(r / ROW) + 1, c0 = cellAt(x, z); if (c0 < 0) return; const C = c0 % N, Z = c0 / N | 0; this.ev('crater', { x, z, r });
    for (let b = Math.max(0, Z - n); b <= Math.min(N - 1, Z + n); b++) for (let a = Math.max(0, C - n); a <= Math.min(N - 1, C + n); a++) was.set(b * N + a, this.dent[b * N + a]);
    this.chip(x, z, r, 3); for (const p of [...this.props]) if (Math.hypot(p.x - x, p.z - z) < r) { p.hp = Math.min(p.hp, 1); this.crack(p, { x, z }); }
    for (const [i, d0] of was) { if (!this.walk[i]) continue; const d = Math.hypot(cx(i) - x, cz(i) - z) / r, to = d < .5 ? 2 : d < .95 ? 1 : 0, v = Math.min(DEEP, Math.max(d0 + (d < .35 && d0 ? 1 : 0), to)); if (v !== this.dent[i]) { this.dent[i] = v; this.ev('dent', { i }); } } }
  depth(x, z) { const c = cellAt(x, z); return c < 0 ? 0 : (this.dent[c] - (this.hgt ? this.hgt[c] : 0)) * SINK; }
  footing(x, z) { if (!this.hgt) return this.depth(x, z); const q = .62; return (this.depth(x, z) * 2 + this.depth(x + q, z) + this.depth(x - q, z) + this.depth(x, z + q) + this.depth(x, z - q)) / 6; }
  crack(p, from) {
    if (p.hp <= 0) return; p.hp--; p.hitT = .15; this.quiet = 0; if (p.hp > 0) return this.ev('chip', { x: p.x, z: p.z, kind: p.kind });
    this.props.splice(this.props.indexOf(p), 1); this.ev('smash', { x: p.x, z: p.z, kind: p.kind, fx: from.x, fz: from.z });
    if (p.kind === 'volatile') { const b = from.by || (from.S ? from : this.alive()[0] || this.hs[0]); this.blast(b, p.x, p.z, 3.4, 2 * b.S.burnK, 'fire', 1); return; }
    if (p.kind === 'chest') { this.times(.7 * GEARQ, () => this.dropItem(p, .8)); if (R() < .3) this.dropOrb(p); this.dropGold(p, 5); return; }
    if (R() < .004 * GEARQ) this.dropItem(p, 0); if (R() < .006) this.dropOrb(p); if (R() < .3) this.dropGold(p, 1);
    if (R() < .35) this.dropMat(p, { barrel: 'hide', crate: 'iron', urn: 'dust', tree: 'hide', house: 'iron', wtower: 'iron', tower: 'iron', crystal: 'dust' }[p.kind]);
  }
  luck(k) { const v = this.best(k) + (k === 'quant' ? 0 : this.bonus[k]); return k === 'find' ? ((1 + v / 100) * this.sFind - 1) * 100 : v; }
  times(x, f) { x *= (1 + this.luck('quant') / 100) * this.sLoot; for (let n = Math.floor(x + R()); n > 0; n--) f(); }
  best(k) { return Math.max(...this.hs.map(h => h.S[k])); } // the group uses its best plunder stat
  kill(m, by) {
    if (!this.mons.includes(m)) return; this.mons.splice(this.mons.indexOf(m), 1); this.kills++; this.stuckN = 0; if (by && !by.down) by.life = Math.min(by.S.life, by.life + by.S.lok); this.ev('kill', { m }); if (m.mum) { const b = this.mons.find(o => o.id === m.mum); if (b) { b.fury = (b.fury || 0) + 1; this.ev('fury', { x: b.x, z: b.z, n: b.fury }); } } const q = [1, 2.2, 5][m.rar], boss = m.kind === 'boss';
    this.xp += (1 + this.best('xpg') / 100) * KINDS[m.kind].xp * (4 + this.lvl * 2.2) * (boss ? 1 : [1, 1.5, 2.5][m.rar]);
    if (m.mama) this.crater(m.x, m.z, 4.2); if (boss) { this.boss = this.mons.find(o => o.kind === 'boss') || null; this.times(.9 * GEARQ, () => this.dropItem(m, 1.4)); this.times(.5, () => this.dropMap(m)); this.times(.14 * GEMQ, () => this.dropGem(m)); for (let k = Math.floor(.7 * this.sLoot + R()); k > 0; k--) this.dropOrb(m); this.dropGold(m, 14); return; }
    this.times(.013 * q * GEARQ, () => this.dropItem(m, m.rar * .6)); this.times(.007 * q, () => this.dropMap(m)); this.times(.0016 * q * GEMQ, () => this.dropGem(m)); for (let k = Math.floor(.011 * q * this.sLoot + R()); k > 0; k--) this.dropOrb(m); if (R() < .3) this.dropGold(m, q); if (R() < .14) this.dropMat(m, pick(['hide', 'hide', 'dust', 'iron']));
  }
  // Loot is yours the moment it is picked up. The bag only remembers it for the end-of-map summary.
  dropItem(o, bonus) { const it = makeItem(this.lvl + (o.kind === 'boss' ? 2 : 0), rollRarity(this.luck('find'), bonus), R() < .35 ? pick(this.biome.lean) : undefined); if (!looted(it)) return; this.bag.items.push(it); this.ev('drop', { x: o.x, z: o.z, n: itemName(it), r: it.r }); if (!stashAdd(it)) it.scrapped = 1; HOOK.loot(this, it); }
  dropGem(o) { const it = makeGem(pick(Object.keys(GEMS)), weighted(GEMDROP)); if (!looted(it)) return; this.bag.items.push(it); this.ev('drop', { x: o.x, z: o.z, n: itemName(it) + ' gem', r: 'gem', q: it.r, hype: it.r > 1 ? it.r : 0 }); if (!stashAdd(it)) it.scrapped = 1; HOOK.loot(this, it); }
  dropMap(o) { const f = this.luck('find') / 100, t = rollMapTier(this.tier), it = makeMap(t, weighted([[0, 60], [1, 30 * (1 + f + t / 40)], [2, 7 * (1 + f + t / 20)]])); if (!looted(it)) return; this.bag.items.push(it); this.ev('drop', { x: o.x, z: o.z, n: 'Tier ' + t + ' map', r: 'map' }); if (!stashAdd(it)) it.scrapped = 1; HOOK.loot(this, it); }
  dropOrb(o) { const k = weighted(Object.keys(ORBS).map(k => [k, ORBS[k].w])); addTo(this.bag.orbs, { [k]: 1 }); addTo(G.orbs, { [k]: 1 }); this.ev('drop', { x: o.x, z: o.z, n: ORBS[k].n, r: 'orb' }); HOOK.loot(this, null); }
  dropMat(o, k) { const n = Math.floor(MATQ[k] * this.sLoot + R()); if (!n) return; addTo(this.bag.mats, { [k]: n }); addTo(G.mats, { [k]: n }); this.ev('drop', { x: o.x, z: o.z, n: n + ' ' + MATS[k].toLowerCase(), r: 'mat' }); HOOK.loot(this, null); }
  dropGold(o, q) { const n = Math.floor(rnd(1, 3) * q * GOLDQ * this.sLoot * (1 + this.lvl * .02) * (1 + this.best('goldf') / 100) + R()); if (!n) return; this.bag.gold += n; G.gold += n; this.ev('drop', { x: o.x, z: o.z, n: n + ' gold', r: 'gold' }); HOOK.loot(this, null); }
  hurt(h, d, el, from) {
    const S = h.S; if (h.down || h.roll > 0 || h.leap) return; if (from && S.thorns) { const t = S.thorns * rnd(1 - SPREAD.chaos, 1 + SPREAD.chaos); from.life -= t; if (from.life <= 0) this.kill(from, h); } if (R() * 100 < S.evade) return this.ev('miss', { x: h.x, z: h.z, n: 'dodged' }); if (R() * 100 < (h.bul > 0 ? Math.min(Math.max(BLOCK_TOP, S.block), S.block + h.bulP * 100) : S.block)) return this.ev('miss', { x: h.x, z: h.z, n: 'blocked' });
    const arm = S.arm * (h.bul > 0 ? 1 + h.bulP * GEMS.bulwark.arm : 1); d *= rnd(.85, 1.15) * (1 - S.less / 100) * S.taken * (h.guard > 0 ? .6 : 1) * (R() * 100 < this.mod.mcrit ? 2 : 1); const M = this.mod, cut = (v, e) => v * (e === 'phys' ? (1 - arm / (arm + 60 + this.lvl * 9)) * (1 - S.evade / 100 * DODGE.glance) : 1 - (S[e] - (e === 'chaos' ? 0 : M.mpen)) / 100); h.wardT = WARD.wait; let ch = cut(d * M.mchaos / 100, 'chaos'); // chaos goes straight through ward
    const ph = el === 'phys' ? cut(d, 'phys') : 0; d = cut(d, el) + cut(d * M.mfire / 100, 'fire') + cut(d * M.mcold / 100, 'cold') + cut(d * M.mlight / 100, 'lightning'); if (el === 'chaos') { ch += d; d = 0; }
    if (S.mom) { const m = Math.min(h.mana, d * S.mom / 100); h.mana -= m; d -= m; } const c = d > 0 ? 1 - Math.min(1, ph / d) * (1 - WARD.phys) : 1, w = Math.min(h.ward, d * c); h.ward -= w; { let x = d - w / c + ch; const s = Math.min(h.shield, x); h.shield -= s; x -= s; h.life -= x; } // ward pays 40% for physical hits
    d += ch;
    for (const [k, n, v, top] of HEROAIL) if (M[k] && R() * 100 < M[k]) { const o = (h.ails || (h.ails = {}))[n] || (h.ails[n] = { d: 0, t: 0 }); if (o.t <= 0) o.d = 0; o.d = top ? Math.min(o.d + d * v, d * top) : Math.max(o.d, d * v); o.t = 4; }
    if (M.mstun && !(h.stunCd > 0) && R() * 100 < M.mstun) { h.stunT = .6; h.stunCd = 2.5; h.whirl = 0; this.ev('miss', { x: h.x, z: h.z, n: 'stunned' }); } this.ev('hurt', { x: h.x, z: h.z, d });
  }
  target(m, up) { if (m.taunt && (m.tauntT > 0) && !m.taunt.down) return m.taunt; let b = null, s = 1e9; for (const h of up) { const q = dist(m, h); if (q < s) { s = q; b = h; } } return b; }
  monsters(dt) {
    const up = this.alive(); if (!up.length) return; this.fT -= dt; const fresh = this.fT <= 0; if (fresh) this.fT = .4;
    for (const m of [...this.mons]) {
      if (m.life <= 0) continue; this.dots(m, dt); if (m.life <= 0) continue; m.moving = false; if (m.iceCd > 0) m.iceCd -= dt; if (m.ice > 0) { m.ice -= dt; m.hitT -= dt; continue; } m.hitT -= dt; if (m.roarT > 0) { m.roarT -= dt; continue; } if (m.mama && !m.called && m.life < m.max * .5) { this.callCubs(m); continue; } m.atkT -= dt; m.slow -= dt; if (m.tauntT) m.tauntT -= dt; const h = this.target(m, up), d = dist(m, h);
      if (!m.aggro) { if (d < 10 && this.los(m, h)) for (const o of this.mons) if (o.room === m.room && dist(o, m) < 5) o.aggro = true; continue; }
      if (d > 30) continue;
      const K = KINDS[m.kind], sp = m.spd * (m.slow > 0 ? .4 : 1) * dt; m.cd -= dt * (m.slow > 0 ? .5 : 1); const see = d < 14 && this.los(m, h); if (m.mama && !m.met && see) { m.met = 1; m.face = Math.atan2(h.x - m.x, h.z - m.z); this.roar(m, 1.3); continue; }
      if (m.kind === 'boss' && see && (m.slam -= dt) <= 0) { m.slam = 4.2; m.atkT = m.atkD = .9; m.cd = 1; const l = this.biome.el, v = pick(up); this.zones.push({ id: uid(), x: h.x, z: h.z, r: 3.4, t: 1.15, T: 1.15, dmg: m.dmg * 1.9, el: l, foe: 1, look: 'slam', dig: m.mama ? 5 : 0 });
        if (m.life < m.max * .5) for (let i = 0; i < 3; i++) { const a = rnd(0, 6.3); this.zones.push({ id: uid(), x: v.x + Math.sin(a) * 4.5, z: v.z + Math.cos(a) * 4.5, r: 2.2, t: 1.5, T: 1.5, dmg: m.dmg * 1.3, el: l, foe: 1, look: 'slam', dig: m.mama ? 3.2 : 0 }); } }
      if (d < K.range + .4 && see) { m.face = Math.atan2(h.x - m.x, h.z - m.z); if (m.cd <= 0) { m.cd = 1 / (K.aps * (1 + this.mod.mspd / 100) * (1 + (m.fury || 0) * MAMA.fury)); m.atkT = m.atkD = m.mama ? .5 : .3; m.swipe = (m.swipe || 0) + 1; if (m.mama) { const x = m.x + Math.sin(m.face) * 2.4, z = m.z + Math.cos(m.face) * 2.4; this.chip(x, z, 1.9, 1); for (const p of [...this.props]) if (Math.hypot(p.x - x, p.z - z) < 2.4) this.crack(p, m); }
          if (K.ranged) { for (let n = this.mod.mproj, i = 0; i <= n; i++) { const a = m.face + (i - n / 2) * .2; this.projs.push({ id: uid(), foe: 1, x: m.x, z: m.z, vx: Math.sin(a) * 8.5, vz: Math.cos(a) * 8.5, t: 1.6, dmg: m.dmg, el: m.el, look: 'bolt', r: .3, hit: [] }); } } else this.hurt(h, m.dmg, m.kind === 'boss' ? 'phys' : m.el, m); } }
      else if (see) this.step1(m, h.x - m.x, h.z - m.z, sp); else { if (fresh || !h.mf) h.mf = this.toField(cellAt(h.x, h.z)); this.follow(m, h.mf, sp); }
      for (const o of this.mons) if (o !== m) { const dx = m.x - o.x, dz = m.z - o.z, q = m.r + o.r, l = dx * dx + dz * dz; if (l < q * q && l > .0001) { const s = Math.sqrt(l), k = (q - s) * .25 / s; if (this.open(m.x + dx * k, m.z + dz * k)) { m.x += dx * k; m.z += dz * k; } } }
    }
  }
  shots(dt) {
    for (const p of this.projs) {
      const x0 = p.x, z0 = p.z, dx = p.vx * dt, dz = p.vz * dt, L = dx * dx + dz * dz, end = () => { p.t = -1; if (p.boom) { if (p.big) { this.ev('bigboom', { x: p.x, z: p.z, r: p.boom }); this.blast(p.by, p.x, p.z, p.boom, p.mult, p.el, 0, 1, p.sk); this.chip(p.x, p.z, p.boom, 2); } else this.blast(p.by, p.x, p.z, p.boom, p.mult, p.el, 1, 0, p.sk); } };
      const near = o => { const u = clamp(((o.x - x0) * dx + (o.z - z0) * dz) / L, 0, 1); return Math.hypot(x0 + dx * u - o.x, z0 + dz * u - o.z); }; // swept, so nothing is skipped at close range
      p.x += dx; p.z += dz; p.t -= dt;
      if (p.foe) { const v = this.hs.find(h => !h.down && near(h) < .75); if (v) { p.t = -1; this.hurt(v, p.dmg, p.el); this.ev('spark', { x: p.x, z: p.z, el: p.el }); continue; } const q = this.props.find(o => near(o) < o.r + .1); if (q) { this.crack(q, p); p.t = -1; continue; } }
      else for (const o of [...this.mons, ...this.props]) if (near(o) < p.r + o.r && !p.hit.includes(o.id)) { if (p.boom) { p.x = o.x - dx * .5; p.z = o.z - dz * .5; end(); break; } p.hit.push(o.id); if (o.max) { this.hit(p.by, o, p.mult, p.el, 0, p.sk); if (p.burst) this.burst(p, o); } else this.crack(o, p); if (p.pierce-- <= 0) { p.t = -1; break; } }
      if (p.t <= -1) continue;
      if ((p.free = (p.free || 0) - Math.sqrt(L)) < 0 && !this.open(p.x, p.z)) { p.x = x0; p.z = z0; if (!p.boom) this.ev('spark', { x: p.x, z: p.z, el: p.el }); end(); } else if (p.t <= 0) end();
    }
    this.projs = this.projs.filter(p => p.t > 0);
  }
  areas(dt) {
    this.t0 = (this.t0 || 0) + dt;
    for (const z of this.zones) { z.t -= dt; if (z.t > 0) continue;
      if (z.look === 'burn') { this.scorch(z); z.t += .25; if ((z.left -= .25) <= 0) z.dead = 1; continue; }
      if (z.foe) { this.ev('boom', { x: z.x, z: z.z, r: z.r, el: z.el, foe: 1 }); for (const h of this.hs) if (Math.hypot(z.x - h.x, z.z - h.z) < z.r) this.hurt(h, z.dmg, z.el); for (const p of [...this.props]) if (dist(p, z) < z.r) this.crack(p, z); z.dig ? this.crater(z.x, z.z, z.dig) : this.chip(z.x, z.z, z.r + .5, 2); z.dead = 1; }
      else if (z.ticks) { this.blast(z.by, z.x, z.z, z.r, z.mult, z.el, 0, 1); z.t = z.gap; if (--z.ticks <= 0) z.dead = 1; }
      else { if (z.look === 'strike') this.ev('strike', { x: z.x, z: z.z }); this.blast(z.by, z.x, z.z, z.r, z.mult, z.el, z.look === 'meteor' || z.look === 'ball' && R() < .3, 0, z.sk); z.dead = 1; } }
    this.zones = this.zones.filter(z => !z.dead);
  }
}

/* ---------- the company: shared state, groups, runs ---------- */
let G = null; const RUNS = new Map(); // group id -> { phase, t, world }
const HOOK = { loot() {}, home() {}, delivered() {}, failed() {}, level() {}, gemLevel() {} };
const makeParty = ids => ({ id: uid(), members: ids, tier: 1, orders: 'full', next: 'gray', free: { tier: 1, area: 0 }, map: null, clears: 0 }); // next, after resting: rest, gray (the free map again) or maps (use maps from the stash first)
const GROUP_MAX = 3;
const topFree = () => Math.max(1, G.best);
const grayMap = (area, tier) => ({ id: 0, slot: 'map', tier: clamp(tier, 1, topFree()), area, lvl: mlvl(tier), r: 0, aff: [], q: 0, roll: 1, ic: 0, free: 1 }); // any tier you have cleared can be run again for free, plain and without bonus loot
const mapFor = p => p.map || grayMap(p.free.area, p.free.tier);
const nextMap = () => G.stash.filter(i => i.slot === 'map' && i.tier <= topFree() + 2).sort((a, b) => b.tier - a.tier || b.r - a.r)[0];
function takeMap(it) { const i = G.stash.indexOf(it); if (i >= 0) G.stash.splice(i, 1); return it; }
function newGame() {
  const h = makeHero('', pick(NAMES), pick(LOOKS));
  return { v: 5, wv: 2, treeV: 2, gemV: 1, gold: 60, orbs: { kindle: 2, shift: 2 }, mats: { iron: 6, hide: 6, dust: 6 }, stash: [makeItem(1, 0, 'chest'), makeItem(1, 0, 'ring')].map(i => (i.tab = 0, i)), heroes: [h], parties: [], best: 0, loot: lootAll(), speed: 1, saved: 0, tabs: ['New loot', 'Keep', 'To craft', 'Group gear'] };
}
function migrate(g) { // games saved before the five starting classes and the camp
  if (!g || g.v !== 2) return g; const M = { reaver: 'shambles', warden: 'bastion', chanter: 'choir', pyro: 'kiln', storm: 'squall', ranger: 'chase' };
  const fix = it => { if (!it) return it; if (ARMOURT[it.slot]) it.at = it.at || 's'; if (it.wt === 'mace' && it.ic % 3 === 1) it.wt = 'sceptre'; it.aff.forEach(a => { const rw = rowsFor(a.k, typeOf(it)); if (rw) a.t = Math.min(a.t, rw.length); }); return it; };
  for (const h of g.heroes) { const old = h.cls; h.cls = M[old] || 'shambles'; h.look = LOOKOF[h.cls]; h.tree = []; for (const k in h.gear) fix(h.gear[k]); const w = h.gear.weapon; if (w && old === 'chanter' && w.wt === 'mace') w.wt = 'sceptre'; if (w && old === 'storm') w.wt = 'wand'; }
  g.stash.forEach(fix); g.v = 3; g.gateTier = BIOMES.map(() => 1); const used = new Set(); g.parties = []; g.migrated = 1; return g;
}
function upgrade(g) { // older saves: tiers ran to 30 before maps became items, and the tree has been redrawn. Levels, gear and item level all carry over
  g = migrate(g); if (!g || g.v !== 3) return g; const conv = t => clamp(Math.round((t - 1) * 3 / .9 + 1), 1, 100); g.best = g.maxTier > 1 ? conv(g.maxTier - 1) : 0; g.parties = []; for (const h of g.heroes) { h.tree = []; h.cls = ''; } delete g.maxTier; delete g.gateTier; g.v = 5; g.migrated = 1; return g; }
function reweigh(g) { // saves from before weapons had their own speed and critical chance: put old rolls on the new scale
  if (g.wv === 2) return g; g.wv = 2; const old = { fphys: 1, ffire: 1, fcold: 1, flight: 1, fchaos: .9 };
  for (const it of [...g.stash, ...g.heroes.flatMap(h => Object.values(h.gear))]) { if (!it || !it.aff || it.slot === 'map' || it.slot === 'gem') continue; const ty = typeOf(it), K = KITS[ty];
    for (const a of it.aff) { const fix = f => { const rw = rowsFor(a.k, ty), r = rw && (rw.find(r => r.t === a.t) || rw[0]); a.v = r ? clamp(Math.round(a.v * f), r.lo, r.hi) : Math.max(1, Math.round(a.v * f)); }; if (a.k === 'crit') fix(isLocal('crit', ty) ? 7.7 : 4.6); else if (K && a.k === 'aspd') fix(1.15); else if (K && a.k in old) fix(K.dps * K.sec * .5 / (K.th ? 1.4 : 1)); else if (K && a.k === 'iphys') fix(K.th ? .9 : 1.25); } }
  return g; }
const addTo = (o, p) => { for (const k in p) o[k] = (o[k] || 0) + p[k]; };
// A borrowed hero is brought down to the map they help on: level, skill points and gear. What makes them special stays: a full set of great rolls is still great, only at this tier's numbers
const guestLevel = tier => Math.round(5 + tier * .93);
function scaleItem(it, il) { if (!it || it.slot === 'gem' || it.lvl <= il) return it; return Object.assign({}, it, { lvl: il, aff: it.aff.map(a => { const rows = rowsFor(a.k, typeOf(it)) || [], now = rows.find(r => r.t === a.t); if (!now || now.lvl <= il) return a; const to = rows.filter(r => r.lvl <= il).sort((x, y) => y.lvl - x.lvl)[0] || rows.reduce((x, y) => y.lvl < x.lvl ? y : x), q = now.hi > now.lo ? clamp((a.v - now.lo) / (now.hi - now.lo), 0, 1) : 1; return { k: a.k, t: to.t, v: Math.max(1, Math.round(to.lo + q * (to.hi - to.lo))) }; }) }); }
function scaleTree(h, pts) { const all = new Set(h.tree || []); if (all.size <= pts || !h.cls) return h.tree || []; const own = new Set([TREE.starts[h.cls]]), out = []; // walks their own tree again, nearest notable first, until the points run out
  while (out.length < pts) { const prev = new Map([...own].map(i => [i, -1])), q = [...own]; let hit = -1, near = -1; for (let i = 0; i < q.length && hit < 0; i++) for (const n of TREE.nodes[q[i]].adj) if (all.has(n) && !prev.has(n)) { prev.set(n, q[i]); q.push(n); if (near < 0) near = n; if (TREE.nodes[n].n) { hit = n; break; } }
    if (hit < 0) hit = near; if (hit < 0) break; const path = []; for (let c = hit; !own.has(c); c = prev.get(c)) path.unshift(c); for (const c of path) if (out.length < pts) { own.add(c); out.push(c); } } return out; }
function scaleHero(h, tier) { const lvl = Math.min(h.lvl, guestLevel(tier)), il = mlvl(tier), off = calc(h).off, gear = {}; for (const k in h.gear) if (!off.includes(k)) gear[k] = scaleItem(h.gear[k], il); return Object.assign({}, h, { lvl, gear, tree: scaleTree(h, lvl - 1 + (h.bonusPts || 0)), links: h.links && h.links.map(L => L.map(g => g && Object.assign({}, g, { lvl: Math.min(g.lvl || 1, gemLevelFor(lvl)) }))), scaled: 1 }); }
// Borrowed heroes (online only) stand in G.guests with a negative id. They fight like anyone else and count for the group size, but earn nothing here: their owner gets a reward from the server
const heroOf = id => G.heroes.find(h => h.id === id) || (G.guests || []).find(h => h.id === id);
const partyOf = h => G.parties.find(p => p.members.includes(h.id));
const heroesOf = p => p.members.map(heroOf).filter(Boolean);
function leaveParty(h) { const p = partyOf(h); if (!p) return; p.members = p.members.filter(i => i !== h.id); restart(p); if (!p.members.some(id => id > 0)) { G.parties.splice(G.parties.indexOf(p), 1); RUNS.delete(p.id); } }
const inCamp = h => !partyOf(h);
function goHome(h) { leaveParty(h); }
function launch(ids, o) { // the map device: who goes, which map, and what to do afterwards
  for (const id of ids) leaveParty(heroOf(id)); const p = makeParty(ids.slice(0, GROUP_MAX)); p.next = o.next || 'gray'; p.orders = o.orders || 'full'; p.free = { tier: clamp(o.tier || 1, 1, topFree()), area: o.area || 0 }; if (o.map) p.map = takeMap(o.map); G.parties.push(p); runOf(p).t = 3; return p; }
function restart(p) { const r = RUNS.get(p.id); if (r) { if (r.phase === 'map') p.map = null; r.phase = 'camp'; r.t = 4; r.world = null; r.fresh = 1; } } // walking out of a map gives it up
// Affixes the game no longer has are taken off anything that still carries them: saves, auctions, borrowed heroes
const tidy = it => { if (it && it.aff && it.slot !== 'map' && it.slot !== 'gem') it.aff = it.aff.filter(a => AFFIX[a.k]); return it; };
const tidyAll = g => { (g.stash || []).forEach(tidy); for (const h of [...(g.heroes || []), ...(g.guests || [])]) Object.values(h.gear || {}).forEach(tidy); if (g.shop && g.shop.list) g.shop.list.forEach(o => tidy(o.item)); return g; };
// The loot filter: what heroes pick up, by kind and rarity. Anything switched off stays on the ground and is worth nothing. Rare and epic gems are always picked up
const lootAll = () => ({ gear: [1, 1, 1], map: [1, 1, 1], gem: [1, 1] }), lootKind = it => it.slot === 'map' ? 'map' : it.slot === 'gem' ? 'gem' : 'gear';
const looted = it => { const L = G.loot && G.loot[lootKind(it)]; return !L || L[it.r] === undefined || !!L[it.r]; };
function stashAdd(it) { if (it.slot === 'gem') { const L = G.stash.filter(i => i.slot === 'gem'); if (L.length >= STASH && it.r < 2) { const w = L.reduce((a, b) => b.r < a.r || b.r === a.r && b.lvl < a.lvl ? b : a); if (w.r >= it.r) { G.gold += sellValue(it); return false; } G.gold += sellValue(w); G.stash.splice(G.stash.indexOf(w), 1); } G.stash.push(it); return true; } // a rare or epic gem is never sold to make room
  // new loot lands in the first tab; when that is full the poorest item there is sold to make room
  if (it.slot === 'map') { it.tab = 'maps'; const L = G.stash.filter(i => i.slot === 'map'); if (L.length >= STASH) { const w = L.reduce((a, b) => b.tier < a.tier ? b : a); if (w.tier > it.tier) { G.gold += sellValue(it); return false; } G.gold += sellValue(w); G.stash.splice(G.stash.indexOf(w), 1); } G.stash.push(it); return true; }
  it.tab = 0;
  const here = G.stash.filter(i => !i.tab); if (here.length >= STASH) { const worst = here.reduce((a, b) => b.r < a.r || b.r === a.r && sellValue(b) < sellValue(a) ? b : a); if (worst.r > it.r) { G.gold += sellValue(it); return false; } G.gold += sellValue(worst); G.stash.splice(G.stash.indexOf(worst), 1); }
  G.stash.push(it); return true;
}
function giveXp(h, x) { if (h.lvl >= 100) return; h.xp += x; let up = 0; while (h.lvl < 100 && h.xp >= xpNeed(h.lvl)) { h.xp -= xpNeed(h.lvl); h.lvl++; up++; } if (up) { if (h.auto) autoSpend(h, h.auto); HOOK.level(h); } }
function finishRun(p, w) {
  if (!w.dead && !G.rolesRun && w.hs.filter(e => !e.hero.guest && e.role).length > 1) G.rolesRun = 1; const b = w.bag, lost = w.dead, items = b.items, scrapped = items.filter(i => i.scrapped).length, each = w.xp * (lost ? .5 : 1) * (.45 + .55 / w.size);
  for (const e of w.hs) { if (e.hero.guest) continue; if (!lost) e.hero.top = Math.max(e.hero.top || 0, w.tier); giveXp(e.hero, each); gemXp(e.hero, each); e.hero.kills += w.kills; lost ? e.hero.deaths++ : e.hero.clears++; }
  const T = p.tally; if (T) { T.items += items.length; T.gold += b.gold; T.xp += each; T.maps += lost ? 0 : 1; T.kills += w.kills; addTo(T.orbs, b.orbs); addTo(T.mats, b.mats); }
  const rep = { party: p, names: w.hs.map(e => e.hero.name), tier: w.tier, lost, items, kept: items.length - scrapped, scrapped, orbs: b.orbs, mats: b.mats, gold: b.gold, t: w.t, kills: w.kills, unlocked: 0 };
  rep.map = w.map; p.map = null; if (!lost) { p.clears++; if (w.tier > G.best) { const top = p.free.tier >= topFree(); G.best = w.tier; rep.unlocked = w.tier; if (top) p.free.tier = G.best; } }
  if (p.next === 'maps') { const m = nextMap(); if (m) p.map = takeMap(m); }
  lost ? HOOK.failed(rep) : HOOK.delivered(rep); return rep;
}
function runOf(p) { let r = RUNS.get(p.id); if (!r) RUNS.set(p.id, r = { phase: 'camp', t: .1, world: null }); return r; }
function tickParty(p, dt) {
  const r = runOf(p);
  if (r.phase === 'map') { r.world.step(dt); if (r.world.done || r.world.dead) { r.phase = r.world.dead ? 'down' : 'camp'; r.t = r.world.dead ? 9 : 7; r.last = finishRun(p, r.world); } }
  else if ((r.t -= dt) <= 0) { if (p.next !== 'rest' || !r.last || r.fresh) { const m = mapFor(p); p.tier = m.tier; r.fresh = 0; r.world = new World(p, m); r.phase = 'map'; } else { G.parties.splice(G.parties.indexOf(p), 1); RUNS.delete(p.id); HOOK.home(p); } }
}
const AWAY_MAX = 3600; // heroes earn for one hour at most while the game is closed
// Time away: play up to four minutes for real, then scale the haul for the rest.
function catchUp(sec) {
  sec = Math.min(sec, AWAY_MAX); const sum = { items: 0, gold: 0, maps: 0, orbs: 0, sec };
  for (const p of [...G.parties]) { if (p.next === 'rest' && runOf(p).phase !== 'map') continue; const real = Math.min(sec, 240); p.tally = { items: 0, gold: 0, xp: 0, maps: 0, kills: 0, orbs: {}, mats: {} };
    for (let t = 0; t < real; t += 1 / 15) { tickParty(p, 1 / 15); const w = runOf(p).world; if (w) w.events.length = 0; }
    const T = p.tally, k = p.next === 'rest' ? 0 : (sec - real) / real; delete p.tally; const mul = o => { const q = {}; for (const e in o) q[e] = Math.round(o[e] * k); return q; };
    if (k > 0) { const n = Math.round(T.items * k); for (let i = 0; i < Math.min(n, 30); i++) { const it = makeItem(mlvl(p.tier), rollRarity(0, .4)); if (looted(it)) stashAdd(it); } G.gold += Math.max(0, n - 30) * Math.ceil((2 + mlvl(p.tier)) * SELLQ); addTo(G.orbs, mul(T.orbs)); addTo(G.mats, mul(T.mats)); G.gold += Math.round(T.gold * k); p.clears += Math.round(T.maps * k); for (const h of heroesOf(p)) { if (h.guest) continue; giveXp(h, T.xp * k * .7); gemXp(h, T.xp * k * .7); h.clears += Math.round(T.maps * k); h.kills += Math.round(T.kills * k); } }
    sum.items += Math.round(T.items * (1 + k)); sum.gold += Math.round(T.gold * (1 + k)); sum.maps += Math.round(T.maps * (1 + k)); for (const o in T.orbs) sum.orbs += Math.round(T.orbs[o] * (1 + k)); }
  return sum;
}
function bestKey(h, it) { let b = null, g = -9; const base = calc(h).power; for (const k of keysFor(it)) { if (whyNot(h, it, k)) continue; const q = calc(wearing(h, it, k)).power / base - 1; if (q > g) { g = q; b = k; } } return [b, g]; }
function equip(h, it, want) { const key = want && !whyNot(h, it, want) ? want : bestKey(h, it)[0]; if (!key) return false; const i = G.stash.indexOf(it); if (i < 0) return false; G.stash.splice(i, 1); const back = o => { if (o) { o.tab = it.tab || 0; G.stash.push(o); } }; back(h.gear[key]); h.gear[key] = it; if (key === 'weapon' && !offFits(it, h.gear.offhand)) { back(h.gear.offhand); delete h.gear.offhand; } refresh(h); return true; }
function refresh(h) { const p = partyOf(h), r = p && RUNS.get(p.id); if (r && r.world && r.phase === 'map') { const S = groupStats(r.world.hs.map(e => e.hero)); r.world.hs.forEach((e, i) => { const f = e.life / e.S.life; e.S = S[i]; if (!e.down) e.life = Math.max(1, f * S[i].life); r.world.curse(e); }); } }
const gain = (h, it) => { const [k, g] = bestKey(h, it); return k ? g : -1; };
// Is this better than what any hero wears? Counts gear a hero is only a few attribute points short of, so a good find just out of reach is not sold by mistake
const NEARLY = 10; let upSig = '', upMemo = new Map();
function anyUpgrade(it) { const sig = G.heroes.map(h => [h.id, h.lvl, (h.tree || []).length, h.auto, mainGem(h) && mainGem(h).gem, ...Object.values(h.gear).map(i => i ? i.id + '.' + i.q + '.' + i.r + '.' + i.aff.map(a => a.k + a.v) : '')].join()).join('|'); if (sig !== upSig) { upSig = sig; upMemo = new Map(); }
  const key = it.id + '.' + it.q + '.' + it.r + '.' + it.aff.map(a => a.k + a.v); if (upMemo.has(key)) return upMemo.get(key); let yes = false;
  for (const h of G.heroes) { if (gain(h, it) > .005) { yes = true; break; } const r = reqs(it); for (const k of keysFor(it)) { if (k === 'offhand' && !offFits(h.gear.weapon, it)) continue; const w = wearing(h, it, k), a = attrs(w, it), miss = Object.keys(r).reduce((s, q) => s + Math.max(0, r[q] - a[q]), 0); if (miss > 0 && miss <= NEARLY && calc(Object.assign({}, w, { scaled: 1 })).power > calc(Object.assign({}, h, { scaled: 1 })).power * 1.005) { yes = true; break; } } if (yes) break; }
  upMemo.set(key, yes); return yes; }
function equipBest(h) { let n = 0; for (let pass = 0; pass < 2; pass++) for (const sl of ['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots', 'ring', 'ring', 'amulet']) { let b = null, g = .002; for (const it of G.stash) if (it.slot === sl) { if (sl === 'weapon' && h.gear.weapon && (KITS[it.wt].ai !== kitOf(h).ai || KITS[it.wt].cast !== kitOf(h).cast || (it.wt === 'bow') !== (h.gear.weapon.wt === 'bow'))) continue; const q = gain(h, it); if (q > g) { g = q; b = it; } } if (b) { equip(h, b); n++; } } return n; } // keeps the hero's fighting style
if (typeof module !== 'undefined') { Object.assign(globalThis, { DODGE, WARD, dodgeOf, GROUP_MAX, RES_TIER, resIn, DROPW, RN1, RN2, LOOKS, GROUPS, typeOf, MAPFIX, CLASSES, AFFIX, KITS, SLOTS, TYPES, kitOf, mainGem, GEMS }); module.exports = { scaleHero, guestLevel, hitRange, weaponStats, isLocal, reweigh, equip, whyNot, groupStats, groupScale, World, makeHero, makeParty, goHome, tickParty, catchUp, equipBest, runOf, newGame, upgrade, makeMap, launch, setGem, makeGem, gemNeed, gemXp, claimQuest, questState, GEMS, calc, makeItem, itemName, sellValue, shopNow, shopBuy, shopReroll, forgeItem, useOrb, reqs, typeOf, ORBS, AFFIX, HOOK, setG: g => G = g, RUNS, mlvl, rowsFor }; }
