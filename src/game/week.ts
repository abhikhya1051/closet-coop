import { OCCASION_BY_ID } from '../data/occasions';
import type { Day, OccasionId, Sky, Weather } from './types';
import { createRng, type Rng } from './rng';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const LAUNDRY_DAY_INDEX = 3;

const SEASONS = [
  { name: 'winter', base: 0 },
  { name: 'spring', base: 12 },
  { name: 'autumn', base: 10 },
  { name: 'summer', base: 25 },
] as const;

const WEEKDAY_OCCASIONS: OccasionId[] = [
  'job_interview', 'dinner_date', 'rainy_commute', 'gym_class', 'gallery_opening', 'friends_brunch',
];
const WEEKEND_OCCASIONS: OccasionId[] = ['friends_brunch', 'hiking_trip', 'lazy_sunday', 'beach_day', 'dinner_date'];

function rollWeather(rng: Rng, base: number, occasion: OccasionId): Weather {
  let tempC = base + rng.int(-5, 5);
  let sky: Sky = rng.pick<Sky>(['sunny', 'sunny', 'cloudy', 'cloudy', 'rain', 'windy']);

  if (occasion === 'beach_day') {
    tempC = Math.max(tempC, rng.int(26, 32));
    sky = 'sunny';
  } else if (occasion === 'rainy_commute') {
    sky = 'rain';
    tempC = Math.min(tempC, rng.int(6, 16));
  } else if (occasion === 'hiking_trip' && sky === 'rain') {
    sky = 'cloudy';
  }

  if (tempC <= 1 && (sky === 'rain' || sky === 'cloudy')) sky = 'snow';
  if (sky === 'snow' && tempC > 1) sky = 'rain';

  const rainChance =
    sky === 'rain' || sky === 'snow' ? rng.int(75, 100) : sky === 'cloudy' ? rng.int(20, 50) : rng.int(0, 15);
  const windKph = sky === 'windy' ? rng.int(30, 50) : rng.int(3, 20);

  return { tempC, sky, rainChance, windKph };
}

export function generateWeek(seed: number): { season: string; days: Day[] } {
  const rng = createRng(seed);
  const season = rng.pick(SEASONS);
  const warm = season.base >= 16;

  const weekdayPool = rng.shuffle(WEEKDAY_OCCASIONS);
  const weekendPool = rng.shuffle(
    WEEKEND_OCCASIONS.filter((o) => (o === 'beach_day' ? warm : true)),
  );

  const days: Day[] = WEEKDAYS.map((weekday, index) => {
    const occasionId = index < 5 ? weekdayPool[index % weekdayPool.length] : weekendPool[index - 5];
    return {
      index,
      weekday,
      occasion: OCCASION_BY_ID[occasionId],
      weather: rollWeather(rng, season.base, occasionId),
      forecast: undefined as unknown as Weather,
      isLaundryDay: index === LAUNDRY_DAY_INDEX,
    };
  });

  // Forecasts come from a separate stream so the actual weather for a seed never changes.
  const frng = createRng((seed ^ 0x9e3779b9) >>> 0);
  for (const d of days) d.forecast = fuzzForecast(frng, d.weather, d.index);

  return { season: season.name, days };
}

/** The further out a day is, the more the Sunday-night forecast drifts from reality. */
function fuzzForecast(rng: Rng, actual: Weather, daysOut: number): Weather {
  if (daysOut === 0) return { ...actual };
  const spread = 1 + Math.floor(daysOut / 2);
  let tempC = actual.tempC + rng.int(-spread, spread);
  let sky: Sky = actual.sky;
  if (rng.next() < daysOut * 0.09) {
    const others: Sky[] = (['sunny', 'cloudy', 'rain', 'windy'] as Sky[]).filter((s) => s !== actual.sky);
    sky = rng.pick(others);
  }
  if (tempC <= 1 && sky === 'rain') sky = 'snow';
  if (sky === 'snow' && tempC > 1) sky = 'rain';
  const rainChance = sky === 'rain' || sky === 'snow' ? rng.int(60, 90) : sky === 'cloudy' ? rng.int(20, 50) : rng.int(0, 20);
  const windKph = sky === 'windy' ? rng.int(28, 45) : Math.max(0, actual.windKph + rng.int(-5, 5));
  tempC = Math.round(tempC);
  return { tempC, sky, rainChance, windKph };
}
