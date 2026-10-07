import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = [
  "src/components/purchasers/product-selection.tsx",
  "src/components/purchasers/account-payable-selection.tsx",
  "src/components/account-payables/product-selection.tsx",
  "src/components/account-payables/purchaser-selection.tsx",
];

for (const rel of files) {
  const p = path.join(root, rel);
  let s = fs.readFileSync(p, "utf8");
  const before = s;
  s = s.replace(/CardDescription,\s*/g, "").replace(/,\s*CardDescription/g, "");
  s = s.replace(
    /import \{ Card, CardContent, CardHeader, CardTitle \} from "@\/components\/ui\/card";/g,
    'import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";'
  );
  s = s.replace(/<CardHeader>/g, '<CardHeader className="py-3">');
  s = s.replace(/<CardTitle>/g, '<CardTitle className="text-sm">');
  s = s.replace(/className="space-y-4"/g, 'className="space-y-2"');
  s = s.replace(
    /className="text-center py-6 text-muted-foreground"/g,
    'className="text-center py-3 text-muted-foreground text-sm"'
  );
  // Drop verbose empty-state second line if present
  s = s.replace(
    /<p className="text-sm">Search and select (products|purchasers|account payables) above<\/p>\n?/g,
    ""
  );
  if (s !== before) {
    fs.writeFileSync(p, s);
    console.log("updated", rel);
  } else {
    console.log("unchanged", rel);
  }
}
