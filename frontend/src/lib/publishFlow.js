/* Publishing is shared by the editor and the dashboard: same slug rules,
   same edit-key handling, same recovery when an address is taken. */
import { api } from "./api.js";

export function baseSlugFor(profile) {
  return (profile?.name || "portfolio")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 34) || "portfolio";
}

function freshSlug(base) {
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Publish or update a portfolio.
 * Returns { res, slug, usedNewAddress }. `usedNewAddress` is true when the
 * requested address already belonged to another browser (HTTP 409) and we
 * fell back to a fresh one.
 */
export async function publishPortfolio(p, data) {
  const base = baseSlugFor(p.profile);
  let slug = p.slug || freshSlug(base);
  let usedNewAddress = false;
  try {
    const res = await api.publish(slug, { ...data, slug }, p.editKey);
    return { res, slug, usedNewAddress };
  } catch (err) {
    if (err.status !== 409) throw err;
    slug = freshSlug(base);
    usedNewAddress = true;
    const res = await api.publish(slug, { ...data, slug }, "");
    return { res, slug, usedNewAddress };
  }
}

export async function unpublishPortfolio(p) {
  return api.unpublish(p.slug, p.editKey);
}
