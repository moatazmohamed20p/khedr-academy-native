# أكاديمية خضر — تطبيق أندرويد أصلي

نسخة React Native أصلية (ليست WebView) من تطبيق Base44
https://khedr-smart-flow.base44.app — نفس التصميم الأخضر/الأبيض ونفس العناوين
والنصوص العربية، مربوطة بنفس بيانات Base44 (app ID 6b22b951e1bbd2019ef024f0)
عبر REST: `POST /api/apps/{id}/auth/login` و`/entities/{name}` CRUD.

الشاشات: تسجيل الدخول، لوحة التحكم، الطلاب (+ ملف الطالب وQR)، المجموعات،
الحضور والغياب (+ وضع الفصل بمسح QR بالكاميرا ومنع التكرار
«تم تسجيل حضور الطالب بالفعل.» + حضور يدوي + ملخص الجلسة)، الامتحانات
والدرجات والترتيب، المدفوعات، التقارير، الإشعارات، الإعدادات.

## البناء
```
npm install
npx eas build -p android --profile preview
```
يحتاج تسجيل دخول Expo (EXPO_TOKEN) — غير محفوظ على الجهاز.

## تسجيل جوجل الأصلي
زر «دخول الإدارة (المعلم) بجوجل» مربوط بـ
@react-native-google-signin/google-signin (نافذة اختيار الحسابات الأصلية).
يحتاج Android OAuth Client خاص بأكاديمية خضر (package
com.moatax.khedracademy + SHA-1 لمفتاح التوقيع) وWeb Client ID في
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID، ثم ربط التوكن بحساب Base44.
