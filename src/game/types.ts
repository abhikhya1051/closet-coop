export type Slot = 'top' | 'bottom' | 'outer' | 'shoes' | 'accessory';

export const SLOTS: Slot[] = ['top', 'bottom', 'outer', 'shoes', 'accessory'];

/** Slots every outfit must fill. Outerwear and accessories are optional. */
export const REQUIRED_SLOTS: Slot[] = ['top', 'bottom', 'shoes'];

export type Condition = 'clean' | 'worn' | 'dirty';

export interface Item {
  id: string;
  name: string;
  slot: Slot;
  /** 0 = barely there, 5 = arctic */
  warmth: number;
  /** 0 = gym/beach, 5 = black tie */
  formality: number;
  waterproof: boolean;
  /** Primary color as a hex string, used for drawing and taste. */
  color: string;
  colorName: string;
  /** Sprite shape the renderer uses for this item. */
  shape: string;
  tags: string[];
}

export interface ItemState {
  condition: Condition;
  /** Times worn since last wash. */
  wears: number;
}

export type Closet = Record<string, ItemState>;

export type OccasionId =
  | 'job_interview'
  | 'beach_day'
  | 'dinner_date'
  | 'rainy_commute'
  | 'gym_class'
  | 'friends_brunch'
  | 'gallery_opening'
  | 'hiking_trip'
  | 'lazy_sunday';

export interface Occasion {
  id: OccasionId;
  label: string;
  /** Acceptable formality range, inclusive. */
  formality: [number, number];
  outdoors: boolean;
  /** Tags that suit the occasion (bonus) and tags that clash (penalty). */
  likes: string[];
  avoids: string[];
}

export type Sky = 'sunny' | 'cloudy' | 'rain' | 'snow' | 'windy';

export interface Weather {
  tempC: number;
  sky: Sky;
  rainChance: number;
  windKph: number;
}

export interface Day {
  index: number;
  weekday: string;
  /** The weather that actually happens. Only revealed on the day. */
  weather: Weather;
  /** What the forecast said on Sunday night. Less reliable further out. */
  forecast: Weather;
  occasion: Occasion;
  isLaundryDay: boolean;
}

export type Outfit = Partial<Record<Slot, string>>;

export interface Revision {
  day: number;
  before: Outfit;
  after: Outfit;
  reason: string;
  by: 'mika' | 'player';
  /** Day index on which the change was made. */
  madeOn: number;
}

export interface WeekPlan {
  /** Planned outfit per day index; past days hold what was actually worn. */
  days: Outfit[];
  notes: string[];
  revisions: Revision[];
}

export interface RuleCheck {
  id: string;
  label: string;
  passed: boolean;
  points: number;
  max: number;
  note: string;
}

export interface RulesResult {
  score: number; // 0-100
  checks: RuleCheck[];
}

export interface JudgeResult {
  score: number; // 0-100
  critique: string;
}

export interface Persona {
  name: string;
  pronoun: 'she' | 'he' | 'they';
  bio: string;
  lovesColors: string[];
  hatesColors: string[];
  lovesTags: string[];
  petPeeves: string[];
  voice: string;
}

export interface Memory {
  /** Most recent first: day index and item ids worn. */
  recentOutfits: { day: number; items: string[] }[];
  /** Item ids the player removed from a proposal, with counts. */
  vetoed: Record<string, number>;
  /** Item ids the player added to an outfit, with counts. */
  playerPicks: Record<string, number>;
  /** Short facts the character has learned about the player. */
  learned: string[];
}

export type Mood = 'happy' | 'unsure' | 'nope';
