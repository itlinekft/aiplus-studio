/**
 * The link to every image of an approved post in one ZIP (`kozossegi-anyagok` D4, `social-kep-csomag.ts`).
 * ⚠ CLIENT-SAFE on purpose: no imports. The Studio „Közösségi" tab (a client component) builds the link from here.
 */
export const SOCIAL_KEP_CSOMAG_UT = '/api/studio/social-kep-csomag';

export const socialKepCsomagUrl = (id: string) => `${SOCIAL_KEP_CSOMAG_UT}?id=${encodeURIComponent(id)}`;
