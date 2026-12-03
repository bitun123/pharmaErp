import { Inngest } from "inngest";

const isDev = process.env.NODE_ENV !== "production";

export const inngest = new Inngest({
  id: "pharmaerp",
  name: "Pharma ERP",
  isDev,
});
