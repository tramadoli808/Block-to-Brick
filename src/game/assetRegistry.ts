import type { PoiType, RoadType, ZoneType } from './types';

export type AssetCategory = 'building' | 'poi' | 'env' | 'road' | 'prop';

export type ProceduralShape =
  | 'box'
  | 'tower'
  | 'gable'
  | 'warehouse'
  | 'park'
  | 'court'
  | 'water'
  | 'road'
  | 'bridge'
  | 'dock'
  | 'plaza'
  | 'courtyard'
  | 'hill';

export interface ProceduralAssetStyle {
  shape: ProceduralShape;
  baseColor: string;
  topColor: string;
  leftColor: string;
  rightColor: string;
  strokeColor: string;
  groundColor: string;
  accentColor?: string;
  tag?: string;
  heightScale?: number;
}

export interface AssetDefinition {
  key: string;
  category: AssetCategory;
  label: string;
  zoneHint?: ZoneType;
  poiHint?: PoiType;
  roadHint?: RoadType;
  procedural: ProceduralAssetStyle;
  imageSrc?: string;
  spriteAnchor?: { x: number; y: number };
  tags?: string[];
}

export const ASSET_REGISTRY: Record<string, AssetDefinition> = {
  // ---------------- BUILDINGS ----------------
  bldg_downtown_tower_01: {
    key: 'bldg_downtown_tower_01',
    category: 'building',
    label: 'Glass High-Rise Tower',
    zoneHint: 'downtown',
    procedural: {
      shape: 'tower',
      baseColor: '#171c24',
      topColor: '#364559',
      leftColor: '#232d3d',
      rightColor: '#171e29',
      strokeColor: '#485a73',
      groundColor: '#232b36',
      accentColor: '#6fa2d4',
      heightScale: 1.25,
    },
    tags: ['downtown', 'corporate'],
  },
  bldg_downtown_tower_02: {
    key: 'bldg_downtown_tower_02',
    category: 'building',
    label: 'Steel Exchange Skyscraper',
    zoneHint: 'downtown',
    procedural: {
      shape: 'tower',
      baseColor: '#151a22',
      topColor: '#2d3746',
      leftColor: '#1e2530',
      rightColor: '#141922',
      strokeColor: '#3e4a5c',
      groundColor: '#202833',
      accentColor: '#d8d4c8',
      heightScale: 1.35,
    },
    tags: ['downtown', 'highrise'],
  },
  bldg_downtown_plaza_01: {
    key: 'bldg_downtown_plaza_01',
    category: 'building',
    label: 'Corporate Plaza Block',
    zoneHint: 'downtown',
    procedural: {
      shape: 'plaza',
      baseColor: '#1a2029',
      topColor: '#3b4554',
      leftColor: '#262f3b',
      rightColor: '#192028',
      strokeColor: '#566478',
      groundColor: '#252e3a',
      accentColor: '#6fa2d4',
      heightScale: 0.9,
    },
    tags: ['downtown', 'plaza'],
  },
  bldg_comm_strip_01: {
    key: 'bldg_comm_strip_01',
    category: 'building',
    label: 'Commercial Storefront Row',
    zoneHint: 'commercial',
    procedural: {
      shape: 'box',
      baseColor: '#1c1b18',
      topColor: '#3d372d',
      leftColor: '#2b2620',
      rightColor: '#1d1a16',
      strokeColor: '#50473a',
      groundColor: '#2a2822',
      accentColor: '#c8963e',
      heightScale: 0.85,
    },
    tags: ['commercial', 'retail'],
  },
  bldg_comm_strip_02: {
    key: 'bldg_comm_strip_02',
    category: 'building',
    label: 'Neon Strip Building',
    zoneHint: 'commercial',
    procedural: {
      shape: 'box',
      baseColor: '#1e1b19',
      topColor: '#403830',
      leftColor: '#2e2721',
      rightColor: '#1e1915',
      strokeColor: '#574c41',
      groundColor: '#2c2923',
      accentColor: '#d96363',
      heightScale: 0.9,
    },
    tags: ['commercial', 'strip'],
  },
  bldg_project_midrise_01: {
    key: 'bldg_project_midrise_01',
    category: 'building',
    label: 'Brick Project Mid-Rise',
    zoneHint: 'projects',
    procedural: {
      shape: 'box',
      baseColor: '#1c1517',
      topColor: '#462c30',
      leftColor: '#331f22',
      rightColor: '#221417',
      strokeColor: '#5c3b40',
      groundColor: '#262022',
      accentColor: '#b23a3a',
      heightScale: 1.05,
    },
    tags: ['projects', 'midrise', 'brick'],
  },
  bldg_project_midrise_02: {
    key: 'bldg_project_midrise_02',
    category: 'building',
    label: 'Concrete Section-8 Block',
    zoneHint: 'projects',
    procedural: {
      shape: 'box',
      baseColor: '#19191c',
      topColor: '#3d3c42',
      leftColor: '#2b2a2f',
      rightColor: '#1d1c20',
      strokeColor: '#525059',
      groundColor: '#242327',
      accentColor: '#9896a3',
      heightScale: 1.0,
    },
    tags: ['projects', 'concrete'],
  },
  bldg_project_courtyard_01: {
    key: 'bldg_project_courtyard_01',
    category: 'building',
    label: 'Project Courtyard Lot',
    zoneHint: 'projects',
    procedural: {
      shape: 'courtyard',
      baseColor: '#1a181a',
      topColor: '#363133',
      leftColor: '#272325',
      rightColor: '#1a1719',
      strokeColor: '#4a4346',
      groundColor: '#252124',
      accentColor: '#c8963e',
      heightScale: 0.75,
    },
    tags: ['projects', 'courtyard'],
  },
  bldg_hood_rowhouse_01: {
    key: 'bldg_hood_rowhouse_01',
    category: 'building',
    label: 'Hood Brick Rowhouse',
    zoneHint: 'hood',
    procedural: {
      shape: 'box',
      baseColor: '#1d181a',
      topColor: '#3a2b2f',
      leftColor: '#291e21',
      rightColor: '#1c1416',
      strokeColor: '#4f3b40',
      groundColor: '#292326',
      accentColor: '#d8d4c8',
      heightScale: 0.88,
    },
    tags: ['hood', 'residential'],
  },
  bldg_hood_rowhouse_02: {
    key: 'bldg_hood_rowhouse_02',
    category: 'building',
    label: 'Stoop Duplex Flat',
    zoneHint: 'hood',
    procedural: {
      shape: 'gable',
      baseColor: '#1c191a',
      topColor: '#362e30',
      leftColor: '#262022',
      rightColor: '#1a1517',
      strokeColor: '#4a3f42',
      groundColor: '#282225',
      accentColor: '#c8963e',
      heightScale: 0.82,
    },
    tags: ['hood', 'duplex'],
  },
  bldg_suburb_house_01: {
    key: 'bldg_suburb_house_01',
    category: 'building',
    label: 'Suburban Detached Home',
    zoneHint: 'suburbs',
    procedural: {
      shape: 'gable',
      baseColor: '#15211a',
      topColor: '#314539',
      leftColor: '#223027',
      rightColor: '#17211b',
      strokeColor: '#435e4d',
      groundColor: '#1b2b21',
      accentColor: '#4fb477',
      heightScale: 0.78,
    },
    tags: ['suburbs', 'home'],
  },
  bldg_suburb_house_02: {
    key: 'bldg_suburb_house_02',
    category: 'building',
    label: 'Cul-de-Sac Colonial',
    zoneHint: 'suburbs',
    procedural: {
      shape: 'gable',
      baseColor: '#17221c',
      topColor: '#3a4a40',
      leftColor: '#27342c',
      rightColor: '#1a231e',
      strokeColor: '#4d6356',
      groundColor: '#1c2b22',
      accentColor: '#d8d4c8',
      heightScale: 0.82,
    },
    tags: ['suburbs', 'house'],
  },
  bldg_suburb_mansion_01: {
    key: 'bldg_suburb_mansion_01',
    category: 'poi',
    label: 'Ridgecrest Estate Mansion',
    zoneHint: 'suburbs',
    poiHint: 'mansion',
    procedural: {
      shape: 'gable',
      baseColor: '#19241d',
      topColor: '#524938',
      leftColor: '#383226',
      rightColor: '#242018',
      strokeColor: '#75684f',
      groundColor: '#1d2d23',
      accentColor: '#c8963e',
      tag: 'MANOR',
      heightScale: 1.05,
    },
    tags: ['suburbs', 'mansion'],
  },
  bldg_industrial_factory_01: {
    key: 'bldg_industrial_factory_01',
    category: 'building',
    label: 'Heavy Factory Mill',
    zoneHint: 'industrial',
    procedural: {
      shape: 'warehouse',
      baseColor: '#18181a',
      topColor: '#373533',
      leftColor: '#272524',
      rightColor: '#1a1918',
      strokeColor: '#4d4a46',
      groundColor: '#222120',
      accentColor: '#c8723e',
      heightScale: 1.0,
    },
    tags: ['industrial', 'factory'],
  },
  bldg_industrial_warehouse_01: {
    key: 'bldg_industrial_warehouse_01',
    category: 'building',
    label: 'Freight Warehouse',
    zoneHint: 'industrial',
    procedural: {
      shape: 'warehouse',
      baseColor: '#19191b',
      topColor: '#323438',
      leftColor: '#242629',
      rightColor: '#18191b',
      strokeColor: '#464a52',
      groundColor: '#212225',
      accentColor: '#6fa2d4',
      heightScale: 0.92,
    },
    tags: ['industrial', 'warehouse'],
  },
  bldg_waterfront_boathouse_01: {
    key: 'bldg_waterfront_boathouse_01',
    category: 'building',
    label: 'Harbor Boathouse',
    zoneHint: 'waterfront',
    procedural: {
      shape: 'warehouse',
      baseColor: '#151e26',
      topColor: '#2d3f4d',
      leftColor: '#1f2c36',
      rightColor: '#151e26',
      strokeColor: '#415c70',
      groundColor: '#1b2630',
      accentColor: '#4a7ba7',
      heightScale: 0.85,
    },
    tags: ['waterfront', 'dock'],
  },
  bldg_waterfront_container_01: {
    key: 'bldg_waterfront_container_01',
    category: 'building',
    label: 'Container Yard Lot',
    zoneHint: 'waterfront',
    procedural: {
      shape: 'box',
      baseColor: '#161e24',
      topColor: '#304352',
      leftColor: '#212f3b',
      rightColor: '#162028',
      strokeColor: '#496378',
      groundColor: '#1e272f',
      accentColor: '#c8723e',
      heightScale: 0.72,
    },
    tags: ['waterfront', 'containers'],
  },

  // ---------------- POIS / LANDMARKS ----------------
  poi_home_apt: {
    key: 'poi_home_apt',
    category: 'poi',
    label: 'Starting Apartment Block',
    poiHint: 'home',
    procedural: {
      shape: 'box',
      baseColor: '#1f1d18',
      topColor: '#4a3d28',
      leftColor: '#332a1b',
      rightColor: '#221c12',
      strokeColor: '#c8963e',
      groundColor: '#28231c',
      accentColor: '#c8963e',
      tag: 'HOME',
      heightScale: 1.0,
    },
  },
  poi_restaurant_diner: {
    key: 'poi_restaurant_diner',
    category: 'poi',
    label: '24h Neighborhood Diner',
    poiHint: 'diner',
    procedural: {
      shape: 'box',
      baseColor: '#1c1b18',
      topColor: '#593d26',
      leftColor: '#3f2b1b',
      rightColor: '#2a1d12',
      strokeColor: '#d98a4a',
      groundColor: '#2a2721',
      accentColor: '#f5b041',
      tag: 'DINER',
    },
  },
  poi_liquor_store: {
    key: 'poi_liquor_store',
    category: 'poi',
    label: 'Corner Liquor & Lotto',
    poiHint: 'liquor',
    procedural: {
      shape: 'box',
      baseColor: '#1c181a',
      topColor: '#4d2b3b',
      leftColor: '#351d28',
      rightColor: '#23131b',
      strokeColor: '#9b4f73',
      groundColor: '#282125',
      accentColor: '#d9639b',
      tag: 'LIQUOR',
    },
  },
  poi_bar_lounge: {
    key: 'poi_bar_lounge',
    category: 'poi',
    label: 'Midnight Lounge & Bar',
    poiHint: 'bar',
    procedural: {
      shape: 'box',
      baseColor: '#181620',
      topColor: '#3d2c54',
      leftColor: '#2b1e3b',
      rightColor: '#1c1427',
      strokeColor: '#7c5cbf',
      groundColor: '#23202b',
      accentColor: '#a385e0',
      tag: 'BAR',
    },
  },
  poi_strip_club: {
    key: 'poi_strip_club',
    category: 'poi',
    label: 'Velvet Room Cabaret',
    poiHint: 'strip_club',
    procedural: {
      shape: 'box',
      baseColor: '#1d121b',
      topColor: '#4c1d3d',
      leftColor: '#35142a',
      rightColor: '#230d1c',
      strokeColor: '#e040fb',
      groundColor: '#261823',
      accentColor: '#ff5eb8',
      tag: 'VIP',
    },
  },
  poi_strip_club_02: {
    key: 'poi_strip_club_02',
    category: 'poi',
    label: 'Showgirl Palace Cabaret',
    poiHint: 'strip_club',
    procedural: {
      shape: 'box',
      baseColor: '#1c141d',
      topColor: '#542144',
      leftColor: '#3b1730',
      rightColor: '#271020',
      strokeColor: '#ff70c6',
      groundColor: '#291a26',
      accentColor: '#ffd466',
      tag: 'CABARET',
    },
  },
  poi_nightclub: {
    key: 'poi_nightclub',
    category: 'poi',
    label: 'Pulse Ultra-Lounge',
    poiHint: 'nightclub',
    procedural: {
      shape: 'tower',
      baseColor: '#111622',
      topColor: '#1f365c',
      leftColor: '#162642',
      rightColor: '#0e192c',
      strokeColor: '#00e5ff',
      groundColor: '#161c29',
      accentColor: '#38e8ff',
      tag: 'CLUB',
    },
  },
  poi_nightclub_02: {
    key: 'poi_nightclub_02',
    category: 'poi',
    label: 'Warehouse 9 Afterhours',
    poiHint: 'nightclub',
    procedural: {
      shape: 'warehouse',
      baseColor: '#13141f',
      topColor: '#2e2452',
      leftColor: '#20193b',
      rightColor: '#151026',
      strokeColor: '#7c4dff',
      groundColor: '#1a1b26',
      accentColor: '#00e5ff',
      tag: 'RAVE',
    },
  },
  poi_gas_station: {
    key: 'poi_gas_station',
    category: 'poi',
    label: 'Metro Gas & Mini-Mart',
    poiHint: 'gas_station',
    procedural: {
      shape: 'plaza',
      baseColor: '#1a1c1d',
      topColor: '#2c4740',
      leftColor: '#1f322d',
      rightColor: '#15221f',
      strokeColor: '#4fb477',
      groundColor: '#242728',
      accentColor: '#4fb477',
      tag: 'FUEL',
    },
  },
  poi_strip_mall: {
    key: 'poi_strip_mall',
    category: 'poi',
    label: 'Avenue Strip Mall',
    poiHint: 'strip_mall',
    procedural: {
      shape: 'box',
      baseColor: '#1d1c19',
      topColor: '#463f33',
      leftColor: '#302b23',
      rightColor: '#201d17',
      strokeColor: '#7d705a',
      groundColor: '#2b2923',
      accentColor: '#c8963e',
      tag: 'PLAZA',
    },
  },
  poi_transit_hub: {
    key: 'poi_transit_hub',
    category: 'poi',
    label: 'Central Train Station',
    poiHint: 'transit_hub',
    procedural: {
      shape: 'plaza',
      baseColor: '#161d26',
      topColor: '#324961',
      leftColor: '#233344',
      rightColor: '#18222e',
      strokeColor: '#6fa2d4',
      groundColor: '#222b36',
      accentColor: '#6fa2d4',
      tag: 'STATION',
    },
  },
  poi_rail_stop: {
    key: 'poi_rail_stop',
    category: 'poi',
    label: 'Rail Platform Stop',
    poiHint: 'rail_stop',
    procedural: {
      shape: 'plaza',
      baseColor: '#181c22',
      topColor: '#35404e',
      leftColor: '#242c36',
      rightColor: '#1a2028',
      strokeColor: '#8ba8c4',
      groundColor: '#242a32',
      accentColor: '#d6a754',
      tag: 'STOP',
    },
  },
  poi_clinic_medical: {
    key: 'poi_clinic_medical',
    category: 'poi',
    label: 'Mercy Clinic & DNA Lab',
    poiHint: 'clinic',
    procedural: {
      shape: 'box',
      baseColor: '#1b2024',
      topColor: '#424d57',
      leftColor: '#2e363d',
      rightColor: '#1f252a',
      strokeColor: '#d8d4c8',
      groundColor: '#262d33',
      accentColor: '#e05a5a',
      tag: 'CLINIC',
    },
  },
  poi_courthouse: {
    key: 'poi_courthouse',
    category: 'poi',
    label: 'County Courthouse',
    poiHint: 'courthouse',
    procedural: {
      shape: 'tower',
      baseColor: '#181c22',
      topColor: '#47453e',
      leftColor: '#33312c',
      rightColor: '#22211d',
      strokeColor: '#c8963e',
      groundColor: '#232830',
      accentColor: '#c8963e',
      tag: 'COURT',
      heightScale: 1.15,
    },
  },
  poi_precinct_pd: {
    key: 'poi_precinct_pd',
    category: 'poi',
    label: 'Central Police Precinct',
    poiHint: 'precinct',
    procedural: {
      shape: 'tower',
      baseColor: '#161c26',
      topColor: '#2b3e59',
      leftColor: '#1d2b3d',
      rightColor: '#131d29',
      strokeColor: '#4a7ba7',
      groundColor: '#202936',
      accentColor: '#6fa2d4',
      tag: 'PD',
    },
  },
  poi_bank_civic: {
    key: 'poi_bank_civic',
    category: 'poi',
    label: 'First Civic Bank',
    poiHint: 'bank',
    procedural: {
      shape: 'tower',
      baseColor: '#171d24',
      topColor: '#334d44',
      leftColor: '#233630',
      rightColor: '#172420',
      strokeColor: '#4fb477',
      groundColor: '#212932',
      accentColor: '#4fb477',
      tag: 'BANK',
      heightScale: 1.2,
    },
  },
  poi_pawn_shop: {
    key: 'poi_pawn_shop',
    category: 'poi',
    label: 'Goldline Pawn & Armory',
    poiHint: 'pawn',
    procedural: {
      shape: 'box',
      baseColor: '#1d1a16',
      topColor: '#4d4126',
      leftColor: '#362e1b',
      rightColor: '#241f12',
      strokeColor: '#c8963e',
      groundColor: '#29261f',
      accentColor: '#e8c458',
      tag: 'PAWN',
    },
  },
  poi_stash_house: {
    key: 'poi_stash_house',
    category: 'poi',
    label: 'Alley Plug & Stash House',
    poiHint: 'stash_house',
    procedural: {
      shape: 'warehouse',
      baseColor: '#1a1516',
      topColor: '#452427',
      leftColor: '#30191b',
      rightColor: '#201112',
      strokeColor: '#b23a3a',
      groundColor: '#251e20',
      accentColor: '#d96363',
      tag: 'STASH',
    },
  },
  poi_gym_boxing: {
    key: 'poi_gym_boxing',
    category: 'poi',
    label: 'Ironhouse Boxing Gym',
    poiHint: 'gym',
    procedural: {
      shape: 'warehouse',
      baseColor: '#1a181a',
      topColor: '#472a2e',
      leftColor: '#331d20',
      rightColor: '#221315',
      strokeColor: '#d96363',
      groundColor: '#272326',
      accentColor: '#d96363',
      tag: 'GYM',
    },
  },
  poi_studio_rec: {
    key: 'poi_studio_rec',
    category: 'poi',
    label: 'Midnight Sound Studio',
    poiHint: 'studio',
    procedural: {
      shape: 'tower',
      baseColor: '#171722',
      topColor: '#3d305c',
      leftColor: '#2a2140',
      rightColor: '#1c162b',
      strokeColor: '#7c5cbf',
      groundColor: '#22212e',
      accentColor: '#a385e0',
      tag: 'STUDIO',
    },
  },
  poi_barber_shop: {
    key: 'poi_barber_shop',
    category: 'poi',
    label: 'Fade Lab Barbershop',
    poiHint: 'barber',
    procedural: {
      shape: 'box',
      baseColor: '#1c181d',
      topColor: '#4a2c38',
      leftColor: '#331e27',
      rightColor: '#22141a',
      strokeColor: '#e07a7a',
      groundColor: '#282229',
      accentColor: '#6fa2d4',
      tag: 'FADE',
    },
  },
  poi_laundromat: {
    key: 'poi_laundromat',
    category: 'poi',
    label: 'Spin Cycle Laundromat',
    poiHint: 'laundromat',
    procedural: {
      shape: 'box',
      baseColor: '#191d21',
      topColor: '#2d4757',
      leftColor: '#1f323d',
      rightColor: '#152229',
      strokeColor: '#6fa2d4',
      groundColor: '#24292e',
      accentColor: '#8ad4f5',
      tag: 'WASH',
    },
  },
  poi_autoshop: {
    key: 'poi_autoshop',
    category: 'poi',
    label: 'Main St Auto & Garage',
    poiHint: 'autoshop',
    procedural: {
      shape: 'warehouse',
      baseColor: '#1a1a1c',
      topColor: '#3f3b31',
      leftColor: '#2c2922',
      rightColor: '#1d1b17',
      strokeColor: '#c8963e',
      groundColor: '#262522',
      accentColor: '#c8963e',
      tag: 'AUTO',
    },
  },
  poi_factory_plant: {
    key: 'poi_factory_plant',
    category: 'poi',
    label: 'Foundry & Freight Plant',
    poiHint: 'factory',
    procedural: {
      shape: 'warehouse',
      baseColor: '#18181a',
      topColor: '#42352c',
      leftColor: '#2e251e',
      rightColor: '#1f1914',
      strokeColor: '#c8723e',
      groundColor: '#22201e',
      accentColor: '#e08955',
      tag: 'PLANT',
      heightScale: 1.05,
    },
  },
  poi_corner_store: {
    key: 'poi_corner_store',
    category: 'poi',
    label: '24/7 Corner Store',
    poiHint: 'corner',
    procedural: {
      shape: 'box',
      baseColor: '#1d1a19',
      topColor: '#42362a',
      leftColor: '#2e251d',
      rightColor: '#1f1913',
      strokeColor: '#c8963e',
      groundColor: '#292421',
      accentColor: '#4fb477',
      tag: 'STOP',
    },
  },
  poi_dock_pier: {
    key: 'poi_dock_pier',
    category: 'poi',
    label: 'Harbor Cargo Pier',
    poiHint: 'dock',
    procedural: {
      shape: 'dock',
      baseColor: '#152029',
      topColor: '#4a3d2e',
      leftColor: '#332a20',
      rightColor: '#211b15',
      strokeColor: '#6fa2d4',
      groundColor: '#1a2d3d',
      accentColor: '#c8963e',
      tag: 'PIER',
    },
  },

  // ---------------- ROADS & INFRASTRUCTURE ----------------
  road_arterial: {
    key: 'road_arterial',
    category: 'road',
    label: 'Arterial Avenue',
    roadHint: 'arterial',
    procedural: {
      shape: 'road',
      baseColor: '#111216',
      topColor: '#17191f',
      leftColor: '#13151a',
      rightColor: '#0e1014',
      strokeColor: '#2d313d',
      groundColor: '#111216',
      accentColor: '#c8963e',
    },
  },
  road_street: {
    key: 'road_street',
    category: 'road',
    label: 'City Street',
    roadHint: 'street',
    procedural: {
      shape: 'road',
      baseColor: '#14151a',
      topColor: '#1a1c22',
      leftColor: '#15171c',
      rightColor: '#101216',
      strokeColor: '#282b36',
      groundColor: '#14151a',
      accentColor: '#7a7885',
    },
  },
  road_alley: {
    key: 'road_alley',
    category: 'road',
    label: 'Narrow Alleyway',
    roadHint: 'alley',
    procedural: {
      shape: 'road',
      baseColor: '#161518',
      topColor: '#1c1b1f',
      leftColor: '#161518',
      rightColor: '#111013',
      strokeColor: '#29272d',
      groundColor: '#161518',
      accentColor: '#4e4b57',
    },
  },
  road_footpath: {
    key: 'road_footpath',
    category: 'road',
    label: 'Park Footpath',
    roadHint: 'footpath',
    procedural: {
      shape: 'road',
      baseColor: '#18241d',
      topColor: '#25332a',
      leftColor: '#1d2922',
      rightColor: '#141c17',
      strokeColor: '#364d3e',
      groundColor: '#19261e',
      accentColor: '#7c8f7d',
    },
  },
  road_bridge: {
    key: 'road_bridge',
    category: 'road',
    label: 'River Steel Bridge',
    roadHint: 'bridge',
    procedural: {
      shape: 'bridge',
      baseColor: '#112233',
      topColor: '#2b303a',
      leftColor: '#1e2229',
      rightColor: '#15181d',
      strokeColor: '#6b7588',
      groundColor: '#142b3d',
      accentColor: '#c8963e',
    },
  },

  // ---------------- NATURAL ENVIRONMENT & PARKS ----------------
  env_water_river: {
    key: 'env_water_river',
    category: 'env',
    label: 'River Channel',
    zoneHint: 'waterfront',
    procedural: {
      shape: 'water',
      baseColor: '#0e2230',
      topColor: '#16354a',
      leftColor: '#11293a',
      rightColor: '#0b1d29',
      strokeColor: '#224b66',
      groundColor: '#0e2230',
      accentColor: '#4a7ba7',
    },
  },
  env_water_lake: {
    key: 'env_water_lake',
    category: 'env',
    label: 'Harbor Bay Water',
    zoneHint: 'waterfront',
    procedural: {
      shape: 'water',
      baseColor: '#0c1d2b',
      topColor: '#132d40',
      leftColor: '#0e2333',
      rightColor: '#091824',
      strokeColor: '#1e425c',
      groundColor: '#0c1d2b',
      accentColor: '#5287b8',
    },
  },
  env_greenbelt_hill: {
    key: 'env_greenbelt_hill',
    category: 'env',
    label: 'Greenbelt Ridge',
    zoneHint: 'park',
    procedural: {
      shape: 'hill',
      baseColor: '#132118',
      topColor: '#213a29',
      leftColor: '#182b1e',
      rightColor: '#101d14',
      strokeColor: '#2e4f39',
      groundColor: '#142419',
      accentColor: '#4fb477',
    },
  },
  env_park_trees: {
    key: 'env_park_trees',
    category: 'env',
    label: 'Public Park Grove',
    zoneHint: 'park',
    poiHint: 'park',
    procedural: {
      shape: 'park',
      baseColor: '#132219',
      topColor: '#233d2c',
      leftColor: '#1a2d21',
      rightColor: '#111e16',
      strokeColor: '#2f523b',
      groundColor: '#16281c',
      accentColor: '#4fb477',
      tag: 'PARK',
    },
  },
  env_park_pond: {
    key: 'env_park_pond',
    category: 'env',
    label: 'Park Duck Pond',
    zoneHint: 'park',
    procedural: {
      shape: 'water',
      baseColor: '#122933',
      topColor: '#1a3c4a',
      leftColor: '#15313d',
      rightColor: '#0f222b',
      strokeColor: '#29576b',
      groundColor: '#172b21',
      accentColor: '#6fa2d4',
    },
  },
  env_park_court: {
    key: 'env_park_court',
    category: 'poi',
    label: 'Streetball Blacktop Court',
    zoneHint: 'park',
    poiHint: 'court',
    procedural: {
      shape: 'court',
      baseColor: '#1b2421',
      topColor: '#233630',
      leftColor: '#1b2924',
      rightColor: '#141e1b',
      strokeColor: '#c8963e',
      groundColor: '#1e2b25',
      accentColor: '#c8963e',
      tag: 'COURT',
    },
  },
  env_park_lot: {
    key: 'env_park_lot',
    category: 'env',
    label: 'Open Field / Vacant Lot',
    zoneHint: 'park',
    procedural: {
      shape: 'park',
      baseColor: '#19211a',
      topColor: '#263327',
      leftColor: '#1e281f',
      rightColor: '#141b15',
      strokeColor: '#364738',
      groundColor: '#1b241c',
      accentColor: '#7b8a77',
    },
  },
  env_dock_pier: {
    key: 'env_dock_pier',
    category: 'env',
    label: 'Timber Dock Pier',
    zoneHint: 'waterfront',
    procedural: {
      shape: 'dock',
      baseColor: '#16222c',
      topColor: '#3f3427',
      leftColor: '#2c241b',
      rightColor: '#1d1711',
      strokeColor: '#5c4b37',
      groundColor: '#152736',
      accentColor: '#c8963e',
    },
  },

  // ---------------- PROPS ----------------
  prop_streetlight: {
    key: 'prop_streetlight',
    category: 'prop',
    label: 'Streetlamp',
    procedural: {
      shape: 'box',
      baseColor: '#262930',
      topColor: '#ffd98a',
      leftColor: '#1d2026',
      rightColor: '#14161a',
      strokeColor: '#3b404d',
      groundColor: 'transparent',
      accentColor: '#ffd98a',
    },
  },
  prop_tree: {
    key: 'prop_tree',
    category: 'prop',
    label: 'Oak / Maple Tree',
    procedural: {
      shape: 'park',
      baseColor: '#1c3b28',
      topColor: '#2e6141',
      leftColor: '#244d33',
      rightColor: '#173322',
      strokeColor: '#3f8057',
      groundColor: 'transparent',
      accentColor: '#4fb477',
    },
  },
  prop_shipping_container: {
    key: 'prop_shipping_container',
    category: 'prop',
    label: 'Shipping Container',
    procedural: {
      shape: 'box',
      baseColor: '#2b4760',
      topColor: '#3c6285',
      leftColor: '#2e4d69',
      rightColor: '#1f3548',
      strokeColor: '#5683ab',
      groundColor: 'transparent',
      accentColor: '#c8723e',
    },
  },
  prop_smokestack: {
    key: 'prop_smokestack',
    category: 'prop',
    label: 'Factory Smokestack',
    procedural: {
      shape: 'tower',
      baseColor: '#2e2b2b',
      topColor: '#4a4343',
      leftColor: '#383333',
      rightColor: '#242020',
      strokeColor: '#695f5f',
      groundColor: 'transparent',
      accentColor: '#b23a3a',
    },
  },
  prop_dumpster: {
    key: 'prop_dumpster',
    category: 'prop',
    label: 'Alley Dumpster',
    procedural: {
      shape: 'box',
      baseColor: '#21362a',
      topColor: '#2e4d3b',
      leftColor: '#233b2d',
      rightColor: '#18291f',
      strokeColor: '#3c614b',
      groundColor: 'transparent',
      accentColor: '#4fb477',
    },
  },
  prop_bench: {
    key: 'prop_bench',
    category: 'prop',
    label: 'Park Bench',
    procedural: {
      shape: 'box',
      baseColor: '#3a2d22',
      topColor: '#524030',
      leftColor: '#3d2f23',
      rightColor: '#291f17',
      strokeColor: '#6b533e',
      groundColor: 'transparent',
    },
  },
  prop_hydrant: {
    key: 'prop_hydrant',
    category: 'prop',
    label: 'Fire Hydrant',
    procedural: {
      shape: 'box',
      baseColor: '#8c2b2b',
      topColor: '#b23a3a',
      leftColor: '#782424',
      rightColor: '#591a1a',
      strokeColor: '#d96363',
      groundColor: 'transparent',
    },
  },
  prop_fence_wood: {
    key: 'prop_fence_wood',
    category: 'prop',
    label: 'Split-Rail Fence',
    procedural: {
      shape: 'box',
      baseColor: '#4f3b29',
      topColor: '#6e523a',
      leftColor: '#59422f',
      rightColor: '#3a2b1e',
      strokeColor: '#876749',
      groundColor: 'transparent',
    },
  },
  prop_fence_chain: {
    key: 'prop_fence_chain',
    category: 'prop',
    label: 'Chain-Link Perimeter Fence',
    procedural: {
      shape: 'box',
      baseColor: '#474c54',
      topColor: '#78808c',
      leftColor: '#5d636e',
      rightColor: '#363a42',
      strokeColor: '#969faa',
      groundColor: 'transparent',
    },
  },
  prop_propane_tank: {
    key: 'prop_propane_tank',
    category: 'prop',
    label: 'Rural Propane Tank',
    procedural: {
      shape: 'box',
      baseColor: '#8c8a82',
      topColor: '#c9c5b9',
      leftColor: '#aba79c',
      rightColor: '#6e6b64',
      strokeColor: '#d8d4c8',
      groundColor: 'transparent',
    },
  },
  prop_roadside_sign: {
    key: 'prop_roadside_sign',
    category: 'prop',
    label: 'Roadside Timber Sign',
    procedural: {
      shape: 'box',
      baseColor: '#4f3e2e',
      topColor: '#c8963e',
      leftColor: '#8a6933',
      rightColor: '#5c4623',
      strokeColor: '#e3b868',
      groundColor: 'transparent',
    },
  },
  prop_hay_bale: {
    key: 'prop_hay_bale',
    category: 'prop',
    label: 'Rolled Hay Bale',
    procedural: {
      shape: 'box',
      baseColor: '#786234',
      topColor: '#b89852',
      leftColor: '#967b41',
      rightColor: '#635029',
      strokeColor: '#cfa95f',
      groundColor: 'transparent',
    },
  },
  prop_rusted_wreck: {
    key: 'prop_rusted_wreck',
    category: 'prop',
    label: 'Rusted Car Hull',
    procedural: {
      shape: 'box',
      baseColor: '#4f2c22',
      topColor: '#7d4434',
      leftColor: '#633528',
      rightColor: '#3d2119',
      strokeColor: '#9c5642',
      groundColor: 'transparent',
    },
  },
  prop_utility_pole: {
    key: 'prop_utility_pole',
    category: 'prop',
    label: 'Wooden Utility Pole',
    procedural: {
      shape: 'tower',
      baseColor: '#3d2d20',
      topColor: '#6b5039',
      leftColor: '#523c2b',
      rightColor: '#33251a',
      strokeColor: '#8a684b',
      groundColor: 'transparent',
    },
  },

  bldg_art_deco_tower: {
    key: 'bldg_art_deco_tower',
    category: 'building',
    label: 'Art Deco Setback Tower',
    zoneHint: 'downtown',
    procedural: {
      shape: 'tower',
      baseColor: '#2d2822',
      topColor: '#8c8172',
      leftColor: '#695f52',
      rightColor: '#453e35',
      strokeColor: '#a69885',
      groundColor: '#36312c',
      accentColor: '#dfd0ab',
      heightScale: 1.32,
    },
    tags: ['downtown', 'art_deco', 'landmark'],
  },
  bldg_parking_deck: {
    key: 'bldg_parking_deck',
    category: 'building',
    label: 'Open-Ramp Parking Deck',
    zoneHint: 'commercial',
    procedural: {
      shape: 'box',
      baseColor: '#22262e',
      topColor: '#585f6b',
      leftColor: '#444852',
      rightColor: '#2c3038',
      strokeColor: '#6c7380',
      groundColor: '#2b2f38',
      accentColor: '#4a85c2',
      heightScale: 0.78,
    },
    tags: ['downtown', 'commercial', 'parking'],
  },
  bldg_church_steeple: {
    key: 'bldg_church_steeple',
    category: 'building',
    label: 'Parish Church & Steeple',
    zoneHint: 'hood',
    procedural: {
      shape: 'gable',
      baseColor: '#2a2826',
      topColor: '#4d7369',
      leftColor: '#7a7268',
      rightColor: '#524c45',
      strokeColor: '#9c9286',
      groundColor: '#33302d',
      accentColor: '#d9c598',
      heightScale: 1.08,
    },
    tags: ['hood', 'suburbs', 'landmark'],
  },
  bldg_clocktower: {
    key: 'bldg_clocktower',
    category: 'building',
    label: 'Civic Clocktower',
    zoneHint: 'downtown',
    procedural: {
      shape: 'tower',
      baseColor: '#2c2924',
      topColor: '#4d7369',
      leftColor: '#82786a',
      rightColor: '#575046',
      strokeColor: '#aba08e',
      groundColor: '#36322d',
      accentColor: '#f7dfa0',
      heightScale: 1.18,
    },
    tags: ['downtown', 'civic', 'landmark'],
  },
  bldg_corner_bodega: {
    key: 'bldg_corner_bodega',
    category: 'building',
    label: 'Corner Bodega & Awning',
    zoneHint: 'commercial',
    procedural: {
      shape: 'box',
      baseColor: '#2b211c',
      topColor: '#6e5244',
      leftColor: '#8c4c36',
      rightColor: '#5e3022',
      strokeColor: '#a6988a',
      groundColor: '#332924',
      accentColor: '#c4533e',
      heightScale: 0.72,
    },
    tags: ['commercial', 'hood', 'projects', 'shop'],
  },

  // ---------------- BIOME TERRAIN & RURAL STRUCTURES ----------------
  env_desert_sand: {
    key: 'env_desert_sand',
    category: 'env',
    label: 'Desert Sand Flats',
    zoneHint: 'desert',
    procedural: {
      shape: 'park',
      baseColor: '#342b1f',
      topColor: '#483c2a',
      leftColor: '#382e20',
      rightColor: '#282016',
      strokeColor: '#5a4b35',
      groundColor: '#342b1f',
      accentColor: '#c89b5d',
    },
  },
  env_desert_mesa: {
    key: 'env_desert_mesa',
    category: 'env',
    label: 'Red Rock Mesa',
    zoneHint: 'desert',
    procedural: {
      shape: 'hill',
      baseColor: '#3a2a20',
      topColor: '#7a4b36',
      leftColor: '#613a2a',
      rightColor: '#3f251b',
      strokeColor: '#8f5b42',
      groundColor: '#342b1f',
      accentColor: '#c97b56',
    },
  },
  env_desert_cactus: {
    key: 'env_desert_cactus',
    category: 'env',
    label: 'Saguaro & Scrub',
    zoneHint: 'desert',
    procedural: {
      shape: 'park',
      baseColor: '#342b1f',
      topColor: '#4c5f3b',
      leftColor: '#394a2d',
      rightColor: '#28331e',
      strokeColor: '#627a4d',
      groundColor: '#342b1f',
      accentColor: '#78965d',
    },
  },
  env_desert_outpost: {
    key: 'env_desert_outpost',
    category: 'building',
    label: 'Dry-Heat Outpost',
    zoneHint: 'rural',
    procedural: {
      shape: 'box',
      baseColor: '#342b1f',
      topColor: '#6e5b46',
      leftColor: '#514334',
      rightColor: '#372d22',
      strokeColor: '#8c7459',
      groundColor: '#342b1f',
      accentColor: '#d9984e',
    },
  },
  env_desert_solar: {
    key: 'env_desert_solar',
    category: 'building',
    label: 'Solar Relay Array',
    zoneHint: 'desert',
    procedural: {
      shape: 'box',
      baseColor: '#342b1f',
      topColor: '#304966',
      leftColor: '#23364c',
      rightColor: '#182534',
      strokeColor: '#5e88b8',
      groundColor: '#342b1f',
      accentColor: '#7cb1ed',
    },
  },
  env_pine_woods: {
    key: 'env_pine_woods',
    category: 'env',
    label: 'Pine Timber Woods',
    zoneHint: 'woods',
    procedural: {
      shape: 'park',
      baseColor: '#121f17',
      topColor: '#1f3b2a',
      leftColor: '#172d20',
      rightColor: '#0e1d14',
      strokeColor: '#2b523b',
      groundColor: '#121f17',
      accentColor: '#3f7854',
    },
  },
  env_forest_cabin: {
    key: 'env_forest_cabin',
    category: 'building',
    label: 'Woodland Cabin',
    zoneHint: 'rural',
    procedural: {
      shape: 'gable',
      baseColor: '#121f17',
      topColor: '#593b2a',
      leftColor: '#422c1f',
      rightColor: '#2d1e15',
      strokeColor: '#754e38',
      groundColor: '#142219',
      accentColor: '#d9a459',
    },
  },
  env_logging_yard: {
    key: 'env_logging_yard',
    category: 'building',
    label: 'Timber & Sawmill Lot',
    zoneHint: 'rural',
    procedural: {
      shape: 'warehouse',
      baseColor: '#1a1c17',
      topColor: '#664a32',
      leftColor: '#4a3524',
      rightColor: '#332418',
      strokeColor: '#846144',
      groundColor: '#1e1c16',
      accentColor: '#c8963e',
    },
  },
  env_rock_outcrop: {
    key: 'env_rock_outcrop',
    category: 'env',
    label: 'Granite Outcrop',
    zoneHint: 'woods',
    procedural: {
      shape: 'hill',
      baseColor: '#161e19',
      topColor: '#545b5a',
      leftColor: '#3e4444',
      rightColor: '#292e2e',
      strokeColor: '#6f7877',
      groundColor: '#142018',
      accentColor: '#8d9996',
    },
  },
  env_beach_sand: {
    key: 'env_beach_sand',
    category: 'env',
    label: 'Open Sandy Beach',
    zoneHint: 'beach',
    procedural: {
      shape: 'park',
      baseColor: '#322d22',
      topColor: '#494232',
      leftColor: '#3a3427',
      rightColor: '#29251c',
      strokeColor: '#5e5541',
      groundColor: '#322d22',
      accentColor: '#b8aa88',
    },
  },
  env_dune_grass: {
    key: 'env_dune_grass',
    category: 'env',
    label: 'Dune Grass & Driftwood',
    zoneHint: 'beach',
    procedural: {
      shape: 'park',
      baseColor: '#322d22',
      topColor: '#495238',
      leftColor: '#373e2a',
      rightColor: '#262b1d',
      strokeColor: '#636e4b',
      groundColor: '#322d22',
      accentColor: '#869666',
    },
  },
  env_beach_boardwalk: {
    key: 'env_beach_boardwalk',
    category: 'env',
    label: 'Weathered Boardwalk',
    zoneHint: 'beach',
    procedural: {
      shape: 'dock',
      baseColor: '#2e2920',
      topColor: '#524535',
      leftColor: '#3d3327',
      rightColor: '#2a231a',
      strokeColor: '#6e5c47',
      groundColor: '#322d22',
      accentColor: '#b89e7d',
    },
  },
  env_bait_shack: {
    key: 'env_bait_shack',
    category: 'building',
    label: 'Bait & Tackle Shack',
    zoneHint: 'rural',
    procedural: {
      shape: 'gable',
      baseColor: '#2c2921',
      topColor: '#3e5e61',
      leftColor: '#2e4649',
      rightColor: '#1f3032',
      strokeColor: '#598489',
      groundColor: '#322d22',
      accentColor: '#e0b36a',
    },
  },
  env_meadow_field: {
    key: 'env_meadow_field',
    category: 'env',
    label: 'Tall Grass Pasture',
    zoneHint: 'meadow',
    procedural: {
      shape: 'park',
      baseColor: '#1b2419',
      topColor: '#2e3d28',
      leftColor: '#232f1e',
      rightColor: '#182015',
      strokeColor: '#425739',
      groundColor: '#1b2419',
      accentColor: '#6e8c54',
    },
  },
  env_dirt_track: {
    key: 'env_dirt_track',
    category: 'env',
    label: 'Backcountry Dirt Strip',
    zoneHint: 'meadow',
    procedural: {
      shape: 'park',
      baseColor: '#242018',
      topColor: '#3c3426',
      leftColor: '#2e281d',
      rightColor: '#1f1b13',
      strokeColor: '#524734',
      groundColor: '#201e17',
      accentColor: '#8f7d60',
    },
  },
  env_barn_silo: {
    key: 'env_barn_silo',
    category: 'building',
    label: 'Barn & Grain Silo',
    zoneHint: 'rural',
    procedural: {
      shape: 'warehouse',
      baseColor: '#202119',
      topColor: '#69322c',
      leftColor: '#4f2520',
      rightColor: '#361916',
      strokeColor: '#8c443b',
      groundColor: '#21201a',
      accentColor: '#d9c8b4',
    },
  },
  env_trailer_park: {
    key: 'env_trailer_park',
    category: 'building',
    label: 'Single-Wide Trailer Lot',
    zoneHint: 'rural',
    procedural: {
      shape: 'box',
      baseColor: '#22211c',
      topColor: '#6e6a61',
      leftColor: '#524e47',
      rightColor: '#383530',
      strokeColor: '#8c877c',
      groundColor: '#24211b',
      accentColor: '#c8963e',
    },
  },
  env_scrap_yard: {
    key: 'env_scrap_yard',
    category: 'building',
    label: 'Auto Scrapyard',
    zoneHint: 'rural',
    procedural: {
      shape: 'warehouse',
      baseColor: '#1c1b18',
      topColor: '#4f463d',
      leftColor: '#3a332c',
      rightColor: '#26221d',
      strokeColor: '#6e5e4e',
      groundColor: '#211e19',
      accentColor: '#b56747',
    },
  },
  env_water_tower: {
    key: 'env_water_tower',
    category: 'building',
    label: 'County Water Tower',
    zoneHint: 'rural',
    procedural: {
      shape: 'tower',
      baseColor: '#21201a',
      topColor: '#5a6369',
      leftColor: '#42494e',
      rightColor: '#2c3135',
      strokeColor: '#7a868f',
      groundColor: '#21201a',
      accentColor: '#d8d4c8',
    },
  },
  env_motel_strip: {
    key: 'env_motel_strip',
    category: 'building',
    label: 'Roadside Motor Inn',
    zoneHint: 'rural',
    procedural: {
      shape: 'box',
      baseColor: '#221e1a',
      topColor: '#5c4b41',
      leftColor: '#44372f',
      rightColor: '#2d241f',
      strokeColor: '#7d6658',
      groundColor: '#26201a',
      accentColor: '#e08d55',
    },
  },
  env_power_substation: {
    key: 'env_power_substation',
    category: 'building',
    label: 'Power Substation',
    zoneHint: 'rural',
    procedural: {
      shape: 'warehouse',
      baseColor: '#1c1e22',
      topColor: '#4c545e',
      leftColor: '#363c45',
      rightColor: '#23282e',
      strokeColor: '#d6a754',
      groundColor: '#232528',
      accentColor: '#e3b252',
      tag: 'POWER',
    },
  },
  env_pump_house: {
    key: 'env_pump_house',
    category: 'building',
    label: 'Water Pump House',
    zoneHint: 'rural',
    procedural: {
      shape: 'box',
      baseColor: '#1d2124',
      topColor: '#4a575e',
      leftColor: '#364147',
      rightColor: '#232a2e',
      strokeColor: '#6fa2d4',
      groundColor: '#232729',
      accentColor: '#6fa2d4',
      tag: 'PUMP',
    },
  },
};

const CUSTOM_OVERRIDES: Record<string, Partial<AssetDefinition>> = {};
const IMAGE_CACHE = new Map<string, HTMLImageElement | 'loading' | 'error'>();

export function registerAssetPack(pack: Record<string, Partial<AssetDefinition> | string>): void {
  for (const [key, entry] of Object.entries(pack)) {
    if (typeof entry === 'string') {
      CUSTOM_OVERRIDES[key] = { ...(CUSTOM_OVERRIDES[key] ?? {}), imageSrc: entry };
    } else {
      CUSTOM_OVERRIDES[key] = {
        ...(CUSTOM_OVERRIDES[key] ?? {}),
        ...entry,
        procedural: entry.procedural
          ? { ...(ASSET_REGISTRY[key]?.procedural ?? fallbackStyleForKey(key)), ...entry.procedural }
          : CUSTOM_OVERRIDES[key]?.procedural,
      };
    }
  }
}

export function clearCustomAssetPack(): void {
  for (const key of Object.keys(CUSTOM_OVERRIDES)) {
    delete CUSTOM_OVERRIDES[key];
  }
}

function fallbackStyleForKey(
  key: string,
  zoneHint?: ZoneType,
  poiHint?: PoiType | null
): ProceduralAssetStyle {
  if (key.includes('water') || key.includes('pond')) {
    return ASSET_REGISTRY.env_water_river.procedural;
  }
  if (key.includes('bridge')) return ASSET_REGISTRY.road_bridge.procedural;
  if (key.includes('road') || key.includes('alley') || key.includes('footpath')) {
    return ASSET_REGISTRY.road_street.procedural;
  }
  if (key.includes('court')) return ASSET_REGISTRY.env_park_court.procedural;
  if (key.includes('desert') || zoneHint === 'desert') return ASSET_REGISTRY.env_desert_sand.procedural;
  if (key.includes('pine') || zoneHint === 'woods') return ASSET_REGISTRY.env_pine_woods.procedural;
  if (key.includes('beach') || key.includes('dune') || zoneHint === 'beach') return ASSET_REGISTRY.env_beach_sand.procedural;
  if (key.includes('meadow') || zoneHint === 'meadow') return ASSET_REGISTRY.env_meadow_field.procedural;
  if (zoneHint === 'rural') return ASSET_REGISTRY.env_barn_silo.procedural;
  if (key.includes('park') || zoneHint === 'park') return ASSET_REGISTRY.env_park_trees.procedural;
  if (poiHint === 'clinic') return ASSET_REGISTRY.poi_clinic_medical.procedural;
  if (poiHint === 'precinct') return ASSET_REGISTRY.poi_precinct_pd.procedural;
  if (poiHint === 'bank') return ASSET_REGISTRY.poi_bank_civic.procedural;
  if (poiHint === 'courthouse') return ASSET_REGISTRY.poi_courthouse.procedural;
  if (zoneHint === 'downtown') return ASSET_REGISTRY.bldg_downtown_tower_01.procedural;
  if (zoneHint === 'commercial') return ASSET_REGISTRY.bldg_comm_strip_01.procedural;
  if (zoneHint === 'projects') return ASSET_REGISTRY.bldg_project_midrise_01.procedural;
  if (zoneHint === 'industrial') return ASSET_REGISTRY.bldg_industrial_warehouse_01.procedural;
  if (zoneHint === 'waterfront') return ASSET_REGISTRY.bldg_waterfront_boathouse_01.procedural;
  if (zoneHint === 'suburbs') return ASSET_REGISTRY.bldg_suburb_house_01.procedural;
  return ASSET_REGISTRY.bldg_hood_rowhouse_01.procedural;
}

export function getAsset(
  assetKey: string,
  zoneHint?: ZoneType,
  poiHint?: PoiType | null
): AssetDefinition {
  const base = ASSET_REGISTRY[assetKey];
  const ov = CUSTOM_OVERRIDES[assetKey];
  if (base && !ov) return base;
  if (base && ov) {
    return {
      ...base,
      ...ov,
      procedural: ov.procedural ? { ...base.procedural, ...ov.procedural } : base.procedural,
    };
  }
  const fallback: AssetDefinition = {
    key: assetKey,
    category: assetKey.startsWith('poi_')
      ? 'poi'
      : assetKey.startsWith('road_')
        ? 'road'
        : assetKey.startsWith('env_')
          ? 'env'
          : assetKey.startsWith('prop_')
            ? 'prop'
            : 'building',
    label: assetKey.replace(/_/g, ' '),
    zoneHint,
    poiHint: poiHint ?? undefined,
    procedural: fallbackStyleForKey(assetKey, zoneHint, poiHint),
  };
  return ov
    ? {
        ...fallback,
        ...ov,
        procedural: ov.procedural ? { ...fallback.procedural, ...ov.procedural } : fallback.procedural,
      }
    : fallback;
}

export function getLoadedAssetImage(src?: string): HTMLImageElement | null {
  if (!src || typeof Image === 'undefined') return null;
  const cached = IMAGE_CACHE.get(src);
  if (cached === 'loading' || cached === 'error') return null;
  if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;

  IMAGE_CACHE.set(src, 'loading');
  const img = new Image();
  img.onload = () => {
    IMAGE_CACHE.set(src, img);
  };
  img.onerror = () => {
    IMAGE_CACHE.set(src, 'error');
  };
  img.src = src;
  return null;
}

export interface AssetManifestEntry {
  assetKey: string;
  category: AssetCategory;
  label: string;
  count: number;
  zones: ZoneType[];
  hasCustomOverride: boolean;
  customImageSrc?: string;
}

export interface CityAssetManifest {
  generatedAt: string;
  totalTiles: number;
  uniqueKeysUsed: number;
  entries: AssetManifestEntry[];
}

export function exportAssetManifest(
  tiles: Array<{ assetKey: string; propKeys?: string[]; zoneType?: ZoneType; zone: ZoneType }>,
  includeRegisteredUnused = false
): CityAssetManifest {
  const counts = new Map<string, { count: number; zones: Set<ZoneType> }>();
  const recordKey = (key: string, z: ZoneType) => {
    let slot = counts.get(key);
    if (!slot) {
      slot = { count: 0, zones: new Set<ZoneType>() };
      counts.set(key, slot);
    }
    slot.count += 1;
    slot.zones.add(z);
  };

  for (const t of tiles) {
    const z = t.zoneType ?? t.zone;
    if (t.assetKey) recordKey(t.assetKey, z);
    if (t.propKeys) {
      for (const pk of t.propKeys) recordKey(pk, z);
    }
  }

  if (includeRegisteredUnused) {
    for (const key of Object.keys(ASSET_REGISTRY)) {
      if (!counts.has(key)) {
        counts.set(key, { count: 0, zones: new Set<ZoneType>() });
      }
    }
  }

  const entries: AssetManifestEntry[] = Array.from(counts.entries())
    .map(([assetKey, meta]) => {
      const def = getAsset(assetKey);
      return {
        assetKey,
        category: def.category,
        label: def.label,
        count: meta.count,
        zones: Array.from(meta.zones),
        hasCustomOverride: Boolean(CUSTOM_OVERRIDES[assetKey] || def.imageSrc),
        customImageSrc: def.imageSrc,
      };
    })
    .sort((a, b) => b.count - a.count || a.assetKey.localeCompare(b.assetKey));

  return {
    generatedAt: new Date().toISOString(),
    totalTiles: tiles.length,
    uniqueKeysUsed: entries.filter((e) => e.count > 0).length,
    entries,
  };
}

export function logAssetManifestToConsole(
  tiles: Array<{ assetKey: string; propKeys?: string[]; zoneType?: ZoneType; zone: ZoneType }>
): CityAssetManifest {
  const manifest = exportAssetManifest(tiles, false);
  if (typeof console !== 'undefined') {
    console.groupCollapsed(`[BlockToBrick] Asset Manifest (${manifest.uniqueKeysUsed} unique keys across ${manifest.totalTiles} tiles)`);
    console.table(
      manifest.entries.map((e) => ({
        assetKey: e.assetKey,
        category: e.category,
        count: e.count,
        zones: e.zones.join(', '),
        customImage: e.customImageSrc ?? '(procedural)',
      }))
    );
    console.groupEnd();
  }
  return manifest;
}

export interface GangTurfVisualTokens {
  primary: string;
  secondary: string;
  accent: string;
  tagStyle: 'solid' | 'split' | 'outline' | 'flipped' | 'slash' | 'ring';
  roofStroke: string;
  overlayAlpha: number;
  showSecondaryTrim: boolean;
  isFlippedBetrayal: boolean;
}

export function getGangTurfVisualTokens(gang: {
  color: string;
  palette?: {
    primary: string;
    secondary: string;
    accent: string;
    tagStyle: 'solid' | 'split' | 'outline' | 'flipped' | 'slash' | 'ring';
  };
  kind?: 'umbrella' | 'set';
  betrayedParent?: boolean;
}): GangTurfVisualTokens {
  const pal = gang.palette ?? {
    primary: gang.color,
    secondary: gang.color,
    accent: gang.color,
    tagStyle: 'solid' as const,
  };
  const isFlippedBetrayal = Boolean(gang.betrayedParent || pal.tagStyle === 'flipped');
  return {
    primary: pal.primary || gang.color,
    secondary: pal.secondary || gang.color,
    accent: pal.accent || gang.color,
    tagStyle: pal.tagStyle,
    roofStroke: isFlippedBetrayal ? pal.accent : pal.primary,
    overlayAlpha: gang.kind === 'set' ? 0.2 : 0.16,
    showSecondaryTrim: gang.kind === 'set' || isFlippedBetrayal || pal.tagStyle !== 'solid',
    isFlippedBetrayal,
  };
}

