import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const files = [
  "src/components/accounts/account-form-modal.tsx",
  "src/components/purchasers/purchaser-form-modal.tsx",
  "src/components/companies/company-form-modal.tsx",
  "src/components/account-payables/account-payable-form-modal.tsx",
  "src/components/account-receivables/account-receivable-form-modal.tsx",
  "src/components/user-management/user-form-modal.tsx",
  "src/components/transactions/transaction-form-modal.tsx",
  "src/components/invoices/invoice-form-modal.tsx",
  "src/components/dailybooks/sale/sale-modal.tsx",
  "src/components/agencies/agency-form-modal.tsx",
  "src/components/purchasers/product-selection.tsx",
  "src/components/purchasers/account-payable-selection.tsx",
  "src/components/account-payables/product-selection.tsx",
  "src/components/account-payables/purchaser-selection.tsx",
];

function cleanFormImport(src) {
  return src.replace(
    /import\s*\{([\s\S]*?)\}\s*from\s*["']@\/components\/ui\/form["']/g,
    (full, inner) => {
      const parts = inner
        .split(",")
        .map((x) => x.trim())
        .filter((x) => x && x !== "FormDescription");
      return `import {\n  ${parts.join(",\n  ")},\n} from "@/components/ui/form"`;
    }
  );
}

function stripCardDescriptions(src) {
  return src.replace(/\n\s*<CardDescription[\s\S]*?<\/CardDescription>/g, "");
}

for (const rel of files) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) {
    console.log("skip missing", rel);
    continue;
  }
  let s = fs.readFileSync(p, "utf8");
  const before = s;

  s = s.replace(/\n\s*<FormDescription[\s\S]*?<\/FormDescription>/g, "");
  s = cleanFormImport(s);
  s = stripCardDescriptions(s);

  // Dialog helper subtitles after title
  s = s.replace(
    /(<\/DialogTitle>)\s*\n\s*<p className="text-sm text-muted-foreground">[\s\S]*?<\/p>/g,
    "$1"
  );

  // Other common helper intro paragraphs in modals
  s = s.replace(
    /\n\s*<p className="text-sm text-muted-foreground">[\s\S]*?(?:Fill in|Update the|Create a|Add a new|Edit the|Enter the details)[\s\S]*?<\/p>/g,
    ""
  );

  // Compact common vertical spacing in form roots (conservative)
  s = s.replace(/className="space-y-6"/g, 'className="space-y-3"');
  s = s.replace(/className="grid grid-cols-1 md:grid-cols-2 gap-6"/g, 'className="grid grid-cols-1 md:grid-cols-2 gap-3"');
  s = s.replace(/className="grid grid-cols-1 sm:grid-cols-2 gap-6"/g, 'className="grid grid-cols-1 sm:grid-cols-2 gap-3"');

  if (s !== before) {
    fs.writeFileSync(p, s);
    console.log("updated", rel);
  } else {
    console.log("unchanged", rel);
  }
}
