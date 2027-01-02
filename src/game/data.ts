import type {
  BrowStyle,
  EyeExpression,
  FacialHair,
  Gang,
  GangAccessory,
  GangId,
  Gender,
  GrudgeTag,
  HairStyle,
  HeritageCode,
  IrisToneId,
  JobDef,
  MouthExpression,
  NpcTrait,
  OriginType,
  OutfitStyle,
  PrisonGangId,
  PrisonJobId,
  VehicleDef,
  WeaponDef,
  WorldNewsItem,
  ZoneType,
} from './types';

export const GRID_SIZE = 24;
export const STORAGE_KEY = 'block_to_brick_full_v3';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const MONTH_ZODIAC_SIGNS: ReadonlyArray<{ month: number; name: string; symbol: string }> = [
  { month: 1, name: 'Capricorn', symbol: '♑' },
  { month: 2, name: 'Aquarius', symbol: '♒' },
  { month: 3, name: 'Pisces', symbol: '♓' },
  { month: 4, name: 'Aries', symbol: '♈' },
  { month: 5, name: 'Taurus', symbol: '♉' },
  { month: 6, name: 'Gemini', symbol: '♊' },
  { month: 7, name: 'Cancer', symbol: '♋' },
  { month: 8, name: 'Leo', symbol: '♌' },
  { month: 9, name: 'Virgo', symbol: '♍' },
  { month: 10, name: 'Libra', symbol: '♎' },
  { month: 11, name: 'Scorpio', symbol: '♏' },
  { month: 12, name: 'Sagittarius', symbol: '♐' },
];

export const GENDERS: Array<{ id: Gender; label: string; subj: string; obj: string; poss: string }> = [
  { id: 'man', label: 'Man', subj: 'he', obj: 'him', poss: 'his' },
  { id: 'woman', label: 'Woman', subj: 'she', obj: 'her', poss: 'her' },
  { id: 'non-binary', label: 'Non-Binary', subj: 'they', obj: 'them', poss: 'their' },
];

export const MALE_HAIR_STYLES: HairStyle[] = [
  'waves',
  'fade',
  'taper',
  'hightop',
  'buzz',
  'slick',
  'edgar',
  'mohawk',
  'mullet',
  'bald',
];
export const UNISEX_HAIR_STYLES: HairStyle[] = [
  'braids',
  'cornrows',
  'locs',
  'twists',
  'afro',
  'shag',
];
export const FEMALE_HAIR_STYLES: HairStyle[] = [
  'bob',
  'ponytail',
  'long',
  'puff',
  'buns',
  'pixie',
  'curly',
];

export const HAIR_STYLES: HairStyle[] = [
  ...MALE_HAIR_STYLES,
  ...UNISEX_HAIR_STYLES,
  ...FEMALE_HAIR_STYLES,
];

export function hairPoolForGender(gender: Gender): HairStyle[] {
  if (gender === 'woman') return [...FEMALE_HAIR_STYLES, ...UNISEX_HAIR_STYLES];
  if (gender === 'man') return [...MALE_HAIR_STYLES, ...UNISEX_HAIR_STYLES];
  return [...HAIR_STYLES];
}

export const FACIAL_HAIRS: FacialHair[] = ['none', 'stubble', 'goatee', 'beard', 'mustache'];

export const OUTFIT_STYLES: Array<{ id: OutfitStyle; label: string }> = [
  { id: 'tee', label: 'Tee' },
  { id: 'tank', label: 'Tank' },
  { id: 'flannel', label: 'Flannel' },
  { id: 'bomber', label: 'Bomber' },
  { id: 'track', label: 'Track' },
  { id: 'hoodie', label: 'Hoodie' },
];

export const GANG_ACCESSORIES: Array<{ id: GangAccessory; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'cap', label: 'Cap' },
  { id: 'durag', label: 'Durag' },
  { id: 'head_bandana', label: 'Head Band' },
  { id: 'neck_bandana', label: 'Neck Band' },
];

export const EYE_COLOR_OPTIONS: Array<{ id: IrisToneId; label: string; hex: string }> = [
  { id: 'espresso', label: 'Espresso', hex: '#2c1d16' },
  { id: 'warm_brown', label: 'Warm Brown', hex: '#523420' },
  { id: 'hazel', label: 'Hazel', hex: '#604e27' },
  { id: 'amber', label: 'Amber', hex: '#704b20' },
  { id: 'steel_blue', label: 'Steel Blue', hex: '#3c5a70' },
  { id: 'moss_green', label: 'Moss Green', hex: '#3d5c45' },
];

export const EYE_EXPR_OPTIONS: Array<{ id: EyeExpression; label: string }> = [
  { id: 'steady', label: 'Steady' },
  { id: 'focused', label: 'Focused' },
  { id: 'sharp', label: 'Sharp' },
  { id: 'wide', label: 'Wide' },
  { id: 'weary', label: 'Weary' },
];

export const BROW_STYLE_OPTIONS: Array<{ id: BrowStyle; label: string }> = [
  { id: 'flat', label: 'Flat' },
  { id: 'arched', label: 'Arched' },
  { id: 'angled_stern', label: 'Stern' },
  { id: 'thick_steady', label: 'Thick' },
  { id: 'raised_skeptic', label: 'Skeptic' },
];

export const MOUTH_EXPR_OPTIONS: Array<{ id: MouthExpression; label: string }> = [
  { id: 'calm', label: 'Calm' },
  { id: 'firm_set', label: 'Firm' },
  { id: 'smirk', label: 'Smirk' },
  { id: 'slight_smile', label: 'Smile' },
  { id: 'tense', label: 'Tense' },
];

export const OUTFIT_COLORS: Array<{ id: string; label: string; hex: string }> = [
  { id: 'charcoal', label: 'Charcoal', hex: '#2a2d34' },
  { id: 'obsidian', label: 'Washed Black', hex: '#1e1f24' },
  { id: 'navy', label: 'Slate Navy', hex: '#273447' },
  { id: 'olive', label: 'Olive Drab', hex: '#384231' },
  { id: 'denim', label: 'Faded Denim', hex: '#3e536b' },
  { id: 'bone', label: 'Bone White', hex: '#c8c3b6' },
  { id: 'oxblood', label: 'Oxblood', hex: '#52292d' },
  { id: 'espresso', label: 'Espresso', hex: '#3d2f27' },
];

export interface HairColorOption {
  id: string;
  label: string;
  hex: string;
  dyed: boolean;
  /** Optional 3-stop gradient (top -> mid -> tips) for special gradient dyes */
  gradient?: [string, string, string];
  gradientCss?: string;
}

export const HAIR_COLORS: HairColorOption[] = [
  // Blacks
  { id: 'jet', label: 'Jet Black', hex: '#141213', dyed: false },
  { id: 'soft_black', label: 'Soft Black', hex: '#231e1d', dyed: false },
  // Browns
  { id: 'espresso', label: 'Espresso', hex: '#2e1d16', dyed: false },
  { id: 'dark_brown', label: 'Dark Brown', hex: '#42291c', dyed: false },
  { id: 'chestnut', label: 'Chestnut', hex: '#5f3923', dyed: false },
  { id: 'light_brown', label: 'Light Brown', hex: '#825536', dyed: false },
  // Blondes (4 distinct shades)
  { id: 'platinum', label: 'Platinum Blonde', hex: '#e2dfd0', dyed: true },
  { id: 'blonde', label: 'Blonde', hex: '#c8a048', dyed: false },
  { id: 'strawberry', label: 'Strawberry Blonde', hex: '#c98254', dyed: false },
  { id: 'sandy', label: 'Sandy Blonde', hex: '#b69c72', dyed: false },
  // Bold Dyes
  { id: 'red', label: 'Red', hex: '#a32424', dyed: true },
  { id: 'green', label: 'Green', hex: '#1f7044', dyed: true },
  { id: 'orange', label: 'Orange', hex: '#cc5b1a', dyed: true },
  // Special Gradient
  {
    id: 'sunset_fade',
    label: 'Sunset Fade',
    hex: 'gradient:sunset',
    dyed: true,
    gradient: ['#c42b47', '#e07a2f', '#f0cb54'],
    gradientCss: 'linear-gradient(135deg, #c42b47 0%, #e07a2f 52%, #f0cb54 100%)',
  },
];

export const NATURAL_HAIR_COLORS = ['#141213', '#231e1d', '#2e1d16', '#42291c', '#5f3923'];

export function getHairColorEntry(value?: string): HairColorOption | undefined {
  if (!value) return undefined;
  return HAIR_COLORS.find((c) => c.hex === value || c.id === value);
}

export function getHairSwatchBackground(hc: HairColorOption): string {
  return hc.gradientCss ?? hc.hex;
}

export const MUSCLE_META: Array<{ id: 'chest' | 'lats' | 'arms' | 'legs' | 'core'; label: string; exercise: string; caliExercise: string; penalty: string }> = [
  { id: 'chest', label: 'Chest', exercise: 'Bench Press', caliExercise: 'Push-Ups', penalty: 'shoulder / ribs' },
  { id: 'lats', label: 'Lats', exercise: 'Weighted Pull-Ups', caliExercise: 'Pull-Up Bar', penalty: 'back / shoulder' },
  { id: 'arms', label: 'Arms', exercise: 'Curls & Dips', caliExercise: 'Diamond Push-Ups', penalty: 'wrist / shoulder' },
  { id: 'legs', label: 'Legs', exercise: 'Squat Rack', caliExercise: 'Jump Squats', penalty: 'knee / ankle' },
  { id: 'core', label: 'Core', exercise: 'Deadlift & Planks', caliExercise: 'Leg Raises', penalty: 'back / ribs' },
];

export const SKIN_TONES = ['#edd0ba', '#d4a882', '#c4926a', '#9c6f44', '#6e4427', '#3d2415'];

export const NICKNAME_PREFIXES = ['Lil', 'Big', 'Young', 'Baby', 'Slick', 'Ghost', 'Red', 'Twin', 'Smoke', 'Brick', 'Cuz', 'Unc', 'Bo', 'Tre', 'Deuce'];
export const SCAR_NICKNAMES = ['Stitches', 'Half-Ear', 'Lucky', 'Scar', 'Two-Tone'];

export const HERITAGE_META: Record<
  HeritageCode,
  {
    label: string;
    skins: string[];
    skinRange: [string, string];
    maleNames: string[];
    femaleNames: string[];
    neutralNames: string[];
    lastNames: string[];
  }
> = {
  blk_us: {
    label: 'Black American',
    skins: ['#9c6f44', '#7d4f2b', '#52321d', '#3d2415'],
    skinRange: ['#3d2415', '#9c6f44'],
    maleNames: ['Devon', 'Marcus', 'Trevor', 'Darius', 'Andre', 'Lamont', 'Malik', 'Terrell', 'Isaiah', 'Jermaine', 'Kendrick', 'Deshawn', 'Raymond', 'Caleb', 'Vernon', 'Clarence', 'Reggie', 'Donovan', 'Damien', 'Antwan', 'Rodney', 'Cedric', 'Tyrone', 'Jalen'],
    femaleNames: ['Keisha', 'Monique', 'Tamika', 'Simone', 'Imani', 'Tasha', 'Brianna', 'Ebony', 'Destiny', 'Aliyah', 'Jasmine', 'Nia', 'Camille', 'Denise', 'Yolanda', 'Maya', 'Crystal', 'Latoya', 'Shay', 'Naomi'],
    neutralNames: ['Jordan', 'Taylor', 'Devon', 'Shay', 'Dominique', 'Casey'],
    lastNames: ['Washington', 'Brooks', 'Jackson', 'Carter', 'Robinson', 'Harris', 'Mitchell', 'Jenkins', 'Freeman', 'Banks', 'Coleman', 'Greene', 'Bell', 'Grant', 'Ford', 'Sanders', 'Powell', 'Bryant'],
  },
  lat_mx: {
    label: 'Mexican / Chicano',
    skins: ['#d4a882', '#c4926a', '#a87043', '#8c5d3c'],
    skinRange: ['#8c5d3c', '#d4a882'],
    maleNames: ['Mateo', 'Diego', 'Carlos', 'Hector', 'Jesus', 'Rafael', 'Emilio', 'Marco', 'Julio', 'Oscar', 'Angel', 'Javier', 'Tomas', 'Luis', 'Cesar', 'Ruben', 'Victor', 'Dante'],
    femaleNames: ['Sofia', 'Camila', 'Marisol', 'Elena', 'Rosa', 'Valeria', 'Lucia', 'Paloma', 'Yesenia', 'Bianca', 'Daniela', 'Carmen', 'Gabriela', 'Natalya'],
    neutralNames: ['Angel', 'Cruz', 'Ariel', 'Guadalupe', 'Alex'],
    lastNames: ['Morales', 'Delgado', 'Castro', 'Vargas', 'Mendoza', 'Ortiz', 'Silva', 'Cruz', 'Reyes', 'Torres', 'Romero', 'Navarro', 'Rios', 'Salazar', 'Guerrero', 'Herrera'],
  },
  lat_cb: {
    label: 'Afro-Caribbean / Cuban',
    skins: ['#c4926a', '#9c6f44', '#6e4427', '#4a2c18'],
    skinRange: ['#4a2c18', '#c4926a'],
    maleNames: ['Rafael', 'Luis', 'Yandel', 'Angel', 'Marco', 'Carlos', 'Emilio', 'Julio', 'Javier', 'Dante', 'Victor', 'Ruben'],
    femaleNames: ['Jazmin', 'Camila', 'Nadia', 'Lissette', 'Sofia', 'Bianca', 'Daniela', 'Carmen', 'Paloma', 'Rosa'],
    neutralNames: ['Angel', 'Cruz', 'Ari', 'Sam'],
    lastNames: ['Rivera', 'Rosario', 'Colon', 'Peralta', 'Baez', 'Vargas', 'Cordero', 'Castro', 'Reyes', 'Torres'],
  },
  wht_us: {
    label: 'White / European',
    skins: ['#edd0ba', '#e6bc98', '#c99d7d'],
    skinRange: ['#c99d7d', '#edd0ba'],
    maleNames: ['Mason', 'Connor', 'Logan', 'Wyatt', 'Ethan', 'Ryan', 'Kyle', 'Travis', 'Dustin', 'Garrett', 'Cole', 'Cody', 'Nathan', 'Tyler', 'Brett', 'Austin', 'Graham'],
    femaleNames: ['Hannah', 'Chloe', 'Megan', 'Lauren', 'Ashley', 'Courtney', 'Brooke', 'Taylor', 'Madison', 'Haley', 'Amber', 'Samantha', 'Rachel'],
    neutralNames: ['Taylor', 'Casey', 'Riley', 'Morgan', 'Quinn', 'Jamie'],
    lastNames: ['Miller', 'Davis', 'Wilson', 'Moore', 'Taylor', 'Anderson', 'Thomas', 'White', 'Clark', 'Lewis', 'Hall', 'Allen', 'Young', 'King', 'Wright'],
  },
  asn: {
    label: 'East / SE Asian',
    skins: ['#ebd0b5', '#e2c09d', '#d4ad86'],
    skinRange: ['#d4ad86', '#ebd0b5'],
    maleNames: ['Kenji', 'David', 'Kevin', 'Eric', 'Jason', 'Daniel', 'Ryan', 'Minh', 'Taro'],
    femaleNames: ['Mei', 'Grace', 'Chloe', 'Mina', 'Sora', 'Lina', 'Hana', 'Jisoo'],
    neutralNames: ['Kai', 'Sora', 'Ren', 'Jules'],
    lastNames: ['Kim', 'Chen', 'Nguyen', 'Tanaka', 'Wong', 'Lin', 'Park', 'Tran', 'Pham', 'Cho'],
  },
  sa: {
    label: 'South Asian',
    skins: ['#bd8c64', '#9a6842', '#6e4427'],
    skinRange: ['#6e4427', '#bd8c64'],
    maleNames: ['Arjun', 'Dev', 'Rohan', 'Vikram', 'Kiran', 'Sameer', 'Ravi'],
    femaleNames: ['Priya', 'Ananya', 'Neha', 'Maya', 'Zara', 'Kavya', 'Diya'],
    neutralNames: ['Dev', 'Kiran', 'Arya'],
    lastNames: ['Patel', 'Shah', 'Singh', 'Kumar', 'Mehta', 'Nair', 'Rao', 'Desai'],
  },
  afr: {
    label: 'West / Southern African',
    skins: ['#7a4c2d', '#52321d', '#2e1a10'],
    skinRange: ['#2e1a10', '#7a4c2d'],
    maleNames: ['Kojo', 'Kwame', 'Tobi', 'Emeka', 'Samuel', 'Hosea', 'Kofi', 'Tunde', 'Chidi'],
    femaleNames: ['Amara', 'Zainab', 'Naledi', 'Grace', 'Zuri', 'Amina', 'Sade'],
    neutralNames: ['Tobi', 'Seyi', 'Bolu'],
    lastNames: ['Mensah', 'Okafor', 'Diallo', 'Ndlovu', 'Mokoena', 'Adeyemi', 'Boateng', 'Kamau', 'Bello'],
  },
  mix: {
    label: 'Mixed / Multiracial',
    skins: ['#d4a882', '#bd8c64', '#9c6f44', '#7d4f2b'],
    skinRange: ['#6e4427', '#d4a882'],
    maleNames: ['Zion', 'Noah', 'Roman', 'Devon', 'Mateo', 'Cole', 'Malik', 'Damien'],
    femaleNames: ['Maya', 'Aria', 'Sienna', 'Simone', 'Nadia', 'Elena', 'Camille', 'Bianca'],
    neutralNames: ['Jordan', 'Kai', 'Zion', 'Riley', 'Morgan', 'Taylor'],
    lastNames: ['Ellis', 'Price', 'Reed', 'Vance', 'Cross', 'Mercer', 'Banks', 'Brooks', 'Morales'],
  },
};

export const ORIGINS: Array<{
  id: OriginType;
  label: string;
  blurb: string;
  cash: number;
  bank: number;
  hp: number;
  clout: number;
  stress: number;
  bond: number;
  familyRoles: string[];
  allowsStartCrew: boolean;
}> = [
  {
    id: 'two-parent',
    label: 'Two-Parent',
    blurb: 'Steady roof · +$1,200 cash · $800 bank · high bond',
    cash: 1200,
    bank: 800,
    hp: 100,
    clout: 6,
    stress: 10,
    bond: 72,
    familyRoles: ['Mother', 'Father'],
    allowsStartCrew: false,
  },
  {
    id: 'single parent',
    label: 'Single Parent',
    blurb: 'Tight bills · balanced grit · loyal household',
    cash: 800,
    bank: 250,
    hp: 96,
    clout: 12,
    stress: 18,
    bond: 66,
    familyRoles: ['Mother', 'Younger Sibling'],
    allowsStartCrew: true,
  },
  {
    id: 'aunty/grandma',
    label: 'Aunty / Grandma',
    blurb: 'Warm kitchen, strict rules · strong neighborhood roots',
    cash: 700,
    bank: 350,
    hp: 98,
    clout: 14,
    stress: 12,
    bond: 76,
    familyRoles: ['Grandma', 'Aunty'],
    allowsStartCrew: true,
  },
  {
    id: 'older sibling only',
    label: 'Older Sibling Only',
    blurb: 'Street-raised early · +clout · crew tie possible',
    cash: 550,
    bank: 0,
    hp: 94,
    clout: 24,
    stress: 22,
    bond: 58,
    familyRoles: ['Older Brother', 'Cousin'],
    allowsStartCrew: true,
  },
  {
    id: 'giant household',
    label: 'Giant Household',
    blurb: 'Loud roof, 4 relatives · favors everywhere, zero privacy',
    cash: 450,
    bank: 0,
    hp: 95,
    clout: 18,
    stress: 26,
    bond: 62,
    familyRoles: ['Mother', 'Older Sister', 'Uncle', 'Cousin'],
    allowsStartCrew: true,
  },
  {
    id: 'adopted/foster',
    label: 'Adopted / Foster',
    blurb: 'Unknown DNA mix · unlock clinic test to reveal roots',
    cash: 520,
    bank: 180,
    hp: 93,
    clout: 16,
    stress: 24,
    bond: 38,
    familyRoles: ['Foster Caretaker', 'Housemate'],
    allowsStartCrew: true,
  },
];

export const WEAPON_TIER_LABELS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'IMPROVISED · COUNTY',
  1: 'TIER 1 · POCKET / STREET',
  2: 'TIER 2 · COMPACT / RUNNER',
  3: 'TIER 3 · HEAVY / BLOCK',
  4: 'TIER 4 · APEX / RARE',
};

export const WEAPON_CATALOG: WeaponDef[] = [
  // Tier 0 · County Improvised (3)
  { id: 'shank', name: 'Prison Shank', kind: 'melee', tier: 0, damage: 14, maxAmmo: 0, ammoCost: 0, price: 0, resale: 25, heatPenalty: 12, illegal: true, source: 'prison', blurb: 'Improvised steel sliver taped tight.' },
  { id: 'padlock_sock', name: 'Padlock in a Sock', kind: 'melee', tier: 0, damage: 16, maxAmmo: 0, ammoCost: 0, price: 0, resale: 20, heatPenalty: 10, illegal: true, source: 'prison', blurb: 'Heavy commissary lock slung inside a tube sock.' },
  { id: 'box_cutter', name: 'Taped Box Cutter', kind: 'melee', tier: 0, damage: 18, maxAmmo: 0, ammoCost: 0, price: 0, resale: 30, heatPenalty: 14, illegal: true, source: 'prison', blurb: 'Razor blade slipped out of the print shop.' },

  // Tier 1 · Pocket / Street (6)
  { id: 'knuckles', name: 'Brass Knuckles', kind: 'melee', tier: 1, damage: 12, maxAmmo: 0, ammoCost: 0, price: 240, resale: 125, heatPenalty: 8, illegal: false, source: 'pawn', blurb: 'Compact punch multiplier.' },
  { id: 'blade', name: 'Switchblade', kind: 'melee', tier: 1, damage: 16, maxAmmo: 0, ammoCost: 0, price: 320, resale: 170, heatPenalty: 10, illegal: false, source: 'pawn', blurb: 'Easy to tuck in a hoodie pocket.' },
  { id: 'bat', name: 'Aluminum Bat', kind: 'melee', tier: 1, damage: 20, maxAmmo: 0, ammoCost: 0, price: 280, resale: 145, heatPenalty: 14, illegal: false, source: 'pawn', blurb: 'Trunk classic with serious swing.' },
  { id: 'crowbar', name: 'Steel Crowbar', kind: 'melee', tier: 1, damage: 23, maxAmmo: 0, ammoCost: 0, price: 340, resale: 175, heatPenalty: 15, illegal: false, source: 'pawn', blurb: 'Pries deadbolts and cracks ribs alike.' },
  { id: 'machete', name: 'Short Machete', kind: 'melee', tier: 1, damage: 27, maxAmmo: 0, ammoCost: 0, price: 420, resale: 220, heatPenalty: 18, illegal: false, source: 'pawn', blurb: 'Long cleaver edge — intimidating draw.' },
  { id: 'pistol22', name: '.22 Pocket Pistol', kind: 'handgun', tier: 1, damage: 24, maxAmmo: 8, ammoCost: 40, price: 480, resale: 260, heatPenalty: 18, illegal: true, source: 'plug', blurb: 'Tiny Saturday-night special; quiet, low punch.' },

  // Tier 2 · Compact / Runner (5)
  { id: 'snub38', name: '.38 Special', kind: 'handgun', tier: 2, damage: 28, maxAmmo: 6, ammoCost: 55, price: 650, resale: 350, heatPenalty: 22, illegal: true, source: 'plug', blurb: 'Old five-and-dime revolver, zero shells.' },
  { id: 'pistol380', name: '.380 Subcompact', kind: 'handgun', tier: 2, damage: 31, maxAmmo: 9, ammoCost: 60, price: 780, resale: 420, heatPenalty: 23, illegal: true, source: 'plug', blurb: 'Slips flat in a waistband without printing.' },
  { id: 'pistol9', name: '9mm Pistol', kind: 'handgun', tier: 2, damage: 34, maxAmmo: 12, ammoCost: 75, price: 950, resale: 520, heatPenalty: 26, illegal: true, source: 'plug', blurb: 'Reliable street standard.' },
  { id: 'pistol45', name: 'Compact .45 ACP', kind: 'handgun', tier: 2, damage: 40, maxAmmo: 8, ammoCost: 85, price: 1250, resale: 680, heatPenalty: 28, illegal: true, source: 'plug', blurb: 'Heavy stopper with stiff recoil.' },
  { id: 'snub_mag', name: 'Snub .357 Magnum', kind: 'handgun', tier: 2, damage: 44, maxAmmo: 5, ammoCost: 90, price: 1450, resale: 790, heatPenalty: 31, illegal: true, source: 'plug', blurb: 'Pocket cannon — deafening flash, leaves no brass.' },

  // Tier 3 · Heavy / Block (5)
  { id: 'revolver', name: 'Heavy Revolver', kind: 'handgun', tier: 3, damage: 42, maxAmmo: 6, ammoCost: 85, price: 1550, resale: 840, heatPenalty: 30, illegal: true, source: 'plug', blurb: 'Loud thunder, heavy knockdown.' },
  { id: 'pump12', name: 'Pump 12-Gauge', kind: 'shotgun', tier: 3, damage: 52, maxAmmo: 6, ammoCost: 110, price: 1850, resale: 1020, heatPenalty: 35, illegal: true, source: 'plug', blurb: 'Rack sound clears a hallway before a shot fires.' },
  { id: 'shotgun', name: 'Sawed-Off Shotgun', kind: 'shotgun', tier: 3, damage: 54, maxAmmo: 4, ammoCost: 105, price: 2100, resale: 1150, heatPenalty: 38, illegal: true, source: 'plug', blurb: 'Brutal close-range block clearer.' },
  { id: 'smg', name: 'Compact SMG', kind: 'smg', tier: 3, damage: 48, maxAmmo: 18, ammoCost: 140, price: 2600, resale: 1450, heatPenalty: 40, illegal: true, source: 'plug', blurb: 'Fast spray, burns ammo quickly.' },
  { id: 'mac10', name: 'MAC-10 Spray', kind: 'smg', tier: 3, damage: 56, maxAmmo: 24, ammoCost: 160, price: 3200, resale: 1780, heatPenalty: 43, illegal: true, source: 'plug', blurb: 'Wild rate of fire · shreds close ambushes.' },

  // Tier 4 · Apex / Rare (3)
  { id: 'carbine', name: 'Shorty Carbine', kind: 'rifle', tier: 4, damage: 60, maxAmmo: 16, ammoCost: 175, price: 3750, resale: 2100, heatPenalty: 45, illegal: true, source: 'plug', blurb: 'Folded stock · drops cars and blocks fast.' },
  { id: 'arpistol', name: 'AR Pistol', kind: 'rifle', tier: 4, damage: 64, maxAmmo: 20, ammoCost: 190, price: 4200, resale: 2350, heatPenalty: 48, illegal: true, source: 'plug', blurb: 'Maximum firepower · severe gun charge.' },
  { id: 'ext_rifle', name: 'Extended-Mag Rifle', kind: 'rifle', tier: 4, damage: 72, maxAmmo: 30, ammoCost: 240, price: 5600, resale: 3150, heatPenalty: 55, illegal: true, source: 'plug', blurb: 'Drum-fed overkill · instant taskforce heat.' },
];

export const CONTRABAND_CATALOG: Array<{
  id: 'ramen' | 'cigs' | 'pruno' | 'pills' | 'burner' | 'blade';
  name: string;
  shortName: string;
  basePrice: number;
  heatWeight: number;
  blurb: string;
}> = [
  { id: 'ramen', name: 'Ramen Packs', shortName: 'Ramen', basePrice: 6, heatWeight: 2, blurb: 'Pod currency — easy flip, almost zero heat.' },
  { id: 'cigs', name: 'Loose Cigs', shortName: 'Cigs', basePrice: 12, heatWeight: 5, blurb: 'Rolled pouch smokes; steady demand in the yard.' },
  { id: 'pruno', name: 'Homemade Pruno', shortName: 'Pruno', basePrice: 18, heatWeight: 10, blurb: 'Fermented fruit bag — loud smell, solid margin.' },
  { id: 'pills', name: 'Pain Pills', shortName: 'Pills', basePrice: 28, heatWeight: 14, blurb: 'Diverted infirmary meds; high profit, serious write-up.' },
  { id: 'burner', name: 'Burner Phone', shortName: 'Burner', basePrice: 48, heatWeight: 20, blurb: 'Smuggled mini cell — huge markup, instant box time.' },
  { id: 'blade', name: 'Smuggled Blade', shortName: 'Blade', basePrice: 38, heatWeight: 22, blurb: 'Workshop razor edge — trade high or equip for pod beef.' },
];

export const VEHICLE_COLORS: Array<{ name: string; swatch: string }> = [
  { name: 'Midnight Black', swatch: '#18181d' },
  { name: 'Pearl White', swatch: '#e5e2d8' },
  { name: 'Metallic Silver', swatch: '#9ca2ad' },
  { name: 'Primer Gray', swatch: '#5f636b' },
  { name: 'Candy Apple Red', swatch: '#a82626' },
  { name: 'Burgundy', swatch: '#5c1e2a' },
  { name: 'Cobalt Blue', swatch: '#29568f' },
  { name: 'Slate Blue', swatch: '#4a607a' },
  { name: 'Emerald Green', swatch: '#216944' },
  { name: 'Matte Olive', swatch: '#515b3e' },
  { name: 'Champagne Gold', swatch: '#b89a56' },
  { name: 'Burnt Orange', swatch: '#ba5d23' },
  { name: 'Cream', swatch: '#d6cbb0' },
  { name: 'Jet Charcoal', swatch: '#2c2f36' },
];

export const VEHICLE_CATALOG: VehicleDef[] = [
  { id: 'sedan', name: 'Beat-Up Sedan', price: 2800, resale: 1550, speedBonus: 1, escapeBonus: 10, cloutBonus: 4, blurb: 'Dented bumper, gets you off corners.' },
  { id: 'hatch', name: 'Boxy Hatchback', price: 4200, resale: 2400, speedBonus: 1, escapeBonus: 13, cloutBonus: 6, blurb: 'Nimble alley car, sips gas quietly.' },
  { id: 'coupe', name: 'Tuned Coupe', price: 6800, resale: 3900, speedBonus: 2, escapeBonus: 18, cloutBonus: 12, blurb: 'Quick pull away from precinct lights.' },
  { id: 'van', name: 'Utility Van', price: 8500, resale: 4950, speedBonus: 1, escapeBonus: 12, cloutBonus: 8, blurb: 'Extra stash space & quiet delivery runs.' },
  { id: 'pickup', name: 'Crew-Cab Pickup', price: 11500, resale: 6800, speedBonus: 1, escapeBonus: 15, cloutBonus: 15, blurb: 'Heavy frame built for bad pavement.' },
  { id: 'muscle', name: 'Classic Muscle', price: 14500, resale: 8900, speedBonus: 2, escapeBonus: 22, cloutBonus: 21, blurb: 'Loud V8 rumble, mean highway pull.' },
  { id: 'suv', name: 'Luxury SUV', price: 19500, resale: 12200, speedBonus: 2, escapeBonus: 20, cloutBonus: 24, blurb: 'Tinted glass across suburbs & downtown.' },
  { id: 'lowrider', name: 'Drop-Top Lowrider', price: 24000, resale: 15200, speedBonus: 2, escapeBonus: 19, cloutBonus: 34, blurb: 'Hydraulics turn every head on the block.' },
  { id: 'sports', name: 'Midnight Sports Car', price: 34000, resale: 21500, speedBonus: 3, escapeBonus: 28, cloutBonus: 40, blurb: 'Loud exhaust, unmatched escape speed.' },
];

export const PRISON_GANGS: Array<{ id: PrisonGangId; name: string; color: string; perk: string }> = [
  { id: 'none', name: 'Independent', color: '#9896a3', perk: 'Low profile, zero yard backup' },
  { id: 'south_yard', name: 'South Yard', color: '#b23a3a', perk: 'Heavy muscle · +gym & +18% fight/12% escape' },
  { id: 'iron_block', name: 'Iron Block', color: '#4a7ba7', perk: 'Smuggling ties · -$4 comm & low shank bust' },
  { id: 'east_pod', name: 'East Pod', color: '#2e8b57', perk: 'Tight loyalty · +$8/m, +6 beh & fewer shakedowns' },
];

export const PRISON_JOBS: Array<{ id: PrisonJobId; label: string; pay: number; behavior: number }> = [
  { id: 'kitchen', label: 'Kitchen Line', pay: 28, behavior: 10 },
  { id: 'laundry', label: 'Laundry Room', pay: 22, behavior: 12 },
  { id: 'library', label: 'Law Library', pay: 18, behavior: 16 },
];

export const WORLD_NEWS_POOL: Array<{
  scope: 'local' | 'world';
  headline: string;
  detail: string;
  effectTag: string;
  modifier: WorldNewsItem['modifier'];
}> = [
  { scope: 'local', headline: 'Summer Heatwave Traps City in 98°F Haze', detail: 'AC units buzz nonstop across Hood flats and tempers flare faster on every corner.', effectTag: '+stress / +tensions', modifier: 'heatwave' },
  { scope: 'world', headline: 'Central Bank Hikes Interest Rates Again', detail: 'Clean savings deposits earn stronger monthly interest while borrowing tightens.', effectTag: '3% bank APY', modifier: 'rate_hike' },
  { scope: 'local', headline: 'Precinct Launches Anti-Gang Taskforce', detail: 'Extra unmarked units patrol Downtown and Commercial strips after dark.', effectTag: 'sweep risk up', modifier: 'taskforce' },
  { scope: 'world', headline: 'Independent Rap & Studio Streaming Boom', detail: 'Downtown studio gigs and mixtape sales surge across the region.', effectTag: 'studio & hustle +$', modifier: 'studio_boom' },
  { scope: 'world', headline: 'Global Fuel Prices Hit 5-Year High', detail: 'Couriers spend more on gas, pushing cab fares and car boosts higher.', effectTag: 'car heat +', modifier: 'gas_spike' },
  { scope: 'local', headline: 'East Elm Block Festival Draws Hundreds', detail: 'Music, food trucks, and quieter corners ease street stress citywide.', effectTag: '-stress / +food', modifier: 'festival' },
  { scope: 'world', headline: 'Market Dip Triggers Layoff Rumors', detail: 'Property rents soften briefly while street cash feels tighter.', effectTag: 'economy -', modifier: 'recession' },
  { scope: 'local', headline: 'Elders Call Temporary Corner Truce', detail: 'Rival tags slow down for the month as families honor memorial murals.', effectTag: 'calmer turf', modifier: 'truce' },
];

export const STREET_RANKS = [
  { index: 0, title: 'Nobody', cloutReq: 0, taxBonus: 0 },
  { index: 1, title: 'Runner', cloutReq: 25, taxBonus: 180 },
  { index: 2, title: 'Soldier', cloutReq: 60, taxBonus: 420 },
  { index: 3, title: 'Enforcer', cloutReq: 110, taxBonus: 780 },
  { index: 4, title: 'Lieutenant', cloutReq: 175, taxBonus: 1350 },
  { index: 5, title: 'Shot Caller', cloutReq: 260, taxBonus: 2200 },
];

export const EDUCATION_ORDER: Array<'none' | 'ged' | 'trade' | 'college' | 'law'> = [
  'none',
  'ged',
  'trade',
  'college',
  'law',
];

export const EDUCATION_PROGRAMS: Array<{
  id: 'ged' | 'trade' | 'college' | 'law';
  label: string;
  months: number;
  tuitionPerMonth: number;
  skillBoost: { key: 'tech' | 'business' | 'music' | 'law' | 'street'; amount: number };
  blurb: string;
}> = [
  { id: 'ged', label: 'Night GED', months: 3, tuitionPerMonth: 180, skillBoost: { key: 'business', amount: 10 }, blurb: 'Baseline diploma · opens trade & clerk tracks.' },
  { id: 'trade', label: 'Trade Cert', months: 5, tuitionPerMonth: 420, skillBoost: { key: 'tech', amount: 22 }, blurb: 'Hands-on auto, HVAC & repair license.' },
  { id: 'college', label: 'Business / Tech Degree', months: 8, tuitionPerMonth: 850, skillBoost: { key: 'business', amount: 28 }, blurb: 'Unlocks IT, Real Estate & corporate pay.' },
  { id: 'law', label: 'Law School JD', months: 10, tuitionPerMonth: 1400, skillBoost: { key: 'law', amount: 35 }, blurb: 'Unlocks Defense Lawyer & stronger court appeals.' },
];

export const SKILL_META: Array<{ key: 'tech' | 'business' | 'music' | 'law' | 'street'; label: string; practiceCost: number; desc: string }> = [
  { key: 'tech', label: 'Tech / Code', practiceCost: 110, desc: 'Boosts IT pay & bypasses traps.' },
  { key: 'business', label: 'Business', practiceCost: 140, desc: 'Boosts rent negotiation & corporate jobs.' },
  { key: 'music', label: 'Music', practiceCost: 90, desc: 'Boosts mixtape sales & studio gigs.' },
  { key: 'law', label: 'Street Law', practiceCost: 140, desc: 'Improves trial defense & appeals.' },
  { key: 'street', label: 'Street Smarts', practiceCost: 0, desc: 'Boosts turf hits, crimes & ambushes.' },
];

export const ZONE_LIVING_COST: Record<ZoneType, { rent: number; utils: number; propTax: number }> = {
  projects: { rent: 550, utils: 120, propTax: 90 },
  hood: { rent: 720, utils: 150, propTax: 120 },
  industrial: { rent: 900, utils: 190, propTax: 160 },
  waterfront: { rent: 1150, utils: 220, propTax: 210 },
  commercial: { rent: 1300, utils: 240, propTax: 250 },
  park: { rent: 1200, utils: 190, propTax: 190 },
  downtown: { rent: 2200, utils: 340, propTax: 420 },
  suburbs: { rent: 3100, utils: 480, propTax: 650 },
  desert: { rent: 680, utils: 210, propTax: 95 },
  woods: { rent: 740, utils: 160, propTax: 105 },
  beach: { rent: 1650, utils: 260, propTax: 310 },
  meadow: { rent: 620, utils: 140, propTax: 85 },
  rural: { rent: 640, utils: 170, propTax: 95 },
};

export const JOBS: JobDef[] = [
  // Tier 1 · Entry (instant hire — no interview required)
  { id: 'dishwasher', title: 'Dishwasher', pay: 1350, cloutReq: 0, maxHeat: 95, suit: false, glasses: false, tileLandmark: 'diner', vibe: 'Hot steam & late closes', tier: 1, interviewFamily: 'kitchen', workMode: 'local' },
  { id: 'clerk', title: 'Corner Clerk', pay: 1450, cloutReq: 0, maxHeat: 90, suit: false, glasses: false, tileLandmark: 'corner', vibe: 'Night register shifts', tier: 1, interviewFamily: 'general', workMode: 'local' },
  { id: 'security', title: 'Security Watch', pay: 1650, cloutReq: 5, maxHeat: 80, suit: false, glasses: false, tileLandmark: 'strip_mall', vibe: 'Long lobby rounds', tier: 1, interviewFamily: 'combat', workMode: 'local' },
  { id: 'barber', title: 'Apprentice Barber', pay: 1950, cloutReq: 8, maxHeat: 75, suit: false, glasses: false, tileLandmark: 'barber', vibe: 'Steady fades & tips', tier: 1, interviewFamily: 'general', workMode: 'local' },
  { id: 'line_cook', title: 'Line Cook', pay: 2150, cloutReq: 10, maxHeat: 78, suit: false, glasses: false, tileLandmark: 'diner', vibe: 'Flat-top rush & ticket rail', tier: 1, interviewFamily: 'kitchen', workMode: 'local' },
  { id: 'warehouse', title: 'Warehouse Hand', pay: 2300, cloutReq: 10, maxHeat: 70, suit: false, glasses: false, tileLandmark: 'warehouse', vibe: 'Early forklift runs', tier: 1, interviewFamily: 'trade', workMode: 'local' },

  // Tier 2 · Trade, Kitchen, Ring & Nightlife (2-question interview)
  { id: 'mechanic', title: 'Auto Mechanic', pay: 2950, cloutReq: 15, maxHeat: 65, suit: false, glasses: false, tileLandmark: 'autoshop', vibe: 'Wrenches & clean bays', reqEdu: 'trade', tier: 2, interviewFamily: 'trade', workMode: 'local' },
  { id: 'driver', title: 'Courier Driver', pay: 3100, cloutReq: 25, maxHeat: 60, suit: false, glasses: false, tileLandmark: 'transit_hub', vibe: 'Routes across four zones', tier: 2, interviewFamily: 'trade', workMode: 'local' },
  { id: 'bartender', title: 'Bartender', pay: 3200, cloutReq: 18, maxHeat: 65, suit: false, glasses: false, tileLandmark: 'bar', vibe: 'Late pours & loud tips', tier: 2, interviewFamily: 'general', workMode: 'local' },
  { id: 'female_stripper', title: 'Stripper (Cabaret Stage)', pay: 3550, cloutReq: 12, maxHeat: 88, suit: false, glasses: false, tileLandmark: 'strip_club', vibe: 'Neon stage & stacked cash tips', tier: 2, interviewFamily: 'nightlife', workMode: 'portable', genderPref: 'woman' },
  { id: 'male_stripper', title: 'Male Stripper (Revue)', pay: 3450, cloutReq: 12, maxHeat: 88, suit: false, glasses: false, tileLandmark: 'strip_club', vibe: 'Ladies night & private bookings', tier: 2, interviewFamily: 'nightlife', workMode: 'portable', genderPref: 'man' },
  { id: 'club_bouncer', title: 'Nightclub Bouncer', pay: 2750, cloutReq: 14, maxHeat: 76, suit: false, glasses: false, tileLandmark: 'nightclub', vibe: 'Velvet rope & heavy hands', reqSkill: { key: 'street', min: 15 }, tier: 2, interviewFamily: 'combat', workMode: 'local' },
  { id: 'vip_host', title: 'VIP Bottle Host', pay: 3150, cloutReq: 24, maxHeat: 70, suit: false, glasses: false, tileLandmark: 'nightclub', vibe: 'Sparklers & high-roller tables', tier: 2, interviewFamily: 'nightlife', workMode: 'local' },
  { id: 'master_barber', title: 'Master Barber', pay: 3350, cloutReq: 22, maxHeat: 65, suit: false, glasses: false, tileLandmark: 'barber', vibe: 'Full chair & regulars', tier: 2, interviewFamily: 'general', workMode: 'local' },
  { id: 'dj', title: 'Club DJ', pay: 3650, cloutReq: 28, maxHeat: 62, suit: false, glasses: false, tileLandmark: 'nightclub', vibe: 'Late decks & crowd control', reqSkill: { key: 'music', min: 15 }, tier: 2, interviewFamily: 'music', workMode: 'portable' },
  { id: 'dock_foreman', title: 'Dock Foreman', pay: 3750, cloutReq: 28, maxHeat: 58, suit: false, glasses: false, tileLandmark: 'dock', vibe: 'Container manifests & grit', tier: 2, interviewFamily: 'trade', workMode: 'local' },
  { id: 'emt', title: 'EMT / Medic', pay: 3900, cloutReq: 20, maxHeat: 45, suit: false, glasses: false, tileLandmark: 'clinic', vibe: 'Sirens & emergency runs', reqEdu: 'trade', cleanRecord: true, tier: 2, interviewFamily: 'general', workMode: 'local' },
  { id: 'boxer', title: 'Pro Boxer', pay: 4400, cloutReq: 35, maxHeat: 68, suit: false, glasses: false, tileLandmark: 'gym', vibe: 'Fight purses & sparring camps', reqSkill: { key: 'street', min: 20 }, tier: 2, interviewFamily: 'combat', workMode: 'portable' },

  // Tier 3 · Skilled, Creative & Culinary (2-question interview)
  { id: 'producer', title: 'Studio Producer', pay: 4200, cloutReq: 45, maxHeat: 55, suit: false, glasses: true, tileLandmark: 'studio', vibe: 'Late beats & bookings', reqSkill: { key: 'music', min: 25 }, tier: 3, interviewFamily: 'music', workMode: 'portable' },
  { id: 'head_chef', title: 'Head Chef', pay: 4750, cloutReq: 40, maxHeat: 52, suit: false, glasses: false, tileLandmark: 'diner', vibe: 'Runs the pass & menu', reqEdu: 'trade', reqSkill: { key: 'business', min: 18 }, tier: 3, interviewFamily: 'kitchen', workMode: 'local' },
  { id: 'club_promoter', title: 'Club Promoter', pay: 4600, cloutReq: 50, maxHeat: 52, suit: true, glasses: false, tileLandmark: 'bar', vibe: 'VIP tables & flyers', reqSkill: { key: 'music', min: 20 }, tier: 3, interviewFamily: 'music', workMode: 'portable' },
  { id: 'paralegal', title: 'Paralegal', pay: 4850, cloutReq: 45, maxHeat: 35, suit: true, glasses: true, tileLandmark: 'courthouse', vibe: 'Case files & motions', reqEdu: 'college', reqSkill: { key: 'law', min: 20 }, cleanRecord: true, tier: 3, interviewFamily: 'law', workMode: 'local' },
  { id: 'it', title: 'IT / Coding', pay: 5400, cloutReq: 55, maxHeat: 35, suit: true, glasses: true, tileLandmark: 'bank', vibe: 'Remote tickets & clean pay', reqEdu: 'college', reqSkill: { key: 'tech', min: 25 }, cleanRecord: true, tier: 3, interviewFamily: 'tech', workMode: 'portable' },
  { id: 'accountant', title: 'Accountant', pay: 5900, cloutReq: 60, maxHeat: 30, suit: true, glasses: true, tileLandmark: 'bank', vibe: 'Clean ledgers & audits', reqEdu: 'college', reqSkill: { key: 'business', min: 30 }, cleanRecord: true, tier: 3, interviewFamily: 'business', workMode: 'portable' },
  { id: 'cyber_analyst', title: 'Cyber Analyst', pay: 6200, cloutReq: 65, maxHeat: 28, suit: true, glasses: true, tileLandmark: 'bank', vibe: 'Incident logs & firewalls', reqEdu: 'college', reqSkill: { key: 'tech', min: 40 }, cleanRecord: true, tier: 3, interviewFamily: 'tech', workMode: 'portable' },

  // Tier 4 · Executive, Civic & Championship (3-question interview)
  { id: 'realtor', title: 'Real Estate Agent', pay: 6800, cloutReq: 80, maxHeat: 30, suit: true, glasses: false, tileLandmark: 'mansion', vibe: 'Suburbs closings', reqEdu: 'college', reqSkill: { key: 'business', min: 25 }, cleanRecord: true, tier: 4, interviewFamily: 'business', workMode: 'local' },
  { id: 'city_inspector', title: 'City Inspector', pay: 7600, cloutReq: 85, maxHeat: 25, suit: true, glasses: true, tileLandmark: 'courthouse', vibe: 'Permits & code sign-offs', reqEdu: 'college', reqSkill: { key: 'law', min: 35 }, cleanRecord: true, tier: 4, interviewFamily: 'law', workMode: 'local' },
  { id: 'music_exec', title: 'Music Executive', pay: 8200, cloutReq: 95, maxHeat: 38, suit: true, glasses: false, tileLandmark: 'studio', vibe: 'Distribution & artist deals', reqSkill: { key: 'music', min: 45 }, tier: 4, interviewFamily: 'music', workMode: 'portable' },
  { id: 'lawyer', title: 'Defense Lawyer', pay: 8900, cloutReq: 110, maxHeat: 25, suit: true, glasses: true, tileLandmark: 'courthouse', vibe: 'Downtown court dockets', reqEdu: 'law', cleanRecord: true, tier: 4, interviewFamily: 'law', workMode: 'local' },
  { id: 'hospital_admin', title: 'Hospital Admin', pay: 9400, cloutReq: 120, maxHeat: 25, suit: true, glasses: true, tileLandmark: 'clinic', vibe: 'Budgets & department heads', reqEdu: 'college', reqSkill: { key: 'business', min: 40 }, cleanRecord: true, tier: 4, interviewFamily: 'business', workMode: 'local' },
  { id: 'entrepreneur', title: 'Entrepreneur', pay: 11500, cloutReq: 160, maxHeat: 40, suit: true, glasses: false, tileLandmark: 'bank', vibe: 'Clean holding company', reqSkill: { key: 'business', min: 45 }, tier: 4, interviewFamily: 'business', workMode: 'portable' },
];

export const DEFAULT_GANGS: Array<{
  id: GangId;
  name: string;
  tag: string;
  vibe: string;
  color: string;
  pattern: Gang['pattern'];
  initiationType: Gang['initiationType'];
}> = [
  { id: 'g1', name: 'Grape Street', tag: 'GS', vibe: 'Disciplined · late nights', color: '#7e4bb8', pattern: 'diag', initiationType: 'clout' },
  { id: 'g2', name: 'Black Mob', tag: 'BM', vibe: 'Old-school · quiet money', color: '#2f323a', pattern: 'dot', initiationType: 'vouch' },
  { id: 'g3', name: 'Green Ave', tag: 'GA', vibe: 'Tight family · turf loyalists', color: '#2d8a5b', pattern: 'cross', initiationType: 'vouch' },
  { id: 'g4', name: 'Red Block', tag: 'RB', vibe: 'Heavy hitters · high heat', color: '#b83a44', pattern: 'slash', initiationType: 'jump_in' },
  { id: 'g5', name: 'Navy Crew', tag: 'NC', vibe: 'Downtown runners · cars', color: '#305a8c', pattern: 'grid', initiationType: 'tax_run' },
  { id: 'g6', name: 'Gold Coast', tag: 'GC', vibe: 'Flashy · pawn & dice', color: '#c79232', pattern: 'ring', initiationType: 'tax_run' },
];

export const INITIATION_LABELS: Record<Gang['initiationType'], { name: string; req: string }> = {
  jump_in: { name: 'Jump-In Fight', req: 'Survive a 2-on-1 brawl on their block' },
  vouch: { name: 'Member Vouch', req: 'Hit +40 bond with an active member' },
  clout: { name: 'Clout Trial', req: 'Reach 40+ clout and prove nerve' },
  tax_run: { name: 'Tribute / Cut', req: 'Pay $1,200 hustle buy-in or own a whip' },
};

export const CITY_NAME_PRESETS = [
  'Port Camden',
  'Millbrook',
  'Cedar Falls',
  'Harborview',
  'Twin Forks',
  'Silverlake',
  'Bridgeport',
  'Westport',
  'Clearwater',
  'Oak Crossing',
  'Bayview',
  'Redbank',
  'Fairmount',
  'Union Springs',
  'Riverdale',
  'Cape Harlow',
  'St. Clair',
  'Lakeshore',
];

export const BIOME_META: Record<
  import('./types').CityBiome,
  { label: string; shortLabel: string; defaultGrade: 'clean' | 'warm_dusk' | 'emerald' | 'vintage'; ghostFill: string; ghostOutline: string }
> = {
  temperate: { label: 'Temperate Metro', shortLabel: 'Temperate', defaultGrade: 'clean', ghostFill: '#16171d', ghostOutline: 'rgba(160, 162, 176, 0.24)' },
  desert: { label: 'High Desert', shortLabel: 'Desert', defaultGrade: 'warm_dusk', ghostFill: '#241e16', ghostOutline: 'rgba(196, 164, 118, 0.28)' },
  forest: { label: 'Timberland Forest', shortLabel: 'Forest', defaultGrade: 'emerald', ghostFill: '#141e18', ghostOutline: 'rgba(116, 158, 128, 0.26)' },
  coastal: { label: 'Coastal Shore', shortLabel: 'Coastal', defaultGrade: 'clean', ghostFill: '#1a2125', ghostOutline: 'rgba(156, 178, 188, 0.28)' },
  mixed: { label: 'Mixed Frontier', shortLabel: 'Mixed', defaultGrade: 'vintage', ghostFill: '#1b1d19', ghostOutline: 'rgba(168, 166, 146, 0.26)' },
};

export const ZONE_META: Record<
  ZoneType,
  { label: string; ground: string; sidewalk: string; bldgTop: string; bldgLeft: string; bldgRight: string }
> = {
  downtown: { label: 'Downtown Core', ground: '#171c24', sidewalk: '#232b36', bldgTop: '#2c3544', bldgLeft: '#1e2530', bldgRight: '#141922' },
  commercial: { label: 'Commercial Strip', ground: '#1c1b18', sidewalk: '#2a2822', bldgTop: '#353129', bldgLeft: '#26231d', bldgRight: '#191714' },
  projects: { label: 'Housing Projects', ground: '#191618', sidewalk: '#262124', bldgTop: '#3c292d', bldgLeft: '#2b1c1f', bldgRight: '#1c1215' },
  hood: { label: 'Hood Blocks', ground: '#1d181a', sidewalk: '#292326', bldgTop: '#332629', bldgLeft: '#241b1e', bldgRight: '#181214' },
  suburbs: { label: 'Suburbs', ground: '#15211a', sidewalk: '#222f27', bldgTop: '#28362e', bldgLeft: '#1c2620', bldgRight: '#131a16' },
  industrial: { label: 'Industrial', ground: '#18181a', sidewalk: '#232221', bldgTop: '#363432', bldgLeft: '#262422', bldgRight: '#191817' },
  waterfront: { label: 'Waterfront Docks', ground: '#131e26', sidewalk: '#1d2b36', bldgTop: '#2d3f4d', bldgLeft: '#1f2d38', bldgRight: '#151e26' },
  park: { label: 'Parks & Open Space', ground: '#142319', sidewalk: '#1d3324', bldgTop: '#26422f', bldgLeft: '#1b2f21', bldgRight: '#122016' },
  desert: { label: 'Desert Basin', ground: '#342b1f', sidewalk: '#443828', bldgTop: '#564133', bldgLeft: '#3f2e24', bldgRight: '#2c2018' },
  woods: { label: 'Timber Woods', ground: '#121f17', sidewalk: '#1b2c21', bldgTop: '#233c2c', bldgLeft: '#182b1f', bldgRight: '#101d15' },
  beach: { label: 'Sandy Shore', ground: '#322d22', sidewalk: '#413b2d', bldgTop: '#4c4534', bldgLeft: '#383226', bldgRight: '#26221a' },
  meadow: { label: 'Open Meadow', ground: '#1b2419', sidewalk: '#263222', bldgTop: '#303f2b', bldgLeft: '#232e20', bldgRight: '#182015' },
  rural: { label: 'Rural Outskirts', ground: '#21201a', sidewalk: '#2e2c23', bldgTop: '#4b372c', bldgLeft: '#35261e', bldgRight: '#241a14' },
};

export const NPC_TRAITS: NpcTrait[] = ['hothead', 'loyal', 'paranoid', 'greedy', 'straight-edge'];

export const TRAIT_QUOTES: Record<NpcTrait, Record<GrudgeTag, string[]>> = {
  hothead: {
    none: ['Somebody keeps stepping on the wrong toes around here.', 'Catch them slipping once, watch how fast it ends.'],
    tension: ['Careful how you talk to me on this block.', 'We’re good for now, don’t push my button.'],
    beef: ['You really want this smoke in broad daylight?', 'Keep walking before I flip this whole corner.'],
    blood: ['Next time I see you it’s on sight.', 'Moving to the suburbs won’t save you from me.'],
  },
  loyal: {
    none: ['Keep your head on a swivel this week. I got your back.', 'If rent gets tight, slide through before asking strangers.'],
    tension: ['I had your back before, don’t make me regret it.', 'Just shoot straight with me.'],
    beef: ['You broke code first, remember that.', 'Never thought I’d have to keep my distance from you.'],
    blood: ['That crossed family lines.', 'Every door I held open for you is shut now.'],
  },
  paranoid: {
    none: ['Unmarked sedans rolled past twice before noon.', 'Keep phones face down when we talk by the laundromat.'],
    tension: ['Why you asking so many questions tonight?', 'Don’t bring heat near my stoop.'],
    beef: ['I know you been moving sideways.', 'Stay off my street or assume I’m ready.'],
    blood: ['I’m watching every alley until you’re gone.', 'Nobody sleeps easy after what you pulled.'],
  },
  greedy: {
    none: ['Everything got a price tag in this city, even quiet.', 'Corner stores making double what they report.'],
    tension: ['You owe me a little respect—or paper.', 'Don’t waste my time without an envelope.'],
    beef: ['You messed with my bread. That costs extra.', 'Pay up or stop coming past this storefront.'],
    blood: ['We collecting in full.', 'No toll high enough to squash this.'],
  },
  'straight-edge': {
    none: ['Just tell me you’re staying off those corners.', 'Clean money sleeps better than street cash.'],
    tension: ['I hear sirens near your name too much lately.', 'Don’t drag my house into whatever you’re running.'],
    beef: ['I’m done covering for you. Grow up.', 'Keep that nonsense away from this door.'],
    blood: ['You’re dead to this roof.', 'Even after county, I won’t forgive that.'],
  },
};

export const RUMOR_POOL = [
  'Heard Violet Nine is eyeing the corner behind the laundromat.',
  'Precinct doubled night cruisers around Downtown after midnight.',
  'Black-market plugs dropped .38s and 9mms behind the freight alley.',
  'Bone Crew lost a runner to county on a traffic stop.',
  'Clinic doctor does quiet ancestry tests no questions asked.',
  'Goldline Pawn pays cash for blades and bats, zero ID check.',
  'Word says the Courthouse docket is backed up four months.',
  'Suburbs stay peaceful, unless a blood rival tracks your plates.',
];

export const MUSIC_RELEASE_CATALOG: Record<
  'single' | 'mixtape' | 'ep' | 'album',
  {
    label: string;
    cost: number;
    durationMonths: number;
    baseRoyalty: number;
    cloutGain: number;
    buzzGain: number;
    blurb: string;
  }
> = {
  single: {
    label: 'Single',
    cost: 45,
    durationMonths: 6,
    baseRoyalty: 36,
    cloutGain: 6,
    buzzGain: 28,
    blurb: 'Quick booth cut · 6m royalties + fast clout',
  },
  mixtape: {
    label: 'Mixtape',
    cost: 140,
    durationMonths: 9,
    baseRoyalty: 84,
    cloutGain: 14,
    buzzGain: 48,
    blurb: 'Street tape · 9m streaming & USB checks',
  },
  ep: {
    label: 'EP',
    cost: 280,
    durationMonths: 12,
    baseRoyalty: 155,
    cloutGain: 24,
    buzzGain: 68,
    blurb: 'Full studio project · 12m heavy royalties',
  },
  album: {
    label: 'Album',
    cost: 550,
    durationMonths: 18,
    baseRoyalty: 310,
    cloutGain: 42,
    buzzGain: 88,
    blurb: 'Flagship LP · 18m major royalties, 3 vault cuts & awards push',
  },
};

export const MUSIC_TITLE_POOL = [
  'Asphalt Sermons',
  '3AM on Commercial',
  'Porch Light Confessions',
  'County Mail',
  'No Sleep in Projects',
  'Cornerstone Tape',
  'Borrowed Iron',
  'Sodium Bulbs',
  'Red & Blue Rearview',
  'Paper & Concrete',
  'Last Bus Out',
  'Tape Over Glass',
];

export const LOCAL_ARTIST_POOL = [
  'Lil Cinder',
  'K-Dotty',
  'Brickyard Tone',
  'Drea Stacks',
  'Marrow Slim',
  'Nino 4th',
  'V9 Marv',
  'Suga Loaf',
];

export const DRUG_TIER_CATALOG: Record<
  'herb' | 'pills' | 'hard',
  {
    id: 'herb' | 'pills' | 'hard';
    name: string;
    shortName: string;
    wholesaleCost: number;
    packUnits: number;
    streetPriceMin: number;
    streetPriceMax: number;
    flipHeat: number;
    stingRisk: number;
    useStressDrop: number;
    toleranceGain: number;
    odRiskBase: number;
    blurb: string;
  }
> = {
  herb: {
    id: 'herb',
    name: 'Loud / Herb Pack',
    shortName: 'Loud',
    wholesaleCost: 90,
    packUnits: 4,
    streetPriceMin: 42,
    streetPriceMax: 68,
    flipHeat: 5,
    stingRisk: 0.04,
    useStressDrop: 22,
    toleranceGain: 10,
    odRiskBase: 0,
    blurb: 'Steady corner flips · light heat · calms nerves',
  },
  pills: {
    id: 'pills',
    name: 'Pills & Lean',
    shortName: 'Pills',
    wholesaleCost: 195,
    packUnits: 3,
    streetPriceMin: 110,
    streetPriceMax: 165,
    flipHeat: 11,
    stingRisk: 0.11,
    useStressDrop: 30,
    toleranceGain: 18,
    odRiskBase: 0.035,
    blurb: 'High markup · feeds addiction · heavy heat',
  },
  hard: {
    id: 'hard',
    name: 'Hard / Brick',
    shortName: 'Hard',
    wholesaleCost: 380,
    packUnits: 2,
    streetPriceMin: 275,
    streetPriceMax: 410,
    flipHeat: 18,
    stingRisk: 0.2,
    useStressDrop: 38,
    toleranceGain: 28,
    odRiskBase: 0.12,
    blurb: 'Major trap paper · taskforce target · severe OD/spiral risk',
  },
};

export interface MusicLabelOfferDef {
  id: 'local_imprint' | 'regional_syndicate' | 'metro_major';
  name: string;
  tier: 1 | 2 | 3;
  minMusicSkill: number;
  minReleases: number;
  advanceBase: number;
  royaltyPct: number;
  promoBoostPct: number;
  releasesRequired: number;
  termMonths: number;
  requiresCityHub: boolean;
  vibe: string;
}

export const MUSIC_LABEL_CATALOG: MusicLabelOfferDef[] = [
  {
    id: 'local_imprint',
    name: 'Basement Tape Imprint',
    tier: 1,
    minMusicSkill: 12,
    minReleases: 1,
    advanceBase: 320,
    royaltyPct: 75,
    promoBoostPct: 28,
    releasesRequired: 2,
    termMonths: 14,
    requiresCityHub: false,
    vibe: 'Street-level distro · light quota · keeps 75% royalties',
  },
  {
    id: 'regional_syndicate',
    name: 'Tri-City Syndicate Records',
    tier: 2,
    minMusicSkill: 28,
    minReleases: 2,
    advanceBase: 950,
    royaltyPct: 65,
    promoBoostPct: 50,
    releasesRequired: 3,
    termMonths: 18,
    requiresCityHub: false,
    vibe: 'Regional playlist push · bigger advance · 65% royalties',
  },
  {
    id: 'metro_major',
    name: 'Metro Gold Label Group',
    tier: 3,
    minMusicSkill: 45,
    minReleases: 3,
    advanceBase: 2400,
    royaltyPct: 55,
    promoBoostPct: 80,
    releasesRequired: 4,
    termMonths: 24,
    requiresCityHub: true,
    vibe: 'Major city hub machine · hefty advance · strict 4-drop quota',
  },
];

export const MUSIC_GIG_CATALOG: Record<
  'club' | 'venue' | 'tour',
  {
    id: 'club' | 'venue' | 'tour';
    label: string;
    cost: number;
    minMusic: number;
    minReleases: number;
    basePayout: number;
    cloutGain: number;
    buzzGain: number;
    stressCost: number;
    requiresMultiCity: boolean;
  }
> = {
  club: {
    id: 'club',
    label: 'Club Showcase',
    cost: 60,
    minMusic: 10,
    minReleases: 0,
    basePayout: 140,
    cloutGain: 5,
    buzzGain: 10,
    stressCost: 7,
    requiresMultiCity: false,
  },
  venue: {
    id: 'venue',
    label: 'City Headliner',
    cost: 220,
    minMusic: 25,
    minReleases: 1,
    basePayout: 480,
    cloutGain: 11,
    buzzGain: 18,
    stressCost: 11,
    requiresMultiCity: false,
  },
  tour: {
    id: 'tour',
    label: 'Regional Bus Tour',
    cost: 550,
    minMusic: 38,
    minReleases: 2,
    basePayout: 1250,
    cloutGain: 20,
    buzzGain: 28,
    stressCost: 16,
    requiresMultiCity: true,
  },
};

export const BOXER_OPPONENTS: Array<{
  name: string;
  tier: 'unranked' | 'contender' | 'city_champ';
  rating: number;
  purse: number;
  cloutGain: number;
}> = [
  { name: 'Glass Jaw Eddie', tier: 'unranked', rating: 22, purse: 380, cloutGain: 6 },
  { name: 'Two-Piece Tony', tier: 'unranked', rating: 34, purse: 580, cloutGain: 8 },
  { name: 'Iron Ribs Malik', tier: 'contender', rating: 48, purse: 980, cloutGain: 12 },
  { name: 'Southpaw Vance', tier: 'contender', rating: 60, purse: 1450, cloutGain: 16 },
  { name: 'Champion "Brick" Morales', tier: 'city_champ', rating: 74, purse: 2800, cloutGain: 26 },
];

export const CHEF_SIGNATURE_DISHES: string[] = [
  'Blackened Ribeye & Grits',
  'Miso Glazed Short Rib',
  'Charred Snapper & Plantain',
  'Truffle Butter Birria',
  'Smoked Brisket Ramen',
  'Cast-Iron Lemon Chicken',
  'Peppercorn Duck Confit',
];

export interface CareerMoveSpec {
  id: string;
  label: string;
  detail: string;
}

export const CAREER_FAMILY_MOVES: Record<
  'kitchen' | 'combat' | 'music' | 'tech' | 'law' | 'trade' | 'business' | 'general' | 'nightlife',
  [CareerMoveSpec, CareerMoveSpec]
> = {
  kitchen: [
    { id: 'service', label: 'Run Signature Service', detail: '+tips bank · +biz · +Kitchen Stars' },
    { id: 'catering', label: 'Private Catering Prep', detail: '+$260+ bank · +clout · +karma' },
  ],
  combat: [
    { id: 'camp', label: 'Fight Camp / Heavy Bag', detail: '+str & street · readies Fight Card' },
    { id: 'bout', label: 'Sanctioned Purse / Patrol', detail: 'Boxer purse fight or security sweep' },
  ],
  music: [
    { id: 'mix', label: 'Cut Promo / Beat Pack', detail: '+music · +buzz · +bank booking' },
    { id: 'showcase', label: 'Book Live Gig', detail: 'Stage payout · +clout · +buzz' },
  ],
  tech: [
    { id: 'sprint', label: 'Ship Production Sprint', detail: '+tech · +perf · +bank bonus' },
    { id: 'bounty', label: 'Patch & Bug Bounty', detail: '+$240–$520 bank · +tech · -heat' },
  ],
  law: [
    { id: 'brief', label: 'Argue Case Motion', detail: '+law · +perf · +bank retainer' },
    { id: 'probono', label: 'Clear Record / Aid', detail: '+karma · -heat · +clout' },
  ],
  trade: [
    { id: 'haul', label: 'Double-Manifest Run', detail: '+bank bonus · +perf · +biz' },
    { id: 'side_fix', label: 'Off-Clock Yard Fix', detail: '+cash · +street/mech edge' },
  ],
  business: [
    { id: 'close', label: 'Close Client Account', detail: '+commission bank · +biz · +perf' },
    { id: 'audit', label: 'Clean Book Audit', detail: '-heat · +karma · +perf' },
  ],
  nightlife: [
    { id: 'stage_set', label: 'Headline Main Floor', detail: '+$180+ tip cash · +clout · +perf' },
    { id: 'vip_private', label: 'VIP Private Booking', detail: '+$320+ cash · drunk/rowdy patron risk' },
  ],
  general: [
    { id: 'hustle_shift', label: 'Cover Peak Shift', detail: '+tips cash · +clout · +perf' },
    { id: 'regulars', label: 'Build Regulars Base', detail: '+karma · -stress · +perf' },
  ],
};


