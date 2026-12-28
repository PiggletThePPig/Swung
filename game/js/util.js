// =========================================================================
// Distance & Secret Achievement Cosmetic Unlocks
// =========================================================================
export const UNLOCK_TIERS = [
  { id: 'canyon',   roman: 'I',   name: 'Sunlit Canyon', minDist: 0,     accent: '#ffd93d' },
  { id: 'twilight', roman: 'II',  name: 'Neon Twilight', minDist: 1200,  accent: '#ff66cc' },
  { id: 'city',     roman: 'III', name: 'The City',      minDist: 2600,  accent: '#63e6dc' },
  { id: 'storm',    roman: 'IV',  name: 'The Storm',     minDist: 4200,  accent: '#ffca63' },
  { id: 'temples',  roman: 'V',   name: 'The Temples',   minDist: 6000,  accent: '#ffae52' },
  { id: 'beyond',   roman: 'VI',  name: 'Beyond',        minDist: 8000,  accent: '#a8f0ff' },
  { id: 'void',     roman: 'VII', name: 'The Void',      minDist: 10200, accent: '#b79cff' },
];

export const ACHIEVEMENTS = [
  { id: 'rocket_rider',       title: 'Blast Off!',          how: 'Found and launched the Secret Rocket under Start Island' },
  { id: 'broke_arm',          title: 'Broke Your Arm!',     how: 'Tried to grab an island while riding the Secret Rocket' },
  { id: 'rocket_cheater',     title: 'Cheater!',            how: 'Rode the Secret Rocket 15 times in a single Endless session' },
  { id: 'sky_high',           title: 'Sky High',            how: 'Soared 100m+ above the course in Endless' },
  { id: 'mach_swinger',       title: 'Mach Swinger',        how: 'Hit blazing swing momentum in Endless without the rocket' },
  { id: 'hyper_bolt',         title: 'Hypervelocity',       how: 'Maintained 89+ m/s for 800m in Endless without the rocket' },
  { id: 'flow_state',         title: 'Flow State',          how: 'Flowed 3,000m without dropping below 60 m/s in Endless' },
  { id: 'solved_game',        title: 'Solved the Game',     how: 'Flowed 8,000m without dropping below 60 m/s in Endless' },
  { id: 'cautious',           title: 'Cautious',            how: 'Traveled 300m in Endless while always holding an island with at least one hand' },
  { id: 'coward',             title: 'Coward',              how: 'Traveled 1,000m in Endless while always holding an island with at least one hand' },
  { id: 'halt_60',            title: 'Brick Wall',          how: 'Came to a dead halt from 60+ m/s' },
  { id: 'halt_100',           title: 'Unstoppable Force',   how: 'Came to a dead halt from 100+ m/s' },
  { id: 'honk_maniac',        title: 'Honk Maniac',         how: 'Honked the horn 15 times in one session' },
  { id: 'wrong_way',          title: 'Wrong Way!',          how: 'Swung 100m backwards behind Start Island in Endless' },
  { id: 'wrong_way_250',      title: 'Reverse Archmage',    how: 'Swung 250m backwards behind Start Island in Endless' },
  { id: 'bounce_triple',      title: 'Boing Boing Boing',   how: 'Hit launch pads 3 times in a single run' },
  { id: 'double_grab_hang',   title: 'Just Hanging Out',    how: 'Hung airborne with both arms attached for 12 seconds' },
  { id: 'void_diver',         title: 'Void Inspector',      how: 'Fell into the void 10 times' },
  { id: 'endless_out_island', title: 'Off the Beaten Path', how: 'Landed on top of an outer island in Endless' },
  { id: 'lone_hider',         title: 'Party of One',        how: 'Started a Hide & Seek match all by yourself' },
  { id: 'hns_out_island',     title: 'How\'d You Get Here?', how: 'Landed on a distant outer island in Hide & Seek' },
  { id: 'challenge_clear',    title: 'Summit Conqueror',    how: 'Cleared all 10 stages of Challenge Mode' },
  { id: 'challenge_clean',    title: 'Untouchable',         how: 'Beat Challenge Mode with 5 or fewer deaths' },
  { id: 'nice_try',           title: 'Nice Try!',           how: 'Tried to sneak around a needle in Challenge Mode' },
  { id: 'tag_winner',         title: 'Crown Champion',      how: 'Won a Crown Tag lobby by reaching 60 points' },
  { id: 'tag_rock_steal',     title: 'Rock Snatcher',       how: 'Stole the Crown through a shared rock in Tag' },
  { id: 'tag_ice_king',       title: 'Brain Freeze',        how: 'Got frozen solid while wearing the Crown in Tag' },
  { id: 'hns_seeker_win',     title: 'Master Seeker',       how: 'Won a Hide & Seek round as the Seeker' },
  { id: 'hns_hider_win',      title: 'Master of Shadows',   how: 'Survived and won a Hide & Seek round as a Hider' },
  { id: 'yoink_master',       title: 'YOINK!',              how: 'Grabbed another player in multiplayer' },
];

export const ACHIEVEMENT_MAP = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));

export const COLOR_ITEMS = [
  // I · Sunlit Canyon (Starter — 0m)
  { hex: '#38c3f2', name: 'Sky Blue',        tier: 'canyon',   minDist: 0 },
  { hex: '#f25ca8', name: 'Bubblegum Pink',  tier: 'canyon',   minDist: 0 },
  { hex: '#a86cff', name: 'Playful Purple',  tier: 'canyon',   minDist: 0 },

  // II · Neon Twilight (1,200m)
  { hex: '#00f5ff', name: 'Neon Cyan',       tier: 'twilight', minDist: 1200 },
  { hex: '#39ff14', name: 'Neon Lime',       tier: 'twilight', minDist: 1200 },
  { hex: '#ff1ec8', name: 'Neon Magenta',    tier: 'twilight', minDist: 1200 },
  { hex: '#4e2778', name: 'Twilight Purple', tier: 'twilight', minDist: 1200 },
  { hex: '#a83279', name: 'Dusk Pink',       tier: 'twilight', minDist: 1200 },

  // III · The City (2,600m)
  { hex: '#a7cbc9', name: 'Office Mint',     tier: 'city',     minDist: 2600 },
  { hex: '#9db8cf', name: 'Cubicle Blue',    tier: 'city',     minDist: 2600 },
  { hex: '#b8926e', name: 'Light Brown',     tier: 'city',     minDist: 2600 },
  { hex: '#f4f6f8', name: 'Paper White',     tier: 'city',     minDist: 2600 },
  { hex: '#f5ebd6', name: 'Warm Cream',      tier: 'city',     minDist: 2600 },

  // IV · The Storm (4,200m)
  { hex: '#1e3a4c', name: 'Storm Blue',      tier: 'storm',    minDist: 4200 },
  { hex: '#5e6c75', name: 'Thunder Gray',    tier: 'storm',    minDist: 4200 },
  { hex: '#2d6a47', name: 'Forest Green',    tier: 'storm',    minDist: 4200 },

  // V · The Temples (6,000m)
  { hex: '#9e6b4f', name: 'Temple Brown',    tier: 'temples',  minDist: 6000 },
  { hex: '#ebb838', name: 'Temple Gold',     tier: 'temples',  minDist: 6000, metallic: true },
  { hex: '#d95f59', name: 'Temple Red',      tier: 'temples',  minDist: 6000 },

  // VI · Beyond (8,000m)
  { hex: '#f6b8e8', name: 'Dream Pink',      tier: 'beyond',   minDist: 8000 },
  { hex: '#9ee8ff', name: 'Dream Blue',      tier: 'beyond',   minDist: 8000 },
  { hex: '#9cf7dd', name: 'Aurora Mint',     tier: 'beyond',   minDist: 8000 },

  // VII · The Void (10,200m)
  { hex: '#000000', name: 'Pitch Black',     tier: 'void',     minDist: 10200, noReflect: true },

  // Secret Achievement Colors (23 mystery unlocks — hardest achievements radiate a special glow!)
  { hex: '#ff5a1f', name: 'Rocket Orange',    achId: 'rocket_rider' },
  { hex: '#134074', name: 'X-Ray Cobalt',     achId: 'broke_arm' },
  { hex: '#ccff00', name: 'Glitch Acid',      achId: 'rocket_cheater',     glow: '#ccff00' },
  { hex: '#1f75fe', name: 'Stratosphere',     achId: 'sky_high',           glow: '#38bdf8' },
  { hex: '#ffe629', name: 'Volt Yellow',      achId: 'mach_swinger' },
  { hex: '#dcfbff', name: 'Plasma Aura',      achId: 'hyper_bolt',         metallic: true, glow: '#00f0ff' },
  { hex: '#ff6ec7', name: 'Flow Lotus',       achId: 'flow_state',         metallic: true, glow: '#ff66d9' },
  { hex: '#ffffff', name: 'Prismatic',        achId: 'solved_game',        metallic: true, glow: '#7df9ff', rainbow: true },
  { hex: '#e9c46a', name: 'Safety Amber',     achId: 'cautious' },
  { hex: '#fff3b0', name: 'Chicken Cream',    achId: 'coward',             glow: '#ffe066' },
  { hex: '#e63946', name: 'Brake Red',        achId: 'halt_60' },
  { hex: '#fff4d6', name: 'Supernova White',  achId: 'halt_100',           metallic: true, glow: '#ff9500' },
  { hex: '#ff6b6b', name: 'Confetti Coral',   achId: 'honk_maniac' },
  { hex: '#00c9a7', name: 'Reverse Teal',     achId: 'wrong_way' },
  { hex: '#00ffd5', name: 'Chrono Teal',      achId: 'wrong_way_250',      metallic: true, glow: '#00ffd5' },
  { hex: '#ff2e88', name: 'Bounce Berry',     achId: 'bounce_triple' },
  { hex: '#7bb661', name: 'Canopy Moss',      achId: 'double_grab_hang' },
  { hex: '#b81d38', name: 'Splat Crimson',    achId: 'void_diver' },
  { hex: '#ff5e7e', name: 'Horizon Coral',    achId: 'endless_out_island' },
  { hex: '#6d4aff', name: 'Phantom Violet',   achId: 'lone_hider' },
  { hex: '#1b0b38', name: 'Abyssal Starlight',achId: 'hns_out_island',     glow: '#c084fc' },
  { hex: '#d4e2ee', name: 'Summit Silver',    achId: 'challenge_clear',    metallic: true },
  { hex: '#6e0d25', name: 'Obsidian Ruby',    achId: 'challenge_clean',    metallic: true, glow: '#ff2e55' },
  { hex: '#ff9f1c', name: 'Bandit Amber',     achId: 'nice_try' },
  { hex: '#ffd700', name: 'Royal Gold',       achId: 'tag_winner',         metallic: true, glow: '#ffd700' },
  { hex: '#00e08e', name: 'Electric Jade',    achId: 'tag_rock_steal' },
  { hex: '#7ce8ff', name: 'Glacier Ice',      achId: 'tag_ice_king' },
  { hex: '#d946ef', name: 'Seeker Fuchsia',   achId: 'hns_seeker_win' },
  { hex: '#241b47', name: 'Shadow Indigo',    achId: 'hns_hider_win' },
  { hex: '#ff825c', name: 'Sunset Tangerine', achId: 'yoink_master' },
];

export const HAT_ITEMS = [
  // I · Sunlit Canyon (Starter — 0m)
  { id: 'none',        name: 'No Hat',            icon: '⭕', tier: 'canyon',   minDist: 0,     desc: 'Clean & streamlined.' },
  { id: 'duck',        name: 'Rubber Duck',       icon: '🦆', tier: 'canyon',   minDist: 0,     desc: 'Glossy yellow bath-time co-pilot.' },
  { id: 'party',       name: 'Party Hat',         icon: '🎉', tier: 'canyon',   minDist: 0,     desc: 'Festive cone with a sunny pom-pom.' },
  { id: 'propeller',   name: 'Propeller Beanie',  icon: '🧢', tier: 'canyon',   minDist: 0,     desc: 'Spins faster the quicker you swing!' },

  // II · Neon Twilight (1,200m)
  { id: 'viking',      name: 'Viking Helmet',     icon: '⚔️', tier: 'twilight', minDist: 1200,  desc: 'Steel dome with curved battle horns.' },
  { id: 'top',         name: 'Top Hat',           icon: '🎩', tier: 'twilight', minDist: 1200,  desc: 'Distinguished vertical silhouette.' },
  { id: 'antenna',     name: 'Antennae',          icon: '📡', tier: 'twilight', minDist: 1200,  desc: 'Glowing twin feelers tuned to dusk.' },

  // III · The City (2,600m)
  { id: 'cone',        name: 'Traffic Cone',      icon: '🚧', tier: 'city',     minDist: 2600,  desc: 'High-visibility street cone chic.' },
  { id: 'plunger',     name: 'Plunger',           icon: '🚽', tier: 'city',     minDist: 2600,  desc: 'Suctioned securely to the cranium.' },
  { id: 'chef',        name: 'Chef Hat',          icon: '👨‍🍳', tier: 'city',     minDist: 2600,  desc: 'Fluffy multi-puff pleated toque.' },

  // IV · The Storm (4,200m)
  { id: 'fisher',      name: 'Fisher Hat',        icon: '🎣', tier: 'storm',    minDist: 4200,  desc: 'Yellow rain-slicker sou\'wester.' },
  { id: 'captain',     name: 'Captain Hat',       icon: '⚓', tier: 'storm',    minDist: 4200,  desc: 'Weathered sea-captain peaked cap.' },
  { id: 'umbrella',    name: 'Umbrella Hat',      icon: '☂️', tier: 'storm',    minDist: 4200,  desc: 'Hands-free monsoon canopy.' },

  // V · The Temples (6,000m)
  { id: 'bamboo',      name: 'Bamboo Hat',        icon: '🎋', tier: 'temples',  minDist: 6000,  desc: 'Wide woven conical traveler hat.' },
  { id: 'golf',        name: 'Scottish Golf Hat', icon: '⛳', tier: 'temples',  minDist: 6000,  desc: 'Plaid tam o\' shanter with a pom.' },
  { id: 'bonsai',      name: 'Autumn Bonsai',     icon: '🍁', tier: 'temples',  minDist: 6000,  desc: 'A tiny glowing maple tree on your head.' },

  // VI · Beyond (8,000m)
  { id: 'halo',        name: 'Angel Halo',        icon: '😇', tier: 'beyond',   minDist: 8000,  desc: 'Luminous golden ring hovering overhead.' },
  { id: 'horns',       name: 'Devil Horns',       icon: '😈', tier: 'beyond',   minDist: 8000,  desc: 'Curved crimson trouble-maker horns.' },
  { id: 'cloud',       name: 'Floating Cloud',    icon: '☁️', tier: 'beyond',   minDist: 8000,  desc: 'Your own personal drifting cloud.' },

  // VII · The Void (10,200m)
  { id: 'void_eye',        name: 'Floating Eye',      icon: '👁️', tier: 'void',     minDist: 10200, desc: 'An unblinking watcher from the abyss.', glow: '#b79cff' },

  // Secret Achievement Hats (23 mystery unlocks — elite feats glow!)
  { id: 'astronaut',       name: 'Astro Helmet',      icon: '👩‍🚀', achId: 'rocket_rider',       desc: 'Glossy gold-visor space dome.' },
  { id: 'stunt_helmet',    name: 'Stunt Helmet',      icon: '⛑️', achId: 'broke_arm',          desc: 'Cracked daredevil dome for rocket mishaps.' },
  { id: 'siren',           name: 'Cheater Siren',     icon: '🚨', achId: 'rocket_cheater',     desc: 'Spinning red-and-blue rooftop warning beacon.', glow: '#ff425e' },
  { id: 'aviator',         name: 'Aviator Cap',       icon: '🥽', achId: 'sky_high',           desc: 'Leather pilot cap with brass goggles.', glow: '#38bdf8' },
  { id: 'lightning',       name: 'Bolt Crest',        icon: '⚡', achId: 'mach_swinger',       desc: 'Crackling twin electric thunderbolts.' },
  { id: 'overdrive_bolts', name: 'Overdrive Halo',    icon: '🌩️', achId: 'hyper_bolt',         desc: 'Orbiting storm ring of hyper-charged plasma bolts!', glow: '#00f0ff' },
  { id: 'flow_halo',       name: 'Zenith Flow',       icon: '☯️', achId: 'flow_state',         desc: 'Levitating yin-yang core wrapped in orbiting flow rings!', glow: '#ff66d9' },
  { id: 'prism_crown',     name: 'Ascended Prism',    icon: '💎', achId: 'solved_game',        desc: 'Iridescent celestial prism & spinning holographic astrolabe!', glow: '#7df9ff', rainbow: true },
  { id: 'hard_hat',        name: 'Hard Hat',          icon: '👷', achId: 'cautious',           desc: 'Ribbed safety helmet for careful climbers.' },
  { id: 'chicken',         name: 'Chicken Hat',       icon: '🐔', achId: 'coward',             desc: 'A proud little chicken perched safely up top.', glow: '#ffe066' },
  { id: 'stop_sign',       name: 'Stop Sign',         icon: '🛑', achId: 'halt_60',            desc: 'Full emergency brake right on your forehead.' },
  { id: 'impact_halo',     name: 'Impact Halo',       icon: '💥', achId: 'halt_100',           desc: 'Radiant supernova shockwave & spinning dizzy stars!', glow: '#ff9500' },
  { id: 'jester',          name: 'Jester Cap',        icon: '🃏', achId: 'honk_maniac',        desc: 'Three-point bell cap for loud legends.' },
  { id: 'wizard',          name: 'Wizard Hat',        icon: '🧙', achId: 'wrong_way',          desc: 'Star-studded arcane spire with a bend.' },
  { id: 'archmage',        name: 'Archmage Hat',      icon: '🔮', achId: 'wrong_way_250',      desc: 'Arcane prestige wizard spire with orbiting rune crystals!', glow: '#00ffd5' },
  { id: 'spring',          name: 'Boing Spring',      icon: '🌀', achId: 'bounce_triple',      desc: 'Coiled chrome spring with a star topper.' },
  { id: 'sprout',          name: 'Daisy Sprout',      icon: '🌱', achId: 'double_grab_hang',   desc: 'A cheerful blooming daisy growing up top.' },
  { id: 'bandage',         name: 'Bonk Wrap',         icon: '🩹', achId: 'void_diver',         desc: 'For frequent flyers of the abyss.' },
  { id: 'explorer',        name: 'Explorer Hat',      icon: '🧭', achId: 'endless_out_island', desc: 'Safari pith helmet with brass compass crest.' },
  { id: 'ghost',           name: 'Lil\' Phantom',     icon: '👻', achId: 'lone_hider',         desc: 'A tiny floating spooky buddy.' },
  { id: 'cosmic_crown',    name: 'Cosmic Crown',      icon: '🌌', achId: 'hns_out_island',     desc: 'Orbiting ringed nebula planet & starlight halo.', glow: '#c084fc' },
  { id: 'trophy',          name: 'Summit Trophy',     icon: '🏆', achId: 'challenge_clear',    desc: 'Gleaming gold chalice of precision.' },
  { id: 'kabuto',          name: 'Samurai Kabuto',    icon: '⛩️', achId: 'challenge_clean',    desc: 'Lacquered crest helmet for clean runners.', glow: '#ff2e55' },
  { id: 'bandit',          name: 'Sneaky Beanie',     icon: '🦝', achId: 'nice_try',           desc: 'Striped burglar knit for shortcut artists.' },
  { id: 'royal_crown',     name: 'Royal Mini Crown',  icon: '👑', achId: 'tag_winner',         desc: 'Jeweled miniature crown of Tag royalty.', glow: '#ffd700' },
  { id: 'ninja',           name: 'Ninja Headband',    icon: '🗡️', achId: 'tag_rock_steal',     desc: 'Midnight band with fluttering crimson tails.' },
  { id: 'snowman',         name: 'Mini Snowman',      icon: '⛄', achId: 'tag_ice_king',       desc: 'A chilly little snowman riding shotgun.' },
  { id: 'detective',       name: 'Deerstalker',       icon: '🕵️', achId: 'hns_seeker_win',     desc: 'Classic tweed cap for keen Void hunters.' },
  { id: 'bush',            name: 'Stealth Bush',      icon: '🌿', achId: 'hns_hider_win',      desc: 'Definitely just an ordinary shrub.' },
  { id: 'cowboy',          name: 'Cowboy Hat',        icon: '🤠', achId: 'yoink_master',       desc: 'Curved-brim lasso hat for bold yoinkers.' },
];

export const COLORS = COLOR_ITEMS.map(c => c.hex);
export const HATS = HAT_ITEMS.map(h => [h.id, h.name]);

export function getColorInfo(hex) {
  const lc = String(hex || '').toLowerCase();
  return COLOR_ITEMS.find(c => c.hex.toLowerCase() === lc) || COLOR_ITEMS[0];
}
export function getHatInfo(id) {
  return HAT_ITEMS.find(h => h.id === id) || HAT_ITEMS[0];
}
export function getTierInfo(tierId) {
  return UNLOCK_TIERS.find(t => t.id === tierId) || UNLOCK_TIERS[0];
}
export function isItemUnlocked(item, bestDist = 0, achievements = null) {
  if (!item) return true;
  if (item.achId) return !!(achievements && achievements[item.achId]);
  return (Number(bestDist) || 0) >= (item.minDist || 0);
}
export function getUnlockHowText(item) {
  if (!item) return 'Starter';
  if (item.achId) {
    const a = ACHIEVEMENT_MAP[item.achId];
    return a ? a.how : 'Secret unlock';
  }
  if (!item.minDist) return 'Starter cosmetic';
  const tier = getTierInfo(item.tier);
  return `Reached ${item.minDist.toLocaleString('en-US')}m in Endless (${tier.name})`;
}
export function isColorUnlocked(hex, bestDist, achievements = null) {
  return isItemUnlocked(getColorInfo(hex), bestDist, achievements);
}
export function isHatUnlocked(id, bestDist, achievements = null) {
  return isItemUnlocked(getHatInfo(id), bestDist, achievements);
}

const A = ['Floppy', 'Squishy', 'Stretchy', 'Bouncy', 'Wobbly', 'Chaotic', 'Reckless', 'Sassy', 'Cocky', 'Zippy', 'Sir', 'Lil', 'Captain', 'Turbo', 'Sneaky', 'Mega'];
const B = ['Swinger', 'Swingsalot', 'Yoinker', 'Dangler', 'Flinger', 'Gremlin', 'Goober', 'Wobbler', 'Rascal', 'Menace', 'Bandit', 'Boinger', 'Slingshot', 'Tarzan', 'Splat', 'Legend'];

export function randomName() {
  return A[Math.floor(Math.random() * A.length)] + ' ' + B[Math.floor(Math.random() * B.length)];
}

export function randomCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = '';
  for (let i = 0; i < 4; i++) s += L[Math.floor(Math.random() * L.length)];
  return s;
}

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const DEATH_LINES = [
  'forgot how gravity works',
  'thought they could fly',
  'missed. badly.',
  'let go at the worst possible second',
  'stretched their luck too far',
  'took the express elevator down',
  'whiffed the grab completely',
  'found the bottom of the map',
  'trusted the wrong rock',
  'tried to hug the void',
  'ran out of arm',
  'had a certified skill issue',
];
const YOINK_DEATH = [
  'got yoinked into the abyss by',
  'was casually tossed off the map by',
  'got out-swung by',
  'was donated to the void by',
  'got baited straight into nothingness by',
];
export function deathLine() { return DEATH_LINES[Math.floor(Math.random() * DEATH_LINES.length)]; }
export function yoinkDeathLine() { return YOINK_DEATH[Math.floor(Math.random() * YOINK_DEATH.length)]; }
