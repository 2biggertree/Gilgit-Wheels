import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/en/admin", "/ur/admin", "/en/login", "/ur/login", "/en/post", "/ur/post", "/en/my-ads", "/ur/my-ads", "/en/account", "/ur/account", "/en/welcome", "/ur/welcome", "/en/pay", "/ur/pay"] },
    ...(site ? { sitemap: `${site}/sitemap.xml` } : {}),
  };
}
