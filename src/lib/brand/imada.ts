export const IMADA_BRAND = {
  name: "IMADA",
  logoAlt: "IMADA",
  logoPath: "/imada-logo.jpg",
  footerText: "Todos los derechos reservados.",
  absoluteLogoUrl(appUrl: string) {
    return new URL(this.logoPath, appUrl).toString();
  },
} as const;
