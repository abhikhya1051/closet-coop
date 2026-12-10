import type { Occasion, OccasionId } from '../game/types';

export const OCCASIONS: Occasion[] = [
  { id: 'job_interview', label: 'Job interview', formality: [3, 5], outdoors: false, likes: ['smart', 'classic'], avoids: ['sporty', 'beach', 'summer', 'playful'] },
  { id: 'beach_day', label: 'Beach day', formality: [0, 1], outdoors: true, likes: ['summer', 'beach'], avoids: ['smart', 'cozy', 'warm'] },
  { id: 'dinner_date', label: 'Dinner date', formality: [3, 5], outdoors: false, likes: ['dressy', 'classic'], avoids: ['sporty', 'beach'] },
  { id: 'rainy_commute', label: 'Rainy commute', formality: [1, 4], outdoors: true, likes: ['rain', 'classic'], avoids: ['beach', 'summer'] },
  { id: 'gym_class', label: 'Gym class', formality: [0, 1], outdoors: false, likes: ['sporty'], avoids: ['dressy', 'smart', 'itchy', 'cozy', 'classic'] },
  { id: 'friends_brunch', label: 'Brunch with friends', formality: [1, 3], outdoors: true, likes: ['casual', 'classic', 'playful'], avoids: ['sporty'] },
  { id: 'gallery_opening', label: 'Gallery opening', formality: [3, 4], outdoors: false, likes: ['dressy', 'smart', 'playful'], avoids: ['sporty', 'beach'] },
  { id: 'hiking_trip', label: 'Hiking trip', formality: [0, 1], outdoors: true, likes: ['outdoor', 'sporty', 'warm'], avoids: ['dressy', 'smart'] },
  { id: 'lazy_sunday', label: 'Lazy Sunday', formality: [0, 2], outdoors: false, likes: ['cozy', 'casual'], avoids: ['dressy', 'smart'] },
];

export const OCCASION_BY_ID = Object.fromEntries(OCCASIONS.map((o) => [o.id, o])) as Record<OccasionId, Occasion>;
