/** What of the bot is switched on and off in Админ → От Facebook, "Какво прави ботът" (components/admin/FbSwitches.tsx). */
export const FB_SWITCHES = ["orders", "overStock", "notify", "reply", "share"] as const;
export type FbSwitch = (typeof FB_SWITCHES)[number];
