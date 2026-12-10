import type { Day } from '../game/types';

/** Phrase bank for mock mode. Picked deterministically per day so replays match. */
const OPENERS: Record<string, string[]> = {
  job_interview: ['Big day. I need to look like I iron things.', 'Interview mode: serious, but secretly fun.'],
  beach_day: ['Sun, sand and zero layers. Finally.', 'Beach day! My toes have been waiting all week.'],
  dinner_date: ['Dinner date. Cute, but I still need to eat pasta in it.', 'Date night. A little fancy, a little me.'],
  rainy_commute: ['Rain again. I refuse to arrive soggy.', 'The sky is crying, but my socks will not.'],
  gym_class: ['Gym class. Function first, then fashion.', 'Time to sweat. Nothing precious, please.'],
  friends_brunch: ['Brunch! Relaxed, but photo-ready.', 'Brunch with the crew. Comfy with a wink.'],
  gallery_opening: ['Gallery opening. I should look like art, or at least near it.', 'Art crowd tonight. Time for something interesting.'],
  hiking_trip: ['Hiking! Mud is coming for my shoes.', 'Trail day. Layers, grip, snacks.'],
  lazy_sunday: ['Lazy Sunday. Maximum cozy, minimum effort.', 'Sunday. I plan to be a soft blanket burrito.'],
};

export function openerFor(day: Day): string {
  const options = OPENERS[day.occasion.id] ?? ['Okay, what are we wearing?'];
  return options[day.index % options.length];
}

export const REPLAN_LINES = [
  (name: string) => `Wait, the ${name.toLowerCase()} is in the laundry pile. Plan B.`,
  (name: string) => `Ugh, my ${name.toLowerCase()} is dirty. Re-planning.`,
];

export const HAPPY_LINES = [
  (name: string) => `Ooh, the ${name.toLowerCase()}! Yes. You get me.`,
  (name: string) => `The ${name.toLowerCase()}? Bold. I like it.`,
  () => `Good call. That's better than mine, honestly.`,
  () => `Fine by me. Let's go.`,
];

export const NOPE_LINES = [
  (name: string, why: string) => `Absolutely not. The ${name.toLowerCase()} is ${why}.`,
  (name: string, why: string) => `I love you, but the ${name.toLowerCase()} is ${why}. No.`,
];

export const UNSURE_LINES = [
  (note: string, keep: string) => `Hmm. ${note}. Maybe the ${keep.toLowerCase()} instead?`,
  (note: string, keep: string) => `I'm not sure. ${note}. What about the ${keep.toLowerCase()}?`,
];
