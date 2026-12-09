const DAYS = "Lun–Sam";
const TIME = "9h–19h";

/** Support contacts, shown in the footer, the help centre and the legal pages. */
export const SUPPORT = {
  name: "Seddik Hajjimi",
  email: "sehajjimi@gmail.com",
  phone: "+212 694-488595",
  phoneHref: "tel:+212694488595",
  days: DAYS,
  time: TIME,
  hours: `${DAYS}, ${TIME}`,
  hoursLong: "du lundi au samedi, de 9h à 19h",
} as const;
