# النشر على Netlify — خطوات مناسبة للجوال

## ما هو جاهز الآن

- مشروع Supabase باسم **almanhal-interactive** (منظمة AL Manhal School، فرانكفورت) — الجداول والسياسات والدوال ومحتوى رحلة الضاد مطبّقة ومختبرة (75/75).
- كود المنصة كاملًا، مختبرًا محليًا (21/21 اختبار متصفح).
- `netlify.toml`: أمر البناء، مجلد النشر، توجيه الروابط المباشرة (لا 404)، رؤوس الأمان، Node 22.

## متغيرات البيئة (عامة بطبيعتها، ومضبوطة مسبقًا في netlify.toml — لا حاجة لإدخالها يدويًا)

| الاسم | القيمة |
|---|---|
| `VITE_SUPABASE_URL` | `https://cpiioyjtqbzrzjxourkv.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_y44j243SeF8V4rgXSPFEjA_saaLSfey` |

لا يُستخدم مفتاح `service_role` ولا كلمة مرور قاعدة البيانات في أي مكان.

---

## الطريق المختصر (يقوم به Claude)

1. أعيدي ربط موصل **GitHub** في Claude (ظهرت بطاقته في المحادثة). موصل **Netlify** مربوط بالفعل.
2. افتحي محادثة جديدة، وأرفقي ملف المشروع (zip)، واكتبي: «انشري منصة رحلة الضاد».
3. سيُنشئ Claude المستودع (فرع `main`)، ويربط Netlify به، ويضبط المتغيرين، وينشر، ثم يختبر الرابط العام وقاعدة البيانات، ويحذف أي بيانات اختبار، ويُنشئ رمز QR لكل مبادرة.

---

## الطريق اليدوي

### أ. GitHub (يحتاج حاسوبًا لرفع المجلد كاملًا)
1. github.com ← New repository ← الاسم `almanhal-interactive` ← **Private** ← Create (دون README).
2. على الحاسوب داخل مجلد المشروع:
   ```bash
   npm run check:secrets
   git init -b main
   git add .
   git commit -m "Al Manhal Interactive – رحلة الضاد"
   git remote add origin https://github.com/<حسابك>/almanhal-interactive.git
   git push -u origin main
   ```

### ب. Netlify (من متصفح الجوال)
1. app.netlify.com ← **Add new project** ← **Import an existing project** ← GitHub ← اختاري `almanhal-interactive`.
2. Branch to deploy: `main` · Build command: `npm run build` · Publish directory: `dist` (تُقرأ تلقائيًا من netlify.toml).
3. المتغيران مضبوطان في `netlify.toml`، فلا حاجة لإدخالهما.
4. **Deploy**. انتظري حتى تظهر الحالة Published.
5. Deploy Previews: Project configuration ← Build & deploy ← Continuous deployment ← Deploy Previews ← «Any pull request against your production branch» (مفعّل افتراضيًا).
6. (اختياري) Project configuration ← Change project name ← مثل `rihlat-aldad` ليصبح الرابط `rihlat-aldad.netlify.app`.

### ج. حساب لوحة الإدارة (Supabase — من الجوال)
1. supabase.com ← مشروع almanhal-interactive ← **Authentication** ← **Users** ← **Add user** ← Create new user ← البريد + كلمة مرور قوية ← فعّلي **Auto Confirm User**.
2. منح صلاحية المسؤولة لأول حساب — SQL Editor ← New query ← الصقي (بعد استبدال البريد والاسم) ← Run:
   ```sql
   insert into public.staff_invites (email, role, full_name)
   values (lower('EMAIL@example.com'), 'admin', 'الاسم')
   on conflict (email) do update set role = 'admin';
   insert into public.admin_profiles (user_id, email, full_name, role)
   select id, lower(email), 'الاسم', 'admin' from auth.users where lower(email) = lower('EMAIL@example.com')
   on conflict (user_id) do update set role = 'admin', is_active = true;
   ```
3. بعدها تُضاف أ. نورة الصويلح وأ. شهانة زميع والمعلمات من لوحة الإدارة ← **الفريق**، ثم يُنشأ حساب كلٍّ منهن بالخطوة 1، فتُفعَّل الصلاحية تلقائيًا.
4. (تقوية اختيارية) Authentication ← Sign In / Providers ← أوقفي «Allow new users to sign up». حتى دون ذلك، أي حساب غير مدعو لا يرى شيئًا.

### د. بعد النشر
- لوحة الإدارة ← المبادرات ← رحلة الضاد ← تعديل ← «رابط رفع الشهادة» (رابط مجلد Drive أو نموذج الرفع).
- الرابط المستقل للمبادرة: `https://<اسم-الموقع>.netlify.app/c/rihlat-aldad` — هذا ما يُطبع في QR.
- اختبار سريع: افتحي الرابط ← سجّلي اسمًا تجريبيًا ← أجيبي تحديًا ← أغلقي الصفحة وافتحيها ← يجب أن تعود النقاط. ثم احذفي التسجيل التجريبي (أو اطلبي من Claude ذلك).
