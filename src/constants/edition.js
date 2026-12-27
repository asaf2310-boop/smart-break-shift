/* global __WORKFORCE_DEMO__ */
/** Build-time flag (vite.config.js → scripts/workforceEdition.mjs). False outside Vite. */
export const workforceDemoEnabled =
  // @ts-ignore: replaced by Vite's `define`
  typeof __WORKFORCE_DEMO__ !== "undefined" && __WORKFORCE_DEMO__ === true;
