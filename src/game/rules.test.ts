import { describe, expect, it } from 'vitest';
import { OCCASION_BY_ID } from '../data/occasions';
import { doLaundry, freshCloset, wearItems } from './closet';
import { needsRainGear, scoreRules, totalWarmth, warmthTarget } from './rules';
import type { Day, Weather } from './types';
import { generateWeek, LAUNDRY_DAY_INDEX } from './week';

const day = (weather: Partial<Weather>, occasion = OCCASION_BY_ID.friends_brunch): Day => ({
  index: 0,
  weekday: 'Monday',
  isLaundryDay: false,
  occasion,
  weather: { tempC: 20, sky: 'sunny', rainChance: 0, windKph: 5, ...weather },
  forecast: { tempC: 20, sky: 'sunny', rainChance: 0, windKph: 5, ...weather },
});

const check = (r: ReturnType<typeof scoreRules>, id: string) => r.checks.find((c) => c.id === id)!;

describe('warmth', () => {
  it('asks for more layers when it is colder', () => {
    expect(warmthTarget({ tempC: 30, sky: 'sunny', rainChance: 0, windKph: 0 })[1]).toBeLessThan(
      warmthTarget({ tempC: -5, sky: 'snow', rainChance: 90, windKph: 0 })[0],
    );
  });

  it('adds a layer when it is windy', () => {
    const calm = warmthTarget({ tempC: 12, sky: 'cloudy', rainChance: 0, windKph: 5 });
    const windy = warmthTarget({ tempC: 12, sky: 'windy', rainChance: 0, windKph: 40 });
    expect(windy[0]).toBe(calm[0] + 1);
  });

  it('sums the warmth of every item', () => {
    expect(totalWarmth({ top: 'sweater_wool', bottom: 'jeans_blue', shoes: 'boots_leather' })).toBe(8);
  });

  it('penalises a summer outfit in winter', () => {
    const r = scoreRules(
      { top: 'tank_coral', bottom: 'shorts_denim', shoes: 'sandals' },
      day({ tempC: -2, sky: 'snow', rainChance: 90 }),
      freshCloset(),
    );
    expect(check(r, 'warmth').passed).toBe(false);
    expect(check(r, 'warmth').note).toMatch(/Too cold/);
  });
});

describe('rain', () => {
  it('detects rainy weather', () => {
    expect(needsRainGear({ tempC: 10, sky: 'cloudy', rainChance: 70, windKph: 5 })).toBe(true);
    expect(needsRainGear({ tempC: 10, sky: 'sunny', rainChance: 5, windKph: 5 })).toBe(false);
  });

  it('wants cover and dry feet', () => {
    const rainy = day({ tempC: 12, sky: 'rain', rainChance: 90 }, OCCASION_BY_ID.rainy_commute);
    const dry = scoreRules(
      { top: 'sweater_cashmere', bottom: 'jeans_blue', outer: 'trench', shoes: 'boots_leather' },
      rainy,
      freshCloset(),
    );
    const soggy = scoreRules({ top: 'sweater_cashmere', bottom: 'jeans_blue', shoes: 'sneakers_white' }, rainy, freshCloset());
    expect(check(dry, 'rain').points).toBe(20);
    expect(check(soggy, 'rain').points).toBe(0);
  });

  it('counts an umbrella as cover', () => {
    const r = scoreRules(
      { top: 'shirt_blue', bottom: 'trousers_black', shoes: 'boots_leather', accessory: 'umbrella' },
      day({ sky: 'rain', rainChance: 90 }),
      freshCloset(),
    );
    expect(check(r, 'rain').passed).toBe(true);
  });
});

describe('dress code', () => {
  it('flags gym clothes at a job interview', () => {
    const r = scoreRules(
      { top: 'hoodie_grey', bottom: 'joggers', shoes: 'trainers' },
      day({}, OCCASION_BY_ID.job_interview),
      freshCloset(),
    );
    expect(check(r, 'dress_code').passed).toBe(false);
    expect(check(r, 'dress_code').points).toBeLessThan(5);
  });

  it('accepts a smart outfit at a job interview', () => {
    const r = scoreRules(
      { top: 'shirt_blue', bottom: 'trousers_black', outer: 'blazer_navy', shoes: 'loafers' },
      day({ tempC: 16 }, OCCASION_BY_ID.job_interview),
      freshCloset(),
    );
    expect(check(r, 'dress_code').passed).toBe(true);
  });
});

describe('completeness and cleanliness', () => {
  it('requires top, bottom and shoes', () => {
    const r = scoreRules({ top: 'tee_white' }, day({}), freshCloset());
    expect(check(r, 'complete').points).toBe(0);
  });

  it('zeroes cleanliness for dirty clothes', () => {
    const closet = wearItems(freshCloset(), ['tee_white']);
    expect(closet.tee_white.condition).toBe('dirty');
    const r = scoreRules({ top: 'tee_white', bottom: 'jeans_blue', shoes: 'sneakers_white' }, day({}), closet);
    expect(check(r, 'clean').points).toBe(0);
  });

  it('lets jeans be worn more than once', () => {
    const closet = wearItems(freshCloset(), ['jeans_blue']);
    expect(closet.jeans_blue.condition).toBe('worn');
  });

  it('laundry makes everything clean', () => {
    const closet = doLaundry(wearItems(freshCloset(), ['tee_white', 'jeans_blue']));
    expect(Object.values(closet).every((s) => s.condition === 'clean')).toBe(true);
  });

  it('gives a perfect score to a well-chosen outfit', () => {
    const r = scoreRules(
      { top: 'tee_stripe', bottom: 'jeans_blue', outer: 'denim_jacket', shoes: 'sneakers_white' },
      day({ tempC: 19 }),
      freshCloset(),
    );
    expect(r.score).toBe(100);
  });
});

describe('week generator', () => {
  it('is deterministic for a seed', () => {
    expect(generateWeek(42)).toEqual(generateWeek(42));
  });

  it('makes seven days with one laundry day', () => {
    const { days } = generateWeek(7);
    expect(days).toHaveLength(7);
    expect(days.filter((d) => d.isLaundryDay).map((d) => d.index)).toEqual([LAUNDRY_DAY_INDEX]);
  });

  it('keeps weather consistent with occasions', () => {
    for (let seed = 1; seed < 200; seed++) {
      for (const d of generateWeek(seed).days) {
        if (d.occasion.id === 'beach_day') expect(d.weather.tempC).toBeGreaterThanOrEqual(26);
        if (d.occasion.id === 'rainy_commute') expect(['rain', 'snow']).toContain(d.weather.sky);
        if (d.weather.sky === 'snow') expect(d.weather.tempC).toBeLessThanOrEqual(1);
      }
    }
  });
});
