/* Jarnama.kg — public settings. These keys are meant to be public (protected by database rules). */
window.JCFG = {
  SUPABASE_URL: "https://tkepicmpwiklytwictru.supabase.co",
  SUPABASE_KEY: "sb_publishable_3pYcLI2SwWkzZHu-2Ey-SQ_zcePRXho",
  /* Login methods shown on the site. Turn on "google" and "phone" after setting them up in Supabase (see README). */
  AUTH: ["google", "email"],
  /* Google OAuth Web client (public ID, not a secret). Add "google" to AUTH once the Google provider is enabled in Supabase. */
  GOOGLE_CLIENT_ID: "929973715022-am16uje5vbnkea1vq9v9o4fabvov75m9.apps.googleusercontent.com",
  /* Shown in the "Raise to TOP" window. Write how people pay you (MBank / O!Dengi number etc.). */
  /* MBank number or requisites people send top-ups to (shown in Account → Balance). Empty = "coming soon". */
  PAY_TO: "",
  /* true once GoPay keys are saved in Supabase secrets: shows the bank list and credits the balance automatically. */
  ONLINE_PAY: false,
  /* true = everything is free: no balance, TOP or paid VIN check anywhere. Set false when payments launch. */
  FREE_MODE: true,
  VIN_PRICE: 100,
  PAY_NOTE: "После заявки администратор свяжется с вами и пришлёт реквизиты для оплаты (MBank, O!Dengi, Элсом)."
};
