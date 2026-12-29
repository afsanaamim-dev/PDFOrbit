import type { MetadataRoute } from "next";
import { PDF_TOOLS } from "@/lib/tools";
import { SMART_FEATURES } from "@/lib/smart-features";

export default function sitemap(): MetadataRoute.Sitemap {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  let baseUrl = "";
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        baseUrl = parsed.origin;
      }
    } catch {
      baseUrl = "";
    }
  }
  if (!baseUrl) return [];

  const publicPages = [
    "",
    "/tools",
    "/about",
    "/privacy",
    "/terms",
    "/faq",
    "/contact",
    "/membership",
  ];
  const entries: MetadataRoute.Sitemap = publicPages.map((path) => ({
    url: `${baseUrl}${path}`,
    changeFrequency: path === "" ? "weekly" : "monthly",
    priority: path === "" ? 1 : 0.6,
  }));
  for (const tool of PDF_TOOLS) {
    entries.push({
      url: `${baseUrl}/tools/${tool.slug}`,
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  for (const feature of SMART_FEATURES) {
    entries.push({
      url: `${baseUrl}/smart/${feature.slug}`,
      changeFrequency: "monthly",
      priority: 0.6,
    });
  }
  return entries;
}
