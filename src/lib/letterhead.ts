import type { Company } from "@shared/schema";

export type LetterheadKey =
  | "adil-steel"
  | "maknisa"
  | "hafiz-daniyal"
  | "maqbool"
  | "proguard"
  | "maaz-hassan";

export interface LetterheadConfig {
  key: LetterheadKey;
  name: string;
  address?: string | null;
  city?: string | null;
  taxNumber?: string | null;
  imageBase: string;
}

const DEFAULT_KEY: LetterheadKey = "maknisa";

const LETTERHEAD_KEYS: LetterheadKey[] = [
  "adil-steel",
  "maknisa",
  "hafiz-daniyal",
  "maqbool",
  "proguard",
  "maaz-hassan",
];

export function normalizeLetterheadKey(raw?: string | null): LetterheadKey {
  const k = (raw || "").trim().toLowerCase();
  if ((LETTERHEAD_KEYS as string[]).includes(k)) {
    return k as LetterheadKey;
  }
  return DEFAULT_KEY;
}

/** Infer letterhead folder key from a product/company display name (legacy fallback). */
export function inferLetterheadKeyFromName(name?: string | null): LetterheadKey {
  const n = (name || "").toLowerCase();
  if (n.includes("adil steel")) return "adil-steel";
  if (n.includes("hafiz daniyal") || n.includes("hafiz danial")) return "hafiz-daniyal";
  if (n.includes("maqbool")) return "maqbool";
  if (n.includes("proguard") || n.includes("pro guard")) return "proguard";
  if (n.includes("maaz hassan") || n.includes("mazz hassan") || n.includes("maaz-hassan")) {
    return "maaz-hassan";
  }
  if (n.includes("syed sanitary") || n.includes("maknisa")) return "maknisa";
  return DEFAULT_KEY;
}

export function companyToLetterhead(
  company: Pick<Company, "company_name" | "company_address" | "city" | "tax_number" | "letterhead_key">,
  baseOrigin: string,
): LetterheadConfig {
  const key = normalizeLetterheadKey(company.letterhead_key || inferLetterheadKeyFromName(company.company_name));
  return {
    key,
    name: company.company_name,
    address: company.company_address,
    city: company.city,
    taxNumber: company.tax_number,
    imageBase: `${baseOrigin}/images/${key}/`,
  };
}

export function letterheadConfigFromKey(
  key: LetterheadKey,
  companies: Company[],
  baseOrigin: string,
): LetterheadConfig {
  const match =
    companies.find((c) => normalizeLetterheadKey(c.letterhead_key) === key) ||
    companies.find((c) => inferLetterheadKeyFromName(c.company_name) === key);
  if (match) {
    return companyToLetterhead(match, baseOrigin);
  }
  return {
    key,
    name: key.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    address: null,
    city: null,
    taxNumber: null,
    imageBase: `${baseOrigin}/images/${key}/`,
  };
}

export function resolveLetterheadFromProducts(
  products: Array<{ product?: { company_id?: string | null; company_name?: string | null } | null }>,
  companies: Company[],
  baseOrigin: string,
): LetterheadConfig {
  const first = products[0]?.product;
  if (first?.company_id) {
    const byId = companies.find((c) => c.id === first.company_id);
    if (byId) return companyToLetterhead(byId, baseOrigin);
  }
  const name = first?.company_name;
  if (name) {
    const byName = companies.find(
      (c) => c.company_name.toLowerCase() === name.toLowerCase(),
    );
    if (byName) return companyToLetterhead(byName, baseOrigin);
  }
  const key = inferLetterheadKeyFromName(name);
  return letterheadConfigFromKey(key, companies, baseOrigin);
}

function footerAddressLines(config: LetterheadConfig): string[] {
  const lines: string[] = [];
  if (config.address) lines.push(config.address);
  if (config.city) lines.push(config.city);
  if (config.taxNumber) lines.push(`NTN: ${config.taxNumber}`);
  return lines;
}

export function getTextLetterheadHeader(config: LetterheadConfig): string {
  const lines = footerAddressLines(config);
  const details = lines.length > 0 ? lines.join("<br>") : "";
  return `
      <div class="header">
        <div class="company-name">${escapeHtml(config.name)}</div>
        ${details ? `<div class="company-details">${details}</div>` : ""}
      </div>
    `;
}

export function getPrintLetterheadHeader(config: LetterheadConfig, baseUrl: string): string {
  const base = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const imageBase = `${base}/images/${config.key}/`;

  switch (config.key) {
    case "adil-steel":
      return `
      <div class="adil-header">
        <div class="adil-header-content">
          <div class="adil-logo-section">
            <img src="${imageBase}logo.png" alt="${escapeHtml(config.name)} Logo" class="adil-logo" onerror="this.style.display='none'">
          </div>
          <div class="adil-center-section">
            <div class="adil-company-name">${escapeHtml(config.name)}</div>
            <div class="adil-company-tagline">All kind of Graded Steel (Brands) Deformed G-60,G-40</div>
          </div>
          <div class="adil-image-section">
            <img src="${imageBase}header-image.png" alt="Header" class="adil-header-image" onerror="this.style.display='none'">
          </div>
        </div>
      </div>
    `;
    case "maknisa":
      return `
      <div class="maknisa-header">
        <div class="maknisa-header-content">
          <img src="${imageBase}logo.png" alt="${escapeHtml(config.name)} Logo" class="maknisa-logo" onerror="this.style.display='none'">
          <img src="${imageBase}text.png" alt="${escapeHtml(config.name)}" class="maknisa-text" onerror="this.style.display='none'">
          <div class="maknisa-slogan">Deals in all kind of imported &amp; local sanitary materials</div>
        </div>
      </div>
    `;
    case "hafiz-daniyal":
      return `
      <div class="hafiz-daniyal-header">
        <div class="hafiz-daniyal-header-content">
          <div class="hafiz-daniyal-logo-section">
            <img src="${imageBase}logo.png" alt="Hafiz Daniyal Hassan Logo" class="hafiz-daniyal-logo" onerror="this.style.display='none'">
          </div>
          <div class="hafiz-daniyal-text-section">
            <div class="hafiz-daniyal-company-name">HAFIZ DANIYAL HASSAN</div>
            <div class="hafiz-daniyal-company-subtitle">BUILDING MATERIAL SUPPLIERS</div>
            <div class="hafiz-daniyal-company-tagline">We Deals In All Kind Of Building Materials</div>
          </div>
        </div>
      </div>
    `;
    case "maqbool":
      return `
      <div class="maqbool-header">
        <div class="maqbool-header-content">
          <div class="maqbool-logo-section">
            <img src="${imageBase}logo.png" alt="${escapeHtml(config.name)} Logo" class="maqbool-logo" onerror="this.style.display='none'">
          </div>
          <div class="maqbool-text-section">
            <h1 class="maqbool-company-name">${escapeHtml(config.name.split(" ")[0] || config.name).toUpperCase()}</h1>
            <h3 class="maqbool-company-subtitle">BUILDING MATERIAL</h3>
          </div>
        </div>
      </div>
    `;
    case "proguard":
      return `
      <div class="proguard-header">
        <div class="proguard-header-content">
          <img src="${imageBase}logo.png" alt="ProGuard Logo" class="proguard-logo" onerror="this.style.display='none'">
        </div>
      </div>
    `;
    case "maaz-hassan":
      return `
      <div class="maaz-hassan-header">
        <div class="maaz-hassan-header-content">
          <img src="${imageBase}header.png" alt="${escapeHtml(config.name)}" class="maaz-hassan-header-image" onerror="this.style.display='none'">
        </div>
      </div>
    `;
    default:
      return getTextLetterheadHeader(config);
  }
}

export function getPrintLetterheadFooter(config: LetterheadConfig): string {
  const lines = footerAddressLines(config);
  const lineHtml = lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("");

  switch (config.key) {
    case "adil-steel":
      return `
      <div class="adil-footer">
        <div class="adil-footer-content">
          ${lineHtml || "<p>Godown: Dera Chahal Opposite Elite Police Academy Bedian Road Lahore,</p>"}
          <p>Contact: 03334889944 (Jamil Siddiqui) 03004835067 (Asif Noor)</p>
        </div>
      </div>
    `;
    case "hafiz-daniyal":
      return `
      <div class="hafiz-daniyal-footer">
        <div class="hafiz-daniyal-footer-content">
          ${lineHtml || "<p>M-16 First Floor 11-12 K1 Commercial Zone Valencia Society, Lahore</p><p>Contact: 03009504048 / 03034046948</p>"}
        </div>
      </div>
    `;
    case "maqbool":
      return `
      <div class="maqbool-footer">
        <div class="maqbool-footer-content">
          ${lineHtml || "<p>Contact: 03034046948</p><p>4th Floor Plaza No 1/ 1CCA Commercial, Near Jalal Sons Phase 5 DHA, Lahore, 54600, Pakistan</p>"}
        </div>
      </div>
    `;
    case "maknisa":
      return `
      <div class="footer">
        ${lineHtml || "<p>Ahmed Arcade, 1st Floor, Ferozpur Rd, Muslim Town Lahore, 54600, Pakistan</p>"}
      </div>
    `;
    case "proguard":
      return `
      <div class="proguard-footer">
        <div class="proguard-footer-content">
          ${lineHtml || "<p>Office 4th Floor, Plaza 1/1-CCA Commercial, Phase 5 DHA, Lahore, Pakistan</p>"}
        </div>
      </div>
    `;
    case "maaz-hassan": {
      const addressLine = [config.address, config.city]
        .map((p) => (p || "").trim())
        .filter(Boolean)
        .join(", ");
      const ntn = (config.taxNumber || "").trim();
      return `
      <div class="maaz-hassan-footer">
        <div class="maaz-hassan-footer-content">
          ${addressLine ? `<p>${escapeHtml(addressLine)}</p>` : lineHtml}
          ${ntn ? `<p>NTN: ${escapeHtml(ntn)}</p>` : ""}
          <p>Contact: +923234198771 &nbsp;|&nbsp; Email: Info.mazzhassanc&amp;s@gmail.com</p>
        </div>
      </div>
    `;
    }
    default:
      return `
      <div class="footer">
        <p>Thank you for your business!</p>
        ${lines.length ? lineHtml : ""}
        <p>Generated on ${new Date().toLocaleString()}</p>
      </div>
    `;
  }
}

/** Shared CSS for branded letterheads in invoice print layouts */
export function getBrandedLetterheadStyles(): string {
  return `
          .header {
            text-align: center;
            border-bottom: 2px solid #333;
            padding-bottom: 20px;
            margin-bottom: 30px;
          }
          .company-name {
            font-size: 28px;
            font-weight: bold;
            color: #333;
            margin-bottom: 10px;
          }
          .company-details {
            font-size: 14px;
            color: #666;
            line-height: 1.5;
          }
          .maknisa-header {
            text-align: center;
            margin-bottom: 30px;
            padding-bottom: 20px;
            border-bottom: 2px solid #333;
          }
          .maknisa-header-content {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 10px;
          }
          .maknisa-logo {
            max-width: 220px;
            height: auto;
            max-height: 160px;
            object-fit: contain;
          }
          .maknisa-text {
            max-width: 200px;
            height: auto;
            max-height: 50px;
            object-fit: contain;
          }
          .maknisa-slogan {
            font-family: Arial, Helvetica, sans-serif;
            font-size: 13px;
            font-weight: 400;
            color: #555;
            margin-top: 4px;
            text-align: center;
          }
          .hafiz-daniyal-header {
            margin-bottom: 30px;
            padding-bottom: 16px;
            border-bottom: 1px solid #333;
          }
          .hafiz-daniyal-header-content {
            display: flex;
            align-items: center;
            gap: 20px;
          }
          .hafiz-daniyal-logo-section {
            flex: 0 0 auto;
            width: 120px;
          }
          .hafiz-daniyal-logo {
            max-width: 100%;
            height: auto;
            max-height: 120px;
            object-fit: contain;
            display: block;
          }
          .hafiz-daniyal-text-section {
            flex: 1;
            display: flex;
            flex-direction: column;
            justify-content: center;
            gap: 2px;
            text-align: left;
          }
          .hafiz-daniyal-company-name {
            font-family: Arial, Helvetica, sans-serif;
            font-size: 26px;
            font-weight: 700;
            color: #1a1a1a;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            line-height: 1.2;
          }
          .hafiz-daniyal-company-subtitle {
            font-family: Arial, Helvetica, sans-serif;
            font-size: 16px;
            font-weight: 700;
            color: #1a1a1a;
            text-transform: uppercase;
            line-height: 1.3;
          }
          .hafiz-daniyal-company-tagline {
            font-family: Arial, Helvetica, sans-serif;
            font-size: 13px;
            font-weight: 400;
            color: #666666;
            line-height: 1.4;
            margin-top: 2px;
          }
          .hafiz-daniyal-footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 1px solid #ddd;
          }
          .hafiz-daniyal-footer-content {
            text-align: center;
            font-size: 13px;
            color: #333;
            line-height: 1.6;
          }
          .hafiz-daniyal-footer-content p { margin: 4px 0; }
          .maqbool-header {
            margin-bottom: 30px;
            padding-bottom: 20px;
            border-bottom: 2px solid #333;
          }
          .maqbool-header-content {
            display: flex;
            justify-content: center;
            align-items: center;
            gap: 24px;
          }
          .maqbool-logo-section {
            flex: 0 0 auto;
          }
          .maqbool-logo {
            max-width: 100%;
            height: auto;
            max-height: 150px;
            object-fit: contain;
            display: block;
          }
          .maqbool-text-section {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            text-align: center;
            gap: 4px;
          }
          .maqbool-company-name {
            font-size: 32px;
            font-weight: bold;
            color: #f97316;
            text-transform: uppercase;
            margin: 0;
            line-height: 1.1;
            letter-spacing: 1px;
          }
          .maqbool-company-subtitle {
            font-size: 20px;
            font-weight: bold;
            color: #333;
            text-transform: uppercase;
            margin: 0;
            line-height: 1.2;
          }
          .maqbool-footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 1px solid #ddd;
          }
          .maqbool-footer-content {
            text-align: center;
            font-size: 13px;
            color: #333;
            line-height: 1.6;
          }
          .maqbool-footer-content p { margin: 4px 0; }
          .proguard-header {
            text-align: center;
            margin-bottom: 30px;
            padding-bottom: 16px;
            border-bottom: 2px solid #333;
          }
          .proguard-header-content {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 20px;
            margin-bottom: 8px;
          }
          .proguard-logo {
            max-width: 320px;
            height: auto;
            max-height: 110px;
            object-fit: contain;
            display: block;
          }
          .proguard-footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 1px solid #ddd;
          }
          .proguard-footer-content {
            text-align: center;
            font-size: 13px;
            color: #333;
            line-height: 1.6;
          }
          .proguard-footer-content p { margin: 4px 0; }
          .adil-header {
            margin-bottom: 30px;
            padding-bottom: 20px;
            border-bottom: 2px solid #333;
          }
          .adil-header-content {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 20px;
          }
          .adil-logo-section { flex: 0 0 auto; width: 120px; }
          .adil-logo { max-width: 100%; height: auto; max-height: 100px; }
          .adil-center-section { flex: 1; text-align: center; padding: 0 20px; }
          .adil-company-name {
            font-size: 32px;
            font-weight: bold;
            color: #333;
            font-family: 'Times New Roman', serif;
            margin-bottom: 8px;
          }
          .adil-company-tagline {
            font-size: 14px;
            color: #333;
            font-family: 'Times New Roman', serif;
          }
          .adil-image-section { flex: 0 0 auto; width: 150px; text-align: right; }
          .adil-header-image { max-width: 100%; height: auto; max-height: 100px; }
          .adil-footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 1px solid #ddd;
          }
          .adil-footer-content {
            text-align: center;
            font-size: 13px;
            color: #333;
            line-height: 1.6;
          }
          .adil-footer-content p { margin: 4px 0; }
          .maaz-hassan-header {
            margin-bottom: 30px;
            padding-bottom: 16px;
            border-bottom: 2px solid #333;
          }
          .maaz-hassan-header-content {
            display: block;
            width: 100%;
          }
          .maaz-hassan-header-image {
            width: 100%;
            max-width: 100%;
            height: auto;
            display: block;
          }
          .maaz-hassan-footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 1px solid #ddd;
          }
          .maaz-hassan-footer-content {
            text-align: center;
            font-size: 13px;
            color: #333;
            line-height: 1.6;
          }
          .maaz-hassan-footer-content p { margin: 4px 0; }
          .footer {
            margin-top: 40px;
            text-align: center;
            font-size: 12px;
            color: #666;
            border-top: 1px solid #ddd;
            padding-top: 20px;
          }
  `;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function companiesWithLetterhead(companies: Company[]): Company[] {
  return companies.filter((c) => c.letterhead_key);
}
