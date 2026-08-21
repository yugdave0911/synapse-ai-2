// src/patient/data/coaches.js
// The 10 selectable AI coaches. This is the CLIENT registry: display info +
// how to draw each avatar (palette, expression, accessory). The actual
// personality PROMPT lives server-side in netlify/functions/coach.mjs, keyed by
// the same `id`, so a client can't inject its own instructions — it only names
// which coach to be. Keep the id lists in the two files in sync.

export const COACHES = [
  {
    id: 'nova', name: 'Nova', tagline: 'Your hype squad',
    blurb: 'Bright and upbeat — celebrates every win, big or small.',
    disc: ['#F4A63A', '#DE861F'], accent: '#E4572E', accessory: 'star', eyes: 'happy', mouth: 'grin',
  },
  {
    id: 'sage', name: 'Sage', tagline: 'Calm & grounding',
    blurb: 'Gentle and mindful. Never rushed, always steadying.',
    disc: ['#5C8A8C', '#3F6A6C'], accent: '#9CC0A6', accessory: 'leaf', eyes: 'calm', mouth: 'soft',
  },
  {
    id: 'milo', name: 'Milo', tagline: 'Just a friend',
    blurb: 'Chill and casual — talks to you like a good mate.',
    disc: ['#E27A5E', '#C55A3E'], accent: '#5E9B8C', accessory: 'cap', eyes: 'round', mouth: 'smile',
  },
  {
    id: 'wren', name: 'Wren', tagline: 'The curious guide',
    blurb: 'Loves the “why” and explains things simply.',
    disc: ['#5170A0', '#34517E'], accent: '#E6B24C', accessory: 'glasses', eyes: 'round', mouth: 'small',
  },
  {
    id: 'pip', name: 'Pip', tagline: 'Here for fun',
    blurb: 'Playful and goofy — turns habits into little games.',
    disc: ['#8C6FB2', '#66508E'], accent: '#F2B32E', accessory: 'bolt', eyes: 'wink', mouth: 'grin',
  },
  {
    id: 'ada', name: 'Ada', tagline: 'Your coach',
    blurb: 'Direct and driven — kind, but keeps you moving.',
    disc: ['#B25540', '#8C3E2E'], accent: '#EBCBA6', accessory: 'headband', eyes: 'round', mouth: 'smile',
  },
  {
    id: 'luna', name: 'Luna', tagline: 'Gentle & warm',
    blurb: 'Soft and validating — extra care on the hard days.',
    disc: ['#C97D9B', '#A85C7D'], accent: '#F6D46E', accessory: 'heart', eyes: 'calm', mouth: 'soft',
  },
  {
    id: 'rex', name: 'Rex', tagline: 'Steady & Zen',
    blurb: 'Calm and unshakeable — one small step at a time.',
    disc: ['#5E8156', '#425D3C'], accent: '#D9CCA2', accessory: 'zen', eyes: 'calm', mouth: 'small',
  },
  {
    id: 'bea', name: 'Bea', tagline: 'The planner',
    blurb: 'Practical and tidy — loves a simple, doable plan.',
    disc: ['#C29A34', '#9E7B1F'], accent: '#546A90', accessory: 'bowtie', eyes: 'round', mouth: 'smile',
  },
  {
    id: 'ziggy', name: 'Ziggy', tagline: 'Up for anything',
    blurb: 'Adventurous — turns challenges into little quests.',
    disc: ['#36A0A0', '#237C7C'], accent: '#F4A63A', accessory: 'spark', eyes: 'sparkle', mouth: 'grin',
  },
];

export const DEFAULT_COACH = COACHES[0].id;

export const coachById = (id) => COACHES.find((c) => c.id === id) || COACHES[0];
