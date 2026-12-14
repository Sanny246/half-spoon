export type SkillLevel = 'beginner' | 'experienced' | 'chef';

export type IngredientStatus = 'normal' | 'expiring' | 'removed';

export type ShoppingMode = 'zero_buy' | 'buy_1_2' | 'buy_3_5' | 'buy_5_plus';

export type CookingPace = 'quick_20' | 'change_flavor';

export type ServingSize = '1_2' | '3_4' | '5_10' | '10_plus';

export type MoodOption =
  | 'tired'
  | 'warm_soup'
  | 'bold_savory'
  | 'celebrate'
  | 'anything';

export type CookwareOption =
  | 'wok'
  | 'frying_pan'
  | 'soup_pot'
  | 'rice_cooker'
  | 'air_fryer'
  | 'pressure_cooker'
  | 'electric_skillet'
  | 'microwave'
  | 'oven';

export type MenuRequirement =
  | 'low_salt'
  | 'high_variety'
  | 'tender_soft'
  | 'single_burner_rice_cooker';

export type SaltinessLevel = 'light' | 'medium' | 'heavy';

export type SpicinessLevel = 'none' | 'mild' | 'medium';

export type CommuteTravelMode = 'WALK' | 'TWO_WHEELER' | 'DRIVE' | 'TRANSIT';

export interface UserProfile {
  nickname: string;
  skillLevel: SkillLevel;
  pantryBasics: string[];
  onboarded: boolean;
  savedOrigin: string;
  savedDestination: string;
  savedTravelMode: CommuteTravelMode;
}

export interface IngredientItem {
  id: string;
  name: string;
  quantity?: string;
  status: IngredientStatus;
  source: 'photo' | 'text' | 'both' | 'manual';
}

export interface DinnerPreferences {
  shoppingMode: ShoppingMode;
  pace: CookingPace;
  servings: ServingSize;
  mood: MoodOption;
  cookware: CookwareOption[];
  requirements: MenuRequirement[];
}

export interface OriginalRecipeRef {
  title: string;
  sourceSite: string;
  author?: string;
  url: string;
  verifiedFromSearch: boolean;
}

export interface RecipeIngredient {
  name: string;
  amount: string;
  inFridge: boolean;
}

export interface BuyItem {
  name: string;
  amount: string;
  outOfStockSubstitute: string;
  leftoverTip: string;
}

export interface RecipeCandidate {
  id: string;
  isSavedPersonalMenu: boolean;
  savedMenuId?: string;
  lastModifiedDate?: string;
  cookCount?: number;
  displayTitle: string;
  totalMinutes: number;
  skillLevelLabel: string;
  matchedMoods: string[];
  matchedRequirements: string[];
  expiringUsed: string[];
  originalRecipe: OriginalRecipeRef;
  noExactMatchNote?: string;
  ingredientsAtHome: RecipeIngredient[];
  itemsToBuy: BuyItem[];
  portionAndStapleNote: string;
  steps: string[];
  personalAdjustments: string[];
  customNotes?: string;
  saltiness?: SaltinessLevel;
  spiciness?: SpicinessLevel;
  flavorTags?: string[];
}

export interface SavedPersonalMenu {
  id: string;
  original_recipe: OriginalRecipeRef;
  user_custom: {
    customTitle: string;
    flavorTags: string[];
    ingredients: RecipeIngredient[];
    itemsToBuy: BuyItem[];
    saltiness: SaltinessLevel;
    spiciness: SpicinessLevel;
    personalAdjustments: string[];
    steps: string[];
    nextTimeNote: string;
    cookCount: number;
    lastModifiedDate: string;
    totalMinutes: number;
    portionAndStapleNote: string;
  };
}

export interface RecommendResponse {
  greeting: string;
  recipes: RecipeCandidate[];
  groundingSources: Array<{ title: string; uri: string }>;
}

export interface SubstituteSuggestion {
  substitute: string;
  inFridge: boolean;
  reason: string;
  cookingTip: string;
}

export interface CommuteStop {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  openNow: boolean | null;
  hoursText: string;
  detourMinutes: number | null;
  distanceMeters: number | null;
  navigationUrl: string;
  googleMapsUri?: string;
}

export interface CommuteRouteResult {
  originLabel: string;
  destinationLabel: string;
  originCoords: { lat: number; lng: number };
  destinationCoords: { lat: number; lng: number };
  baselineDurationMinutes: number;
  baselineDistanceMeters: number;
  encodedPolyline: string;
  travelMode: CommuteTravelMode;
  stops: CommuteStop[];
  fallbackNotice?: string;
}

export const DEFAULT_PANTRY_BASICS = [
  '醬油膏',
  '米酒',
  '蒜頭',
  '白胡椒粉',
  '鹽',
  '食用油',
];

export const EXTRA_PANTRY_OPTIONS = [
  '醬油',
  '香油',
  '烏醋',
  '糖',
  '太白粉',
  '薑',
  '蔥',
  '辣椒醬',
  '沙茶醬',
  '味醂',
];

export const FLAVOR_TAG_OPTIONS = [
  '平日快手',
  '少鹽清爽',
  '超下飯',
  '暖胃熱湯',
  '清冰箱神器',
  '電鍋懶人',
  '孩子愛吃',
  '過節聚餐',
];

export const SKILL_META: Record<
  SkillLevel,
  { label: string; shortDesc: string; toneHint: string }
> = {
  beginner: {
    label: '新手',
    shortDesc: '5 步內、免控溫爆香、附白話熟度線索',
    toneHint: '溫柔鼓勵、零術語',
  },
  experienced: {
    label: '資深',
    shortDesc: '家常快炒、一鍋到底、著重備料與下鍋節奏',
    toneHint: '俐落廚房搭檔',
  },
  chef: {
    label: '高級廚師',
    shortDesc: '火候層次、梅納反應、醬汁乳化與風味轉折',
    toneHint: '平等主廚交流',
  },
};

export const SHOPPING_MODE_OPTIONS: Array<{ value: ShoppingMode; label: string }> = [
  { value: 'zero_buy', label: '零採買直接煮' },
  { value: 'buy_1_2', label: '補買 1～2 樣' },
  { value: 'buy_3_5', label: '補買 3～5 樣' },
  { value: 'buy_5_plus', label: '補買 5 樣以上' },
];

export const SERVING_SIZE_OPTIONS: Array<{ value: ServingSize; label: string }> = [
  { value: '1_2', label: '1～2 人' },
  { value: '3_4', label: '3～4 人' },
  { value: '5_10', label: '5～10 人' },
  { value: '10_plus', label: '10 人以上' },
];

export const COOKWARE_OPTIONS: Array<{ value: CookwareOption; label: string }> = [
  { value: 'wok', label: '炒鍋' },
  { value: 'frying_pan', label: '平底煎鍋' },
  { value: 'soup_pot', label: '湯鍋／燉鍋' },
  { value: 'rice_cooker', label: '電鍋' },
  { value: 'air_fryer', label: '氣炸鍋' },
  { value: 'pressure_cooker', label: '萬用鍋／壓力鍋' },
  { value: 'electric_skillet', label: '快煮鍋／美食鍋' },
  { value: 'microwave', label: '微波爐／水波爐' },
  { value: 'oven', label: '烤箱' },
];

export const MOOD_OPTIONS: Array<{ value: MoodOption; label: string }> = [
  { value: 'tired', label: '累了想放空' },
  { value: 'warm_soup', label: '想吃熱湯療癒' },
  { value: 'bold_savory', label: '想來點重口味開胃' },
  { value: 'celebrate', label: '我要過節慶祝' },
  { value: 'anything', label: '隨便都可以' },
];

export const REQUIREMENT_OPTIONS: Array<{ value: MenuRequirement; label: string }> = [
  { value: 'low_salt', label: '少鹽' },
  { value: 'high_variety', label: '變化性高' },
  { value: 'tender_soft', label: '軟嫩好入口' },
  { value: 'single_burner_rice_cooker', label: '單口爐或電鍋' },
];

export const TRAVEL_MODE_OPTIONS: Array<{ value: CommuteTravelMode; label: string }> = [
  { value: 'WALK', label: '步行' },
  { value: 'TWO_WHEELER', label: '機車' },
  { value: 'DRIVE', label: '開車' },
  { value: 'TRANSIT', label: '大眾運輸' },
];
