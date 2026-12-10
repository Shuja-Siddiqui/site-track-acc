import fs from 'fs';
import path from 'path';

const root = path.resolve('src/site-ops');
const files = [
  'pages/Stages.jsx',
  'components/satgeMaterialComponent/StageFileUpload.jsx',
  'components/siteDashboard/SiteDashboard.jsx',
];

for (const rel of files) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) continue;
  let s = fs.readFileSync(full, 'utf8');
  const before = s;
  s = s.replace(/Number\(productId\)/g, 'String(productId ?? "")');
  s = s.replace(/const pid = Number\(productId\);/g, 'const pid = String(productId ?? "").trim();');
  s = s.replace(
    /Number\(item\?\.productId \|\| item\?\.product\?\.id\)/g,
    'String(item?.productId || item?.product?.id || "")',
  );
  s = s.replace(/Number\(editItemForm\.productId\)/g, 'String(editItemForm.productId || "")');
  s = s.replace(/Number\(addExtraItemForm\.productId\)/g, 'String(addExtraItemForm.productId || "")');
  s = s.replace(/Number\(addItemForm\.productId\)/g, 'String(addItemForm.productId || "")');
  s = s.replace(
    /\(itemForm\.productIds \|\| \[\]\)\.map\(Number\)/g,
    '(itemForm.productIds || []).map(String)',
  );
  s = s.replace(/includes\(Number\(p\.id\)\)/g, 'includes(String(p.id))');
  s = s.replace(
    /Number\(p\?\.id\) === Number\(productId\)/g,
    'String(p?.id ?? "") === String(productId ?? "")',
  );
  s = s.replace(
    /Number\(request\?\.productId \?\? request\?\.product\?\.id\)/g,
    'String(request?.productId ?? request?.product?.id ?? "")',
  );
  s = s.replace(
    /Number\(row\?\.productId \?\? row\?\.product\?\.id \?\? row\?\.id\)/g,
    'String(row?.productId ?? row?.product?.id ?? row?.id ?? "")',
  );
  if (s !== before) {
    fs.writeFileSync(full, s);
    console.log('patched', rel);
  } else {
    console.log('no change', rel);
  }
}
