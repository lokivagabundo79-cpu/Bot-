module.exports = Object.freeze({
  name: "Nexora",
  displayName: "NEXORA",
  slogan: "Seu mundo. Sua identidade. Um só sistema.",
  description: "Plataforma modular para gestão, roleplay, economia, comunidade e automação no Discord.",
  version: "6.70.1",
  siteVersion: "5.62.1",
  website: process.env.PRODUCT_WEBSITE || "",
  supportUrl: process.env.PRODUCT_SUPPORT_URL || "",
  docsUrl: process.env.PRODUCT_DOCS_URL || "",
  defaultFooter: "Powered by Nexora",
  plans: Object.freeze(["pro"])
});
