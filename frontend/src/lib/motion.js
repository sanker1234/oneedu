// Shared motion tokens for Framer Motion animations.
// Keep in sync with transitionDuration/transitionTimingFunction in
// tailwind.config.js and the motion custom properties in index.css.
export const motionTokens = {
  duration: {
    micro: 0.15,
    overlay: 0.22,
    route: 0.32,
    editorial: 0.6,
  },
  ease: {
    standard: [0.2, 0, 0, 1],
    editorial: [0.22, 1, 0.36, 1],
  },
};
