#!/usr/bin/env bash
# Yerel geliştirme veritabanını sıfırlar: şema + örnek veri yeniden yüklenir.
set -e
cd "$(dirname "$0")"
rm -rf .wrangler/state/v3/d1 .wrangler/state/v3/kv
npx wrangler d1 migrations apply FINDB --local
npx wrangler d1 execute FINDB --local --file=seed/seed.sql
echo "Yerel veritabanı hazır. 'npm run dev' ile başlatın."
