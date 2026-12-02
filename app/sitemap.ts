import type { MetadataRoute } from "next";
import { origin, paths } from "./site";

export default function sitemap(): MetadataRoute.Sitemap {
  return paths.map(path => ({ url: new URL(path, origin).href }));
}
