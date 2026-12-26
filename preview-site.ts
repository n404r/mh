// Reserved for the fixture installer on the isolated preview database.
export const previewDomain = "sample-site.test";
export const previewZone = "preview-fixture";

export function isPreviewSite(site: {
  domain?: string;
  zone?: string;
  vps?: string | null;
  cf?: string | null;
}) {
  return (
    site.domain === previewDomain &&
    site.zone === previewZone &&
    site.vps === null &&
    site.cf === null
  );
}
