# رحلة الضاد | Al Manhal Interactive

منصة المبادرات والرحلات التعليمية التفاعلية — **متوسطة وثانوية المنهل · النشاط الطلابي · مديرة القسم: أ. نورة الصويلح · رائدة النشاط: أ. شهانة زميع**

المبادرة الأولى: **رحلة الضاد** — «لغتي هويتي… وحروفي كنوزي» — بمناسبة اليوم العالمي للغة العربية: 5 محطات، 15 تحديًا، 300 نقطة، 7 أوسمة، وشهادة إلكترونية.

## التقنيات
React 19 + TypeScript + Vite + Tailwind CSS 4 · Supabase (PostgreSQL، RLS، Auth) · Netlify · GitHub

## التشغيل محليًا
```bash
cp .env.example .env.local   # ضعي رابط المشروع والمفتاح العام
npm install
npm run dev
```

## الأوامر
| الأمر | الوظيفة |
|---|---|
| `npm run build` | بناء الإنتاج إلى `dist/` (يستخدمه Netlify) |
| `npm run typecheck` | فحص الأنواع |
| `npm run check:secrets` | التأكد من عدم وجود أسرار قبل الرفع |
| `npm run seed:build` | توليد تهجير المحتوى من `content/campaigns/rihlat-aldad.json` |

## قاعدة البيانات
التهجيرات في `supabase/migrations` قابلة لإعادة التطبيق بأمان، وتُطبَّق بالترتيب. الاختبارات في `supabase/tests/security_and_flow.sql` (تُلغى كل تغييراتها تلقائيًا).

## الوثائق
- [docs/PLAN.md](docs/PLAN.md) — البنية، خطة الملفات، توزيع النقاط، إضافة مبادرة جديدة
- [docs/SECURITY.md](docs/SECURITY.md) — الأدوار وسياسات RLS والحماية
- [docs/DEPLOY_MOBILE.md](docs/DEPLOY_MOBILE.md) — النشر خطوة بخطوة من الجوال
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md) — تقرير الاختبارات

`scripts/local/` أدوات تحقق محلية فقط (لا تُستخدم في الإنتاج).
