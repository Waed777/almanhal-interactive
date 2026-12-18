const ERRORS: Record<string, string> = {
  campaign_not_found: 'لم نجد هذه المبادرة. تأكدي من الرابط.',
  registration_closed: 'التسجيل في هذه المبادرة متوقف حاليًا.',
  rate_limited: 'محاولات كثيرة في وقت قصير. انتظري دقائق قليلة ثم حاولي مجددًا.',
  invalid_request: 'تعذّر إرسال الطلب. حدّثي الصفحة وحاولي مرة أخرى.',
  invalid_name: 'اكتبي اسمك الكامل بالحروف: اسمان على الأقل، دون أرقام أو رموز.',
  invalid_grade: 'اختاري صفك من القائمة.',
  campaign_not_ready: 'المبادرة قيد التجهيز، عودي لاحقًا.',
  already_registered:
    'هذا الاسم مسجّل مسبقًا في هذا الصف. إن بدأتِ الرحلة من قبل فاستخدمي «رمز المتابعة»، أو اطلبي رمزًا جديدًا من رائدة النشاط.',
  attempt_in_progress: 'لديكِ رحلة لم تكتمل بعد. استخدمي رمز المتابعة لإكمالها.',
  max_attempts_reached: 'وصلتِ إلى الحد الأقصى لعدد المشاركات في هذه المبادرة.',
  invalid_code: 'رمز المتابعة غير صحيح. تأكدي من الأحرف والأرقام.',
  invalid_token: 'لم نعثر على رحلتك على هذا الجهاز. استخدمي رمز المتابعة للعودة إليها.',
  challenge_not_found: 'هذا التحدي غير موجود. حدّثي الصفحة.',
  station_locked: 'أكملي المحطة السابقة أولًا.',
  invalid_response: 'أكملي إجابتك قبل التحقق.',
  attempt_completed: 'اكتملت رحلتك بالفعل.',
  campaign_closed: 'انتهت المبادرة، ولم يعد استقبال الإجابات متاحًا.',
  network: 'تعذّر الاتصال بالخادم. تحقّقي من الإنترنت ثم حاولي مجددًا.',
  timeout: 'استغرق الاتصال وقتًا طويلًا. حاولي مجددًا.',
  server: 'حدث خطأ في الخادم. حاولي بعد قليل.',
  config: 'إعدادات الاتصال بقاعدة البيانات غير مكتملة في هذا الموقع.',
  forbidden: 'هذا الحساب لا يملك صلاحية الدخول إلى لوحة الإدارة.',
  not_authenticated: 'انتهت جلستك. سجّلي الدخول مجددًا.',
  invalid_credentials: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  email_not_confirmed: 'لم يُفعَّل هذا البريد بعد.',
  content_locked: 'لا يمكن تعديل محتوى مبادرة بدأت فيها المشاركات.',
  slug_locked: 'لا يمكن تغيير رابط مبادرة بدأت فيها المشاركات.',
  duplicate: 'هذا الرابط المختصر مستخدم لمبادرة أخرى.',
  invalid_data: 'بعض الحقول غير صالحة. راجعيها ثم احفظي.',
  invalid_email: 'البريد الإلكتروني غير صالح.',
  invalid_role: 'الدور غير صالح.',
  cannot_change_self: 'لا يمكنك تغيير صلاحية حسابك الحالي.',
  not_found: 'العنصر المطلوب غير موجود.',
};

export function errorMessage(code: string, detail?: string): string {
  if (code === 'invalid_content') return `محتوى غير صالح: ${detail ?? ''}`.trim();
  return ERRORS[code] ?? ERRORS.server;
}

const CORRECT = [
  'أحسنتِ! إجابة موفّقة',
  'رائع! عينٌ لغوية ثاقبة',
  'ممتاز! كنزٌ جديد في رصيدك',
  'بارك الله فيكِ! إجابة صحيحة',
  'ما شاء الله! استمري على هذا التألق',
  'إجابة ذكية! لغتُكِ هويتُكِ',
];
const WRONG = [
  'لا بأس، كل خطوة تُعلّمنا',
  'محاولة جميلة! تعرّفي إلى الصواب',
  'التعلّم رحلة، والتحدي القادم لكِ',
  'قريبة جدًا! انظري إلى الإجابة الصحيحة',
];
const PARTIAL = ['أحسنتِ في بعض الأزواج!', 'خطوة جيدة! راجعي بقية الأزواج'];

let last = -1;
function pick(list: string[]): string {
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === last) i = (i + 1) % list.length;
  last = i;
  return list[i];
}

export function encouragement(isCorrect: boolean, points: number): string {
  if (isCorrect) return pick(CORRECT);
  if (points > 0) return pick(PARTIAL);
  return pick(WRONG);
}
