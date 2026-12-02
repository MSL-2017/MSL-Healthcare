import type { Metadata } from "next";
import { origin } from "./site";

export function pageMeta(title: string, description: string, path: string): Metadata {
  const brandedTitle = `${title} | MSL Healthcare`;
  const url = new URL(path, origin).href;

  return {
    title: { absolute: brandedTitle },
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "MSL Healthcare",
      locale: "en_GB",
      title: brandedTitle,
      description,
      url,
      images: ["/nursing-care.jpg"],
    },
  };
}
