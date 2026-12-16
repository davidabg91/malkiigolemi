/**
 * Product feed for a Meta catalogue (Commerce Manager → Catalogue → Data sources → Data feed → scheduled,
 * https://<domain>/feed/facebook.xml). Meta reads Google's feed format as it is, and the product ids are the ones
 * the pixel sends (adContentId in lib/consent.ts), so ads can show people the products they looked at.
 */
export { GET } from "../google.xml/route";
