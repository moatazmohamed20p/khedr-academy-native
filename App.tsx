import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, I18nManager, Image, Linking, Modal, Pressable,
  RefreshControl, ScrollView, StyleSheet, Text, TextInput, Vibration, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import { captureRef } from 'react-native-view-shot';
import { auth, entity, loadToken, money, num, statusLabel, whatsappLink, absenceMessage } from './api';

I18nManager.allowRTL(true);
const GREEN = '#059669', DARK = '#065f46', BG = '#f6f8f7', RED = '#e11d48', AMBER = '#d97706';
const Student = entity('Student'), Group = entity('Group'), Session = entity('Session'),
  Attendance = entity('Attendance'), Exam = entity('Exam'), ExamResult = entity('ExamResult'),
  Payment = entity('Payment'), Notification = entity('Notification');

const TABS = [
  ['dashboard', 'لوحة التحكم'], ['students', 'الطلاب'], ['groups', 'المجموعات'],
  ['attendance', 'الحضور والغياب'], ['exams', 'الامتحانات'], ['payments', 'المدفوعات'],
  ['reports', 'التقارير'], ['notifications', 'الإشعارات'], ['settings', 'الإعدادات'],
] as const;

// أكواد الطلاب: KH-001, KH-002, ... والترقيم يبدأ من 001 لكل مجموعة لوحدها
const KH_CODE_RE = /^KH-(\d{3,})$/;
const formatStudentCode = (n: number) => `KH-${String(n).padStart(3, '0')}`;
const khNumber = (code: any) => { const m = KH_CODE_RE.exec(String(code || '').trim()); return m ? Number(m[1]) : null; };
// طالب قديم من غير كود KH: يتعرض له كود مشتق بترتيبه جوه مجموعته (من غير تكرار مع أكواد محفوظة)
function withStudentCodes(students: any[]) {
  const ordered = [...students].sort((a, b) =>
    String(a.created_date || a.created_at || '').localeCompare(String(b.created_date || b.created_at || '')) ||
    String(a.id).localeCompare(String(b.id)));
  const used: Record<string, Set<number>> = {};
  ordered.forEach((st) => { const n = khNumber(st.student_code); if (n) (used[st.group_id || ''] ||= new Set()).add(n); });
  const assigned = new Map<string, string>();
  ordered.forEach((st) => {
    if (khNumber(st.student_code)) { assigned.set(st.id, String(st.student_code).trim()); return; }
    const set = (used[st.group_id || ''] ||= new Set());
    let n = 1; while (set.has(n)) n++;
    set.add(n); assigned.set(st.id, formatStudentCode(n));
  });
  return students.map((st) => ({ ...st, student_code: assigned.get(st.id) }));
}
// الكود الجاي لطالب جديد: بعد أكبر رقم موجود في مجموعته (كل مجموعة تبدأ KH-001)
function nextStudentCode(students: any[], groupId: any) {
  const nums = withStudentCodes(students).filter((st) => (st.group_id || '') === (groupId || ''))
    .map((st) => khNumber(st.student_code) || 0);
  return formatStudentCode((nums.length ? Math.max(...nums) : 0) + 1);
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" backgroundColor={BG} translucent={false} />
      <AppInner />
    </SafeAreaProvider>
  );
}

function AppInner() {
  const [user, setUser] = useState<any>(null);
  const [boot, setBoot] = useState(true);
  const [tab, setTab] = useState<string>('dashboard');
  const [data, setData] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    const [students, groups, sessions, attendance, exams, results, payments, notifications] =
      await Promise.all([Student.list(), Group.list(), Session.list(), Attendance.list(),
        Exam.list(), ExamResult.list(), Payment.list(), Notification.list()]);
    setData({ students: withStudentCodes(students), groups, sessions, attendance, exams, results, payments, notifications });
  }, []);

  useEffect(() => {
    (async () => {
      const t = await loadToken();
      if (t) {
        try { const me = await auth.me(); setUser(me); await loadAll(); } catch {}
      }
      setBoot(false);
    })();
  }, [loadAll]);

  if (boot) return <View style={s.center}><ActivityIndicator size="large" color={GREEN} /></View>;
  if (!user) return <Login onDone={async (u: any) => { setUser(u); await loadAll(); }} />;

  const isAdmin = user.staff_role === 'admin' || user.role === 'admin';
  const reload = async () => { setRefreshing(true); try { await loadAll(); } finally { setRefreshing(false); } };
  const props = { data, reload, isAdmin, user, go: setTab };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: BG }}>
      <View style={s.topbar}>
        <Image source={require('./assets/logo.png')} style={s.logoSmall} resizeMode="contain" />
        <View>
          <Text style={s.brand}>أكاديمية خضر</Text>
          <Text style={s.brandSub}>Khedr Academy</Text>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabs} contentContainerStyle={{ paddingHorizontal: 8, gap: 6 }}>
        {TABS.map(([k, label]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabActive]}>
            <Text style={[s.tabText, tab === k && { color: '#fff' }]}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView
        style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} colors={[GREEN]} />}>
        {!data ? <ActivityIndicator color={GREEN} /> : (
          <>
            {tab === 'dashboard' && <Dashboard {...props} />}
            {tab === 'students' && <Students {...props} />}
            {tab === 'groups' && <Groups {...props} />}
            {tab === 'attendance' && <AttendancePage {...props} />}
            {tab === 'exams' && <Exams {...props} />}
            {tab === 'payments' && <Payments {...props} />}
            {tab === 'reports' && <Reports {...props} />}
            {tab === 'notifications' && <Notifications {...props} />}
            {tab === 'settings' && <Settings {...props} onLogout={async () => { await auth.logout(); setUser(null); }} />}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Login({ onDone }: any) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const d = await auth.login(email.trim(), password);
      const me = d.user || (await auth.me());
      onDone(me);
    } catch (e: any) { Alert.alert('تسجيل الدخول', e.message || 'بيانات الدخول غير صحيحة'); }
    finally { setBusy(false); }
  };
  const forgot = async () => {
    if (!email.trim() || !email.includes('@')) {
      Alert.alert('نسيت كلمة المرور؟', 'اكتب بريدك الإلكتروني أولاً ثم اضغط «نسيت كلمة المرور؟»');
      return;
    }
    try {
      await auth.resetPassword(email.trim());
      Alert.alert('نسيت كلمة المرور؟', 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
    } catch (e: any) { Alert.alert('نسيت كلمة المرور؟', e.message || 'تعذر إرسال رابط إعادة التعيين'); }
  };
  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[s.center, { backgroundColor: BG, padding: 24 }]}>
      <View style={s.loginCard}>
        <Image source={require('./assets/logo.png')} style={s.logo} resizeMode="contain" />
        <Text style={s.loginTitle}>أكاديمية خضر</Text>
        <Text style={s.muted}>نظام إدارة أكاديمية خضر لتدريس الأحياء للصف الثالث الثانوي</Text>
        <Text style={[s.h2, { marginTop: 20 }]}>تسجيل الدخول</Text>
        <Field label="البريد الإلكتروني / اسم المستخدم" value={email} onChange={setEmail} keyboard="email-address" />
        <Field label="كلمة المرور" value={password} onChange={setPassword} secure={!showPass} />
        <Pressable onPress={() => setShowPass(!showPass)}><Text style={s.link}>{showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}</Text></Pressable>
        <Btn title={busy ? 'جارٍ الدخول…' : 'دخول'} onPress={submit} disabled={busy} />
        <Pressable onPress={forgot}><Text style={[s.link, { textAlign: 'center', marginTop: 14 }]}>نسيت كلمة المرور؟</Text></Pressable>
      </View>
    </SafeAreaView>
  );
}

function Dashboard({ data, go }: any) {
  const today = new Date().toISOString().slice(0, 10);
  const presentToday = data.attendance.filter((a: any) => (a.date || a.session_date) === today && a.status === 'present').length;
  const absentToday = data.attendance.filter((a: any) => (a.date || a.session_date) === today && a.status === 'absent').length;
  const month = today.slice(0, 7);
  const monthlyRevenue = data.payments.filter((p: any) => String(p.payment_date || '').startsWith(month))
    .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
  const totalCollected = data.payments.reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
  const remaining = data.students.reduce((sum: number, x: any) => sum + Number(x.remaining_amount || 0), 0);
  const unpaid = data.students.filter((x: any) => x.subscription_status !== 'paid').length;
  const openSession = data.sessions.find((x: any) => x.status === 'open');
  const stats: [string, string, string][] = [
    ['إجمالي الطلاب', num(data.students.length), 'students'],
    ['حاضرون اليوم', num(presentToday), 'attendance'],
    ['غائبون اليوم', num(absentToday), 'attendance'],
    ['عدد المجموعات', num(data.groups.length), 'groups'],
    ['إيرادات الشهر', money(monthlyRevenue), 'payments'],
    ['إجمالي المحصّل', money(totalCollected), 'payments'],
    ['مبالغ متبقية', money(remaining), 'payments'],
    ['اشتراكات غير مسددة', num(unpaid), 'payments'],
  ];
  return (
    <View>
      <Text style={s.h1}>لوحة التحكم</Text>
      <Text style={s.muted}>نظرة سريعة على أكاديمية خضر اليوم</Text>
      {openSession && <Btn title={`جلسة مفتوحة الآن: ${openSession.name}`} onPress={() => go('attendance')} />}
      <View style={s.grid}>
        {stats.map(([t, v, target]) => (
          <Pressable key={t} style={s.statCard} onPress={() => go(target)}>
            <Text style={s.muted}>{t}</Text>
            <Text style={s.statValue}>{v}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.h2}>إجراءات سريعة</Text>
      <View style={s.rowWrap}>
        <Btn title="إضافة طالب" onPress={() => go('students')} small />
        <Btn title="إنشاء جلسة" onPress={() => go('attendance')} small />
        <Btn title="تسجيل دفعة" onPress={() => go('payments')} small />
        <Btn title="إضافة امتحان" onPress={() => go('exams')} small />
      </View>
    </View>
  );
}


// حفظ/مشاركة صورة بطاقة باركود طالب واحد
async function saveBarcodeCardImage(ref: any, student: any) {
  const uri = await captureRef(ref, { format: 'png', quality: 1 });
  const perm = await MediaLibrary.requestPermissionsAsync();
  if (perm.granted) {
    await MediaLibrary.saveToLibraryAsync(uri);
    Alert.alert('باركود الطالب', `تم حفظ صورة باركود «${student.full_name}» في معرض الصور.`);
  } else if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `باركود ${student.full_name}` });
  } else {
    Alert.alert('باركود الطالب', 'تعذر حفظ الصورة، امنح التطبيق إذن الوصول إلى المعرض.');
  }
}

// بطاقة باركود طالب واحد (اللي بتتنزل كصورة): QR + الاسم + الكود تحته
function StudentBarcodeCard({ student, cardRef, qrSize = 200 }: any) {
  return (
    <View ref={cardRef} collapsable={false} style={s.studentBarcodeCard}>
      <Image source={require('./assets/logo.png')} style={s.studentBarcodeLogo} resizeMode="contain" />
      <Text style={s.studentBarcodeAcademy}>أكاديمية خضر</Text>
      <QRCode value={String(student.student_code)} size={qrSize} />
      <Text style={s.studentBarcodeName}>{student.full_name}</Text>
      <Text style={s.studentBarcodeCode}>{student.student_code}</Text>
    </View>
  );
}

// زر تنزيل صغير جنب باركود كل طالب
function BarcodeDownloadBtn({ busy, onPress, label = 'تنزيل' }: any) {
  return (
    <Pressable onPress={onPress} disabled={busy} style={[s.barcodeDlBtn, busy && { opacity: 0.5 }]}>
      <Text style={s.barcodeDlText}>{busy ? '…' : `⬇ ${label}`}</Text>
    </Pressable>
  );
}

function Students({ data, reload, isAdmin }: any) {
  const [q, setQ] = useState('');
  const [form, setForm] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [barcodes, setBarcodes] = useState(false);
  const [dlStudent, setDlStudent] = useState<any>(null);
  const [dlBusyId, setDlBusyId] = useState('');
  const dlCardRef = useRef<any>(null);
  const profileCardRef = useRef<any>(null);
  // تنزيل باركود طالب واحد كصورة من القائمة
  const downloadStudentBarcode = async (st: any) => {
    setDlBusyId(st.id);
    try {
      setDlStudent({ st, nonce: Date.now() });
      await new Promise((r) => setTimeout(r, 450));
      await saveBarcodeCardImage(dlCardRef, st);
    } catch (e: any) { Alert.alert('باركود الطالب', e?.message || 'حدث خطأ، حاول مرة أخرى'); }
    finally { setDlBusyId(''); setDlStudent(null); }
  };
  // تنزيل باركود الطالب من ملفه (بيصور البطاقة الظاهرة نفسها)
  const downloadProfileBarcode = async () => {
    if (!profile) return;
    setDlBusyId(profile.id);
    try { await saveBarcodeCardImage(profileCardRef, profile); }
    catch (e: any) { Alert.alert('باركود الطالب', e?.message || 'حدث خطأ، حاول مرة أخرى'); }
    finally { setDlBusyId(''); }
  };
  const groupName = (id: string) => data.groups.find((g: any) => g.id === id)?.name || '—';
  const list = data.students.filter((x: any) =>
    [x.full_name, x.student_code, x.student_phone, x.parent_phone].filter(Boolean)
      .some((v: string) => v.toLowerCase().includes(q.trim().toLowerCase())));
  const save = async (v: any) => {
    const fee = Number(v.monthly_fee || 0), paid = Number(v.amount_paid || 0);
    const body = { ...v, monthly_fee: fee, amount_paid: paid, remaining_amount: Math.max(fee - paid, 0),
      subscription_status: paid >= fee && fee > 0 ? 'paid' : paid > 0 ? 'partially_paid' : 'unpaid' };
    if (v.id) {
      const orig = data.students.find((x: any) => x.id === v.id);
      // لو الطالب اتنقل لمجموعة تانية ياخد الكود الجاي في مجموعته الجديدة
      if (orig && (orig.group_id || '') !== (v.group_id || ''))
        body.student_code = nextStudentCode(data.students.filter((x: any) => x.id !== v.id), v.group_id);
      await Student.update(v.id, body);
    } else await Student.create({ ...body, student_code: nextStudentCode(data.students, v.group_id) });
    setForm(null); await reload();
  };
  return (
    <View>
      <Header title="الطلاب" sub={`${num(data.students.length)} طالب مسجل`} />
      <Btn title="طالب جديد" onPress={() => setForm({})} />
      <Btn title="تصدير باركودات الطلاب للطباعة" outline onPress={() => setBarcodes(true)} />
      <TextInput style={s.input} placeholder="ابحث بالاسم أو الكود أو رقم الهاتف…" value={q} onChangeText={setQ} />
      {list.length === 0 && <Empty text="لا يوجد طلاب مطابقون" />}
      {list.map((x: any) => (
        <Pressable key={x.id} style={s.card} onPress={() => setProfile(x)}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <View style={s.rowBetween}><Text style={s.cardTitle}>{x.full_name}</Text><Badge text={statusLabel(x.subscription_status)} /></View>
              <Text style={s.muted}>{x.student_code} — {groupName(x.group_id)}</Text>
              <Text style={s.muted}>الرسوم {money(x.monthly_fee)} · المدفوع {money(x.amount_paid)} · المتبقي {money(x.remaining_amount)}</Text>
            </View>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <QRCode value={String(x.student_code)} size={52} />
              <BarcodeDownloadBtn busy={dlBusyId === x.id} onPress={() => downloadStudentBarcode(x)} />
            </View>
          </View>
        </Pressable>
      ))}
      {/* بطاقة مخفية لتصوير باركود طالب واحد عند التنزيل من القائمة */}
      {dlStudent && (
        <View style={{ position: 'absolute', left: -9999, top: 0 }} pointerEvents="none">
          <StudentBarcodeCard key={dlStudent.nonce} student={dlStudent.st} cardRef={dlCardRef} />
        </View>
      )}
      <StudentFormModal value={form} groups={data.groups} onClose={() => setForm(null)} onSave={save} />
      {barcodes && <BarcodesModal students={data.students} onClose={() => setBarcodes(false)} />}
      <Modal visible={!!profile} animationType="slide" onRequestClose={() => setProfile(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: BG, padding: 16 }}>
          <ScrollView>
            {profile && <>
              <Text style={s.h1}>{profile.full_name}</Text>
              <Text style={s.muted}>{profile.student_code} — {groupName(profile.group_id)}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginVertical: 16 }}>
                <StudentBarcodeCard student={profile} cardRef={profileCardRef} qrSize={180} />
                <BarcodeDownloadBtn label="تنزيل كصورة" busy={dlBusyId === profile.id} onPress={downloadProfileBarcode} />
              </View>
              <Text style={s.muted}>هاتف الطالب: {profile.student_phone || '—'}</Text>
              <Text style={s.muted}>هاتف ولي الأمر: {profile.parent_phone || '—'}</Text>
              <Text style={s.muted}>الرسوم الشهرية: {money(profile.monthly_fee)} · المدفوع: {money(profile.amount_paid)} · المتبقي: {money(profile.remaining_amount)}</Text>
              <Text style={s.muted}>الحالة: {statusLabel(profile.subscription_status)}</Text>
              {profile.parent_phone ? <>
                <Btn title="واتساب ولي الأمر" onPress={() => Linking.openURL(whatsappLink(profile.parent_phone, `السلام عليكم، بخصوص الطالب ${profile.full_name} — أكاديمية خضر`))} />
                <Btn title="اتصال بولي الأمر" outline onPress={() => Linking.openURL(`tel:${profile.parent_phone}`)} />
              </> : null}
              <Btn title="تعديل" outline onPress={() => { setForm(profile); setProfile(null); }} />
              {isAdmin && <Btn title="حذف" danger onPress={() => Alert.alert('حذف الطالب؟', `سيتم حذف «${profile.full_name}» نهائياً.`, [
                { text: 'إلغاء' }, { text: 'حذف', style: 'destructive', onPress: async () => { await Student.remove(profile.id); setProfile(null); await reload(); } }])} />}
              <Btn title="إغلاق" outline onPress={() => setProfile(null)} />
            </>}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const BARCODES_PER_PAGE = 80; // 8 أعمدة × 10 صفوف في صفحة A4
const esc = (t: any) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

function BarcodesModal({ students, onClose }: any) {
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState('');
  const qrRefs = useRef<any>({});
  const previewRef = useRef<any>(null);
  const [dlStudent, setDlStudent] = useState<any>(null);
  const [dlBusyId, setDlBusyId] = useState('');
  const dlCardRef = useRef<any>(null);
  // تنزيل باركود طالب واحد كصورة من شبكة الباركودات
  const downloadOne = async (st: any) => {
    setDlBusyId(st.id);
    try {
      setDlStudent({ st, nonce: Date.now() });
      await new Promise((r) => setTimeout(r, 450));
      await saveBarcodeCardImage(dlCardRef, st);
    } catch (e: any) { Alert.alert('باركود الطالب', e?.message || 'حدث خطأ، حاول مرة أخرى'); }
    finally { setDlBusyId(''); setDlStudent(null); }
  };
  const pages: any[][] = [];
  for (let i = 0; i < students.length; i += BARCODES_PER_PAGE) pages.push(students.slice(i, i + BARCODES_PER_PAGE));
  if (!pages.length) pages.push([]);
  const current = pages[Math.min(page, pages.length - 1)];

  const qrDataUrl = (id: string) => new Promise<string>((resolve) => {
    const ref = qrRefs.current[id];
    if (!ref?.toDataURL) return resolve('');
    ref.toDataURL((data: string) => resolve(`data:image/png;base64,${data}`));
  });

  const buildHtml = async () => {
    const imgs: any = {};
    for (const st of students) imgs[st.id] = await qrDataUrl(st.id);
    const pageHtml = pages.map((chunk) => `
      <div class="page">
        <div class="head">أكاديمية خضر — باركودات الطلاب</div>
        <div class="grid">
          ${chunk.map((st: any) => `
            <div class="cell">
              <img src="${imgs[st.id]}" />
              <div class="name">${esc(st.full_name)}</div>
              <div class="code">${esc(st.student_code)}</div>
            </div>`).join('')}
        </div>
      </div>`).join('');
    return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8" />
      <style>
        @page { size: A4; margin: 10mm; }
        body { font-family: sans-serif; margin: 0; }
        .page { page-break-after: always; }
        .page:last-child { page-break-after: auto; }
        .head { text-align: center; font-weight: bold; color: #065f46; font-size: 14pt; margin-bottom: 4mm; }
        .grid { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2mm; }
        .cell { border: 0.4mm dashed #9ca3af; border-radius: 2mm; padding: 1.5mm; text-align: center; }
        .cell img { width: 17mm; height: 17mm; }
        .name { font-size: 8pt; font-weight: bold; margin-top: 1mm; }
        .code { font-size: 9pt; font-family: monospace; direction: ltr; }
      </style></head><body>${pageHtml}</body></html>`;
  };

  const run = async (kind: string, fn: () => Promise<void>) => {
    if (!students.length) { Alert.alert('باركودات الطلاب', 'لا يوجد طلاب لتصدير باركوداتهم بعد.'); return; }
    setBusy(kind);
    try { await fn(); }
    catch (e: any) { Alert.alert('باركودات الطلاب', e?.message || 'حدث خطأ، حاول مرة أخرى'); }
    finally { setBusy(''); }
  };
  const doPrint = () => run('print', async () => { await Print.printAsync({ html: await buildHtml() }); });
  const doPdf = () => run('pdf', async () => {
    const { uri } = await Print.printToFileAsync({ html: await buildHtml() });
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'باركودات الطلاب PDF' });
    else Alert.alert('باركودات الطلاب', `تم إنشاء ملف PDF: ${uri}`);
  });
  const doImage = () => run('image', async () => {
    const uri = await captureRef(previewRef, { format: 'png', quality: 1 });
    const perm = await MediaLibrary.requestPermissionsAsync();
    if (perm.granted) {
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert('باركودات الطلاب', 'تم حفظ صورة الصفحة في معرض الصور.');
    } else if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'باركودات الطلاب صورة' });
    }
  });

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: BG, padding: 16 }}>
        <ScrollView>
          <Text style={s.h1}>باركودات الطلاب</Text>
          <Text style={s.muted}>{num(students.length)} طالب · {num(BARCODES_PER_PAGE)} باركود في كل صفحة A4 (8×10) · الكود مكتوب تحت كل باركود</Text>
          {pages.length > 1 && (
            <View style={s.rowWrap}>
              {pages.map((_, i) => (
                <Pressable key={i} style={[s.chip, page === i && s.chipActive]} onPress={() => setPage(i)}>
                  <Text style={page === i ? { color: '#fff' } : {}}>صفحة {num(i + 1)}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <View ref={previewRef} collapsable={false} style={s.barcodePage}>
            <Text style={s.barcodeHead}>أكاديمية خضر — باركودات الطلاب</Text>
            {current.length === 0 && <Empty text="لا يوجد طلاب بعد" />}
            <View style={s.barcodeGrid}>
              {current.map((st: any) => (
                <View key={st.id} style={s.barcodeCell}>
                  <QRCode value={String(st.student_code)} size={34} />
                  <Text style={s.barcodeName} numberOfLines={1}>{st.full_name}</Text>
                  <Text style={s.barcodeCode}>{st.student_code}</Text>
                  <BarcodeDownloadBtn busy={dlBusyId === st.id} onPress={() => downloadOne(st)} />
                </View>
              ))}
            </View>
          </View>
          <Btn title={busy === 'print' ? 'جارٍ تجهيز الطباعة…' : 'طباعة'} onPress={doPrint} disabled={!!busy} />
          <Btn title={busy === 'pdf' ? 'جارٍ إنشاء PDF…' : 'تنزيل PDF'} outline onPress={doPdf} disabled={!!busy} />
          <Btn title={busy === 'image' ? 'جارٍ حفظ الصورة…' : 'تنزيل صورة'} outline onPress={doImage} disabled={!!busy} />
          <Btn title="إغلاق" outline onPress={onClose} />
          {/* بطاقة مخفية لتصوير باركود طالب واحد عند التنزيل */}
          {dlStudent && (
            <View style={{ position: 'absolute', left: -9999, top: 0 }} pointerEvents="none">
              <StudentBarcodeCard key={dlStudent.nonce} student={dlStudent.st} cardRef={dlCardRef} />
            </View>
          )}
          {/* نسخ QR كبيرة مخفية لتوليد صور الطباعة/PDF بجودة عالية */}
          <View style={{ position: 'absolute', left: -9999, top: 0, opacity: 0 }} pointerEvents="none">
            {students.map((st: any) => (
              <QRCode key={st.id} value={String(st.student_code)} size={220}
                getRef={(ref: any) => { qrRefs.current[st.id] = ref; }} />
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function StudentFormModal({ value, groups, onClose, onSave }: any) {
  const [v, setV] = useState<any>({});
  useEffect(() => { if (value) setV(value); }, [value]);
  if (!value) return null;
  const set = (k: string, val: any) => setV((p: any) => ({ ...p, [k]: val }));
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff', padding: 16 }}>
        <ScrollView>
          <Text style={s.h1}>{v.id ? 'تعديل طالب' : 'طالب جديد'}</Text>
          <Field label="اسم الطالب بالكامل" value={v.full_name} onChange={(t: string) => set('full_name', t)} />
          <Field label="رقم هاتف الطالب" value={v.student_phone} onChange={(t: string) => set('student_phone', t)} keyboard="phone-pad" />
          <Field label="رقم هاتف ولي الأمر" value={v.parent_phone} onChange={(t: string) => set('parent_phone', t)} keyboard="phone-pad" />
          <Text style={s.label}>المجموعة</Text>
          <View style={s.rowWrap}>
            {groups.map((g: any) => (
              <Pressable key={g.id} style={[s.chip, v.group_id === g.id && s.chipActive]}
                onPress={() => setV((p: any) => ({ ...p, group_id: g.id, monthly_fee: p.monthly_fee ?? g.monthly_fee }))}>
                <Text style={v.group_id === g.id ? { color: '#fff' } : {}}>{g.name}</Text>
              </Pressable>
            ))}
          </View>
          <Field label="الاشتراك الشهري" value={String(v.monthly_fee ?? '')} onChange={(t: string) => set('monthly_fee', t)} keyboard="numeric" />
          <Field label="المبلغ المدفوع" value={String(v.amount_paid ?? '')} onChange={(t: string) => set('amount_paid', t)} keyboard="numeric" />
          <Field label="ملاحظات" value={v.notes} onChange={(t: string) => set('notes', t)} />
          <Btn title="حفظ" onPress={() => onSave(v)} />
          <Btn title="إلغاء" outline onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Groups({ data, reload, isAdmin }: any) {
  const [form, setForm] = useState<any>(null);
  const count = (id: string) => data.students.filter((x: any) => x.group_id === id).length;
  const save = async (v: any) => {
    if (!String(v.name || '').trim()) { Alert.alert('المجموعات', 'اكتب اسم المجموعة أولاً'); return; }
    try {
      const body = { name: v.name, days: v.days, time: v.time, monthly_fee: Number(v.monthly_fee || 0),
        max_students: Number(v.max_students || 0), notes: v.notes };
      if (v.id) await Group.update(v.id, body); else await Group.create(body);
      setForm(null); await reload();
    } catch (e: any) { Alert.alert('المجموعات', e.message || 'تعذر حفظ المجموعة'); }
  };
  return (
    <View>
      <Header title="المجموعات" sub="مجموعات الصف الثالث الثانوي — الأحياء" />
      {isAdmin && <Btn title="مجموعة جديدة" onPress={() => setForm({})} />}
      {data.groups.length === 0 && <Empty text="لا توجد مجموعات بعد" />}
      {data.groups.map((g: any) => (
        <View key={g.id} style={s.card}>
          <View style={s.rowBetween}><Text style={s.cardTitle}>{g.name}</Text><Badge text={money(g.monthly_fee)} /></View>
          <Text style={s.muted}>{Array.isArray(g.days) ? g.days.join(' - ') : g.days} · {g.time}</Text>
          <Text style={s.muted}>الطلاب {num(count(g.id))}{g.max_students ? ` / ${num(g.max_students)}` : ''}{g.max_students && count(g.id) >= g.max_students ? ' — مكتملة' : ''}</Text>
          {isAdmin && <View style={s.rowWrap}>
            <Btn title="تعديل" small outline onPress={() => setForm(g)} />
            <Btn title="حذف" small danger onPress={() => Alert.alert('حذف المجموعة؟', `سيتم حذف مجموعة «${g.name}» نهائياً.`, [
              { text: 'إلغاء' }, { text: 'حذف', style: 'destructive', onPress: async () => { await Group.remove(g.id); await reload(); } }])} />
          </View>}
        </View>
      ))}
      <FormModal visible={!!form} title={form?.id ? 'تعديل مجموعة' : 'مجموعة جديدة'} initial={form}
        fields={[['name', 'اسم المجموعة'], ['days', 'أيام الحصص', 'days'], ['time', 'وقت الحصة', 'time'],
          ['monthly_fee', 'الاشتراك الشهري', 'numeric'], ['max_students', 'الحد الأقصى للطلاب', 'numeric'], ['notes', 'ملاحظات']]}
        onClose={() => setForm(null)} onSave={save} />
    </View>
  );
}

function AttendancePage({ data, reload, isAdmin, user }: any) {
  const [form, setForm] = useState<any>(null);
  const [scanSession, setScanSession] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const groupName = (id: string) => data.groups.find((g: any) => g.id === id)?.name || '—';
  const counts = (sid: string) => {
    const rows = data.attendance.filter((a: any) => a.session_id === sid);
    return { present: rows.filter((a: any) => a.status === 'present').length,
             absent: rows.filter((a: any) => a.status === 'absent').length };
  };
  const save = async (v: any) => {
    if (!v.group_id) { Alert.alert('جلسة جديدة', 'اختر المجموعة أولاً'); return; }
    const date = v.session_date || new Date().toISOString().slice(0, 10);
    try {
      await Session.create({ name: String(v.name || '').trim() || `حصة ${groupName(v.group_id)} — ${date}`,
        group_id: v.group_id, session_date: date, date,
        start_time: v.start_time || '16:00', end_time: v.end_time || '18:00', status: 'open' });
      setForm(null); await reload();
    } catch (e: any) { Alert.alert('جلسة جديدة', e.message || 'تعذر إنشاء الجلسة'); }
  };
  if (scanSession) return <Scanner session={scanSession} data={data} user={user} reload={reload} onClose={() => setScanSession(null)} />;
  if (detail) return <SessionDetail session={detail} data={data} reload={reload} isAdmin={isAdmin}
    onScan={() => { setScanSession(detail); setDetail(null); }} onClose={() => setDetail(null)} />;
  return (
    <View>
      <Header title="الحضور" sub="جلسات الحضور — افتح جلسة وامسح أكواد QR" />
      <Btn title="جلسة جديدة" onPress={() => setForm({})} />
      {data.sessions.length === 0 && <Empty text="لا توجد جلسات" />}
      {data.sessions.map((x: any) => {
        const c = counts(x.id);
        return (
          <View key={x.id} style={s.card}>
            <View style={s.rowBetween}><Text style={s.cardTitle}>{x.name}</Text>
              <Badge text={x.status === 'open' ? 'مفتوحة' : 'مغلقة'} /></View>
            <Text style={s.muted}>{groupName(x.group_id)} · {x.session_date || x.date} · {x.start_time} — {x.end_time}</Text>
            <Text style={s.muted}>حاضر {num(c.present)} · غائب {num(c.absent)}</Text>
            <View style={s.rowWrap}>
              <Btn title="التفاصيل" small outline onPress={() => setDetail(x)} />
              {x.status === 'open' && <Btn title="مسح QR — وضع الفصل" small onPress={() => setScanSession(x)} />}
            </View>
          </View>
        );
      })}
      <SessionFormModal value={form} groups={data.groups} onClose={() => setForm(null)} onSave={save} />
    </View>
  );
}

function SessionFormModal({ value, groups, onClose, onSave }: any) {
  const [v, setV] = useState<any>({});
   useEffect(() => { if (value) setV({ session_date: new Date().toISOString().slice(0, 10), start_time: '16:00', end_time: '18:00', group_id: groups[0]?.id, ...value }); }, [value]);
  if (!value) return null;
  const set = (k: string, val: any) => setV((p: any) => ({ ...p, [k]: val }));
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff', padding: 16 }}>
        <ScrollView>
          <Text style={s.h1}>جلسة جديدة</Text>
          <Field label="اسم الجلسة" value={v.name} onChange={(t: string) => set('name', t)} />
          <Text style={s.label}>المجموعة</Text>
          <View style={s.rowWrap}>
            {groups.map((g: any) => (
              <Pressable key={g.id} style={[s.chip, v.group_id === g.id && s.chipActive]} onPress={() => set('group_id', g.id)}>
                <Text style={v.group_id === g.id ? { color: '#fff' } : {}}>{g.name}</Text>
              </Pressable>
            ))}
          </View>
          <DateField label="تاريخ الجلسة" value={v.session_date} onChange={(t: string) => set('session_date', t)} />
          <TimeField label="وقت البدء" value={v.start_time} onChange={(t: string) => set('start_time', t)} />
          <TimeField label="وقت الانتهاء" value={v.end_time} onChange={(t: string) => set('end_time', t)} />
          <Btn title="حفظ" onPress={() => onSave(v)} />
          <Btn title="إلغاء" outline onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Scanner({ session, data, user, reload, onClose }: any) {
  const [permission, requestPermission] = useCameraPermissions();
  const [banner, setBanner] = useState<any>(null);
  const busy = useRef(false);
  const presentCount = data.attendance.filter((a: any) => a.session_id === session.id && a.status === 'present').length;
  const handle = async (code: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      // الكود بيتكرر بين المجموعات (كل مجموعة تبدأ KH-001) فالمطابقة جوه مجموعة الجلسة الأول
      const student = data.students.find((x: any) => String(x.student_code) === code.trim() && (x.group_id || '') === (session.group_id || ''))
        || data.students.find((x: any) => String(x.student_code) === code.trim());
      if (!student) { Vibration.vibrate(300); setBanner({ ok: false, title: 'طالب غير معروف', text: `الكود ${code} غير مسجل` }); return; }
      const existing = data.attendance.some((a: any) => a.session_id === session.id && a.student_id === student.id);
      if (existing) { Vibration.vibrate(300); setBanner({ ok: false, title: student.full_name, text: 'تم تسجيل حضور الطالب بالفعل.' }); return; }
      await Attendance.create({ session_id: session.id, student_id: student.id, group_id: student.group_id,
        date: session.session_date || session.date || new Date().toISOString().slice(0, 10),
        status: 'present', method: 'qr', recorded_at: new Date().toISOString(), recorded_by: user?.full_name || '' });
      Vibration.vibrate(80);
      setBanner({ ok: true, title: student.full_name, text: 'تم تسجيل الحضور بنجاح' });
      await reload();
    } catch { Vibration.vibrate(300); setBanner({ ok: false, title: 'حدث خطأ', text: 'تعذر تسجيل الحضور، حاول مرة أخرى' }); }
    finally { setTimeout(() => { busy.current = false; }, 1200); }
  };
  if (!permission?.granted) return (
    <View style={s.center}>
      <Text style={s.h2}>وضع الفصل</Text>
      <Text style={s.muted}>تعذر فتح الكاميرا — تأكد من منح إذن الكاميرا</Text>
      <Btn title="منح إذن الكاميرا" onPress={requestPermission} />
      <Btn title="إغلاق" outline onPress={onClose} />
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: '#000', borderRadius: 16, overflow: 'hidden', minHeight: 520 }}>
      <View style={[s.rowBetween, { padding: 14 }]}>
        <View><Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 16 }}>{session.name}</Text>
          <Text style={{ color: '#ffffff99' }}>الحاضرون حتى الآن: {num(presentCount)}</Text></View>
        <Pressable onPress={onClose}><Text style={{ color: '#fff', fontSize: 22 }}>✕</Text></Pressable>
      </View>
      <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data: code }) => handle(code)} />
      {banner && (
        <View style={[s.banner, { backgroundColor: banner.ok ? GREEN : RED }]}>
          <Text style={{ color: '#fff', fontWeight: 'bold', textAlign: 'center' }}>{banner.title}</Text>
          <Text style={{ color: '#fff', textAlign: 'center' }}>{banner.text}</Text>
        </View>
      )}
      <Text style={{ color: '#ffffff99', textAlign: 'center', padding: 12 }}>وجّه الإطار داخل رمز QR الخاص بالطالب</Text>
    </View>
  );
}

function SessionDetail({ session, data, reload, isAdmin, onScan, onClose }: any) {
  const [q, setQ] = useState('');
  const students = data.students.filter((x: any) => x.group_id === session.group_id);
  const rows = data.attendance.filter((a: any) => a.session_id === session.id);
  const presentIds = new Set(rows.filter((a: any) => a.status === 'present').map((a: any) => a.student_id));
  const present = students.filter((x: any) => presentIds.has(x.id));
  const absent = students.filter((x: any) => !presentIds.has(x.id));
  const open = session.status === 'open';
  const candidates = q ? absent.filter((x: any) => [x.full_name, x.student_code, x.student_phone, x.parent_phone]
    .filter(Boolean).some((v: string) => v.toLowerCase().includes(q.toLowerCase()))) : [];
  return (
    <View>
      <Pressable onPress={onClose}><Text style={s.link}>كل الجلسات</Text></Pressable>
      <Text style={s.h1}>{session.name}</Text>
      <Text style={s.muted}>{session.session_date || session.date} · {session.start_time} — {session.end_time} · {open ? 'مفتوحة' : 'مغلقة'}</Text>
      <View style={s.grid}>
        {[['إجمالي الطلاب', students.length], ['حاضر', present.length], ['غائب', absent.length],
          ['نسبة الحضور', `${students.length ? Math.round(present.length / students.length * 100) : 0}٪`]].map(([t, v]: any) => (
          <View key={t} style={s.statCard}><Text style={s.muted}>{t}</Text><Text style={s.statValue}>{num(v)}</Text></View>
        ))}
      </View>
      {open && <>
        <Btn title="وضع الفصل" onPress={onScan} />
        <Text style={s.h2}>تسجيل حضور يدوي</Text>
        <TextInput style={s.input} placeholder="ابحث بالاسم أو رقم الهاتف…" value={q} onChangeText={setQ} />
        {candidates.map((x: any) => (
          <View key={x.id} style={[s.card, s.rowBetween]}>
            <Text>{x.full_name}</Text>
            <Btn title="تسجيل حضور" small onPress={async () => {
              await Attendance.create({ session_id: session.id, student_id: x.id, group_id: x.group_id,
                date: session.session_date || session.date, status: 'present', method: 'manual',
                recorded_at: new Date().toISOString() });
              setQ(''); await reload();
            }} />
          </View>
        ))}
        {isAdmin && <Btn title="إغلاق الجلسة" danger onPress={async () => {
          await Session.update(session.id, { status: 'closed' }); await reload(); onClose();
        }} />}
      </>}
      <Text style={s.h2}>الحاضرون ({num(present.length)})</Text>
      {present.map((x: any) => <Text key={x.id} style={s.listRow}>✓ {x.full_name} — {x.student_code}</Text>)}
      <Text style={s.h2}>الغائبون ({num(absent.length)})</Text>
      {absent.map((x: any) => (
        <View key={x.id} style={[s.card, s.rowBetween]}>
          <Text>{x.full_name}</Text>
          {x.parent_phone ? <Btn title="إرسال واتساب" small onPress={() =>
            Linking.openURL(whatsappLink(x.parent_phone, absenceMessage(x.full_name)))} /> : null}
        </View>
      ))}
    </View>
  );
}

function Exams({ data, reload, isAdmin }: any) {
  const [form, setForm] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const save = async (v: any) => {
    await Exam.create({ name: v.name, exam_date: v.exam_date, date: v.exam_date,
      total_score: Number(v.total_score || 0), group_id: v.group_id || undefined });
    setForm(null); await reload();
  };
  if (detail) return <ExamDetail exam={detail} data={data} reload={reload} onClose={() => setDetail(null)} />;
  return (
    <View>
      <Header title="الامتحانات" sub="أنشئ امتحاناً ثم سجّل الدرجات — النسبة والترتيب يُحسبان تلقائياً" />
      {isAdmin && <Btn title="امتحان جديد" onPress={() => setForm({})} />}
      {data.exams.length === 0 && <Empty text="لا توجد امتحانات بعد" />}
      {data.exams.map((e: any) => {
        const rows = data.results.filter((r: any) => r.exam_id === e.id);
        const avg = rows.length ? rows.reduce((a: number, r: any) => a + Number(r.percentage || 0), 0) / rows.length : null;
        return (
          <Pressable key={e.id} style={s.card} onPress={() => setDetail(e)}>
            <Text style={s.cardTitle}>{e.name}</Text>
            <Text style={s.muted}>{e.exam_date || e.date} · الدرجة الكلية {num(e.total_score)}</Text>
            <Text style={s.muted}>سُجّل لـ {num(rows.length)} طالب · المتوسط {avg === null ? '—' : `${num(Math.round(avg * 10) / 10)}٪`}</Text>
          </Pressable>
        );
      })}
      <FormModal visible={!!form} title="امتحان جديد" initial={form}
        fields={[['name', 'اسم الامتحان'], ['exam_date', 'تاريخ الامتحان'], ['total_score', 'الدرجة الكلية', 'numeric']]}
        onClose={() => setForm(null)} onSave={save} />
    </View>
  );
}

function ExamDetail({ exam, data, reload, onClose }: any) {
  const [scores, setScores] = useState<any>({});
  const students = exam.group_id ? data.students.filter((x: any) => x.group_id === exam.group_id) : data.students;
  const existing = data.results.filter((r: any) => r.exam_id === exam.id)
    .sort((a: any, b: any) => Number(b.score) - Number(a.score));
  const saveAll = async () => {
    const entries = Object.entries(scores).filter(([, v]) => v !== '' && v != null);
    const all = entries.map(([student_id, score]) => ({ student_id, score: Number(score) }))
      .sort((a, b) => b.score - a.score);
    for (let i = 0; i < all.length; i++) {
      const st = data.students.find((x: any) => x.id === all[i].student_id);
      await ExamResult.create({ exam_id: exam.id, exam_name: exam.name, student_id: all[i].student_id,
        score: all[i].score, percentage: exam.total_score ? Math.round(all[i].score / exam.total_score * 1000) / 10 : 0, rank: i + 1 });
    }
    setScores({}); await reload();
    Alert.alert('الامتحانات', 'تم حفظ الدرجات');
  };
  return (
    <View>
      <Pressable onPress={onClose}><Text style={s.link}>كل الامتحانات</Text></Pressable>
      <Text style={s.h1}>{exam.name}</Text>
      <Text style={s.muted}>الدرجة الكلية {num(exam.total_score)}</Text>
      <Text style={s.h2}>تسجيل الدرجات</Text>
      {students.map((x: any) => (
        <View key={x.id} style={[s.card, s.rowBetween]}>
          <Text style={{ flex: 1 }}>{x.full_name}</Text>
          <TextInput style={[s.input, { width: 90, marginBottom: 0 }]} keyboardType="numeric" placeholder="الدرجة"
            value={scores[x.id] ?? ''} onChangeText={(t) => setScores({ ...scores, [x.id]: t })} />
        </View>
      ))}
      <Btn title="حفظ الدرجات" onPress={saveAll} />
      <Text style={s.h2}>النتائج والترتيب</Text>
      {existing.map((r: any, i: number) => {
        const st = data.students.find((x: any) => x.id === r.student_id);
        return <Text key={r.id} style={s.listRow}>{num(r.rank || i + 1)}. {st?.full_name || r.exam_name} — {num(r.score)} ({num(r.percentage)}٪)</Text>;
      })}
    </View>
  );
}

function Payments({ data, reload, isAdmin }: any) {
  const [form, setForm] = useState<any>(null);
  const month = new Date().toISOString().slice(0, 7);
  const monthTotal = data.payments.filter((p: any) => String(p.payment_date || '').startsWith(month))
    .reduce((a: number, p: any) => a + Number(p.amount || 0), 0);
  const remaining = data.students.reduce((a: number, x: any) => a + Number(x.remaining_amount || 0), 0);
  const save = async (v: any) => {
    const st = data.students.find((x: any) => x.id === v.student_id);
    const amount = Number(v.amount || 0);
    await Payment.create({ student_id: v.student_id, student_name: st?.full_name, amount,
      monthly_fee: st?.monthly_fee, payment_date: v.payment_date || new Date().toISOString().slice(0, 10),
      expiry_date: v.expiry_date, method: v.method });
    if (st) {
      const paid = Number(st.amount_paid || 0) + amount;
      const fee = Number(st.monthly_fee || 0);
      await Student.update(st.id, { amount_paid: paid, remaining_amount: Math.max(fee - paid, 0),
        subscription_status: paid >= fee && fee > 0 ? 'paid' : paid > 0 ? 'partially_paid' : 'unpaid',
        subscription_expiry: v.expiry_date || st.subscription_expiry });
    }
    setForm(null); await reload();
  };
  return (
    <View>
      <Header title="المدفوعات" sub="الاشتراكات الشهرية والمتأخرات وتنبيهات الانتهاء" />
      <View style={s.grid}>
        {[['إيرادات هذا الشهر', money(monthTotal)], ['إجمالي المتبقي', money(remaining)],
          ['طلاب عليهم متأخرات', num(data.students.filter((x: any) => Number(x.remaining_amount) > 0).length)],
          ['اشتراكات غير مسددة', num(data.students.filter((x: any) => x.subscription_status !== 'paid').length)]].map(([t, v]) => (
          <View key={t} style={s.statCard}><Text style={s.muted}>{t}</Text><Text style={s.statValue}>{v}</Text></View>
        ))}
      </View>
      <Btn title="تسجيل دفعة" onPress={() => setForm({})} />
      <Text style={s.h2}>آخر المدفوعات</Text>
      {data.payments.length === 0 && <Empty text="لا توجد مدفوعات مسجلة بعد" />}
      {data.payments.map((p: any) => (
        <View key={p.id} style={[s.card, s.rowBetween]}>
          <View><Text style={s.cardTitle}>{p.student_name || 'طالب'}</Text>
            <Text style={s.muted}>{p.payment_date}{p.method ? ` · ${p.method}` : ''}</Text></View>
          <Text style={{ color: GREEN, fontWeight: 'bold' }}>{money(p.amount)}</Text>
        </View>
      ))}
      <PaymentFormModal value={form} students={data.students} onClose={() => setForm(null)} onSave={save} />
    </View>
  );
}

function PaymentFormModal({ value, students, onClose, onSave }: any) {
  const [v, setV] = useState<any>({});
  useEffect(() => { if (value) setV({ payment_date: new Date().toISOString().slice(0, 10), ...value }); }, [value]);
  if (!value) return null;
  const set = (k: string, val: any) => setV((p: any) => ({ ...p, [k]: val }));
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff', padding: 16 }}>
        <ScrollView>
          <Text style={s.h1}>تسجيل دفعة</Text>
          <Text style={s.label}>الطالب</Text>
          <View style={s.rowWrap}>
            {students.map((x: any) => (
              <Pressable key={x.id} style={[s.chip, v.student_id === x.id && s.chipActive]} onPress={() => set('student_id', x.id)}>
                <Text style={v.student_id === x.id ? { color: '#fff' } : {}}>{x.full_name}</Text>
              </Pressable>
            ))}
          </View>
          <Field label="المبلغ المدفوع" value={String(v.amount ?? '')} onChange={(t: string) => set('amount', t)} keyboard="numeric" />
          <Field label="تاريخ الدفع" value={v.payment_date} onChange={(t: string) => set('payment_date', t)} />
          <Field label="تاريخ انتهاء الاشتراك" value={v.expiry_date} onChange={(t: string) => set('expiry_date', t)} />
          <Field label="طريقة الدفع" value={v.method} onChange={(t: string) => set('method', t)} />
          <Btn title="حفظ" onPress={() => onSave(v)} />
          <Btn title="إلغاء" outline onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Reports({ data }: any) {
  const [tab, setTab] = useState('attendance');
  const studentById: any = {}; data.students.forEach((x: any) => { studentById[x.id] = x; });
  const groupName = (id: string) => data.groups.find((g: any) => g.id === id)?.name || '—';
  let rows: string[] = [];
  if (tab === 'attendance') rows = data.attendance.map((a: any) =>
    `${a.date || ''} · ${studentById[a.student_id]?.full_name || '—'} · ${groupName(a.group_id)} · ${a.status === 'present' ? 'حاضر' : 'غائب'} · ${a.method === 'manual' ? 'يدوي' : 'QR'}`);
  if (tab === 'payments') rows = data.payments.map((p: any) =>
    `${p.payment_date || ''} · ${p.student_name || studentById[p.student_id]?.full_name || '—'} · ${money(p.amount)}`);
  if (tab === 'exams') rows = data.results.map((r: any) =>
    `${r.exam_name || 'امتحان'} · ${studentById[r.student_id]?.full_name || '—'} · ${num(r.score)} (${num(r.percentage)}٪) · الترتيب ${num(r.rank)}`);
  if (tab === 'top') {
    const by: any = {};
    data.results.forEach((r: any) => { (by[r.student_id] = by[r.student_id] || []).push(Number(r.percentage || 0)); });
    rows = Object.entries(by).map(([id, pcts]: any) => ({ s: studentById[id], avg: pcts.reduce((a: number, b: number) => a + b, 0) / pcts.length }))
      .filter((r: any) => r.s).sort((a: any, b: any) => b.avg - a.avg).slice(0, 20)
      .map((r: any, i: number) => `${num(i + 1)}. ${r.s.full_name} — متوسط ${num(Math.round(r.avg * 10) / 10)}٪`);
  }
  if (tab === 'absent') {
    const by: any = {};
    data.attendance.filter((a: any) => a.status === 'absent').forEach((a: any) => { by[a.student_id] = (by[a.student_id] || 0) + 1; });
    rows = Object.entries(by).map(([id, c]: any) => ({ s: studentById[id], c })).filter((r: any) => r.s)
      .sort((a: any, b: any) => b.c - a.c).map((r: any) => `${r.s.full_name} — أيام الغياب ${num(r.c)}`);
  }
  return (
    <View>
      <Header title="التقارير" sub="تقارير الحضور والمدفوعات والامتحانات" />
      <View style={s.rowWrap}>
        {[['attendance', 'الحضور'], ['payments', 'المدفوعات'], ['exams', 'الامتحانات'], ['top', 'أوائل الطلاب'], ['absent', 'الأكثر غياباً']].map(([k, l]) => (
          <Pressable key={k} style={[s.chip, tab === k && s.chipActive]} onPress={() => setTab(k)}>
            <Text style={tab === k ? { color: '#fff' } : {}}>{l}</Text>
          </Pressable>
        ))}
      </View>
      {rows.length === 0 && <Empty text="لا توجد بيانات لهذا التقرير بعد" />}
      {rows.slice(0, 200).map((r, i) => <Text key={i} style={s.listRow}>{r}</Text>)}
    </View>
  );
}

function Notifications({ data }: any) {
  return (
    <View>
      <Header title="الإشعارات" sub="تنبيهات الغياب والاشتراكات والمدفوعات" />
      {data.notifications.length === 0 && <Empty text="لا توجد إشعارات" />}
      {data.notifications.map((n: any) => (
        <View key={n.id} style={s.card}><Text style={s.cardTitle}>{n.title}</Text><Text style={s.muted}>{n.message}</Text></View>
      ))}
    </View>
  );
}

function Settings({ user, isAdmin, onLogout }: any) {
  return (
    <View>
      <Header title="الإعدادات" sub="بيانات الأكاديمية والسكرتارية والنسخ الاحتياطي" />
      {!isAdmin && <View style={s.card}><Text style={s.cardTitle}>هذه الصفحة للمدرس فقط</Text>
        <Text style={s.muted}>حساب السكرتارية لا يمكنه تغيير الإعدادات أو إدارة المستخدمين.</Text></View>}
      <View style={s.card}>
        <Text style={s.cardTitle}>بيانات الأكاديمية</Text>
        <Text style={s.muted}>اسم الأكاديمية: Khedr Academy</Text>
        <Text style={s.muted}>المادة: الأحياء · الصف: الصف الثالث الثانوي</Text>
        <Text style={s.muted}>الحساب الحالي: {user?.full_name || user?.email || ''} ({isAdmin ? 'المعلم — أدمن' : 'سكرتارية'})</Text>
      </View>
      <Btn title="تسجيل الخروج" danger onPress={onLogout} />
    </View>
  );
}

function Header({ title, sub }: any) {
  return <View style={{ marginBottom: 12 }}><Text style={s.h1}>{title}</Text>{sub ? <Text style={s.muted}>{sub}</Text> : null}</View>;
}
function Empty({ text }: any) {
  return <View style={[s.card, { alignItems: 'center', paddingVertical: 28 }]}><Text style={s.muted}>{text}</Text></View>;
}
function Badge({ text }: any) {
  return <View style={s.badge}><Text style={{ color: DARK, fontWeight: 'bold', fontSize: 12 }}>{text}</Text></View>;
}
function Btn({ title, onPress, outline, danger, small, disabled }: any) {
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={[s.btn, small && s.btnSmall, outline && s.btnOutline, danger && { backgroundColor: RED }, disabled && { opacity: 0.5 }]}>
      <Text style={[s.btnText, outline && { color: GREEN }]}>{title}</Text>
    </Pressable>
  );
}
function Field({ label, value, onChange, secure, keyboard }: any) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput style={[s.input, { marginBottom: 0 }]} value={value ?? ''} onChangeText={onChange}
        secureTextEntry={secure} keyboardType={keyboard || 'default'} autoCapitalize="none" />
    </View>
  );
}

const WEEKDAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
function PickerShell({ label, display, children }: any) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={s.label}>{label}</Text>
      <Pressable style={[s.input, { marginBottom: 0, justifyContent: 'center' }]} onPress={() => setOpen(true)}>
        <Text style={{ textAlign: 'right', color: display ? '#111827' : '#9ca3af' }}>{display || 'اضغط للاختيار'}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={s.pickerBackdrop}>
          <View style={s.pickerSheet}>
            <Text style={s.h2}>{label}</Text>
            <ScrollView style={{ maxHeight: 420 }}>{typeof children === 'function' ? children(() => setOpen(false)) : children}</ScrollView>
            <Btn title="تم" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}
function TimeField({ label, value, onChange }: any) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value || ''));
  const hour24 = m ? Number(m[1]) : 16, minute = m ? Number(m[2]) : 0;
  const set = (h: number, min: number) => onChange(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  const display = value ? `${hour24 % 12 || 12}:${String(minute).padStart(2, '0')} ${hour24 >= 12 ? 'مساءً' : 'صباحاً'}` : '';
  return (
    <PickerShell label={label} display={display}>
      {() => (<>
        <Text style={s.label}>الساعة</Text>
        <View style={s.rowWrap}>{Array.from({ length: 24 }, (_, h) => (
          <Pressable key={h} style={[s.chip, hour24 === h && s.chipActive]} onPress={() => set(h, minute)}>
            <Text style={hour24 === h ? { color: '#fff' } : {}}>{h % 12 || 12} {h >= 12 ? 'م' : 'ص'}</Text>
          </Pressable>))}</View>
        <Text style={s.label}>الدقائق</Text>
        <View style={s.rowWrap}>{[0, 15, 30, 45].map((min) => (
          <Pressable key={min} style={[s.chip, minute === min && s.chipActive]} onPress={() => set(hour24, min)}>
            <Text style={minute === min ? { color: '#fff' } : {}}>{String(min).padStart(2, '0')}</Text>
          </Pressable>))}</View>
      </>)}
    </PickerShell>
  );
}
function DateField({ label, value, onChange }: any) {
  const base = new Date(); base.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 90 }, (_, i) => { const d = new Date(base); d.setDate(d.getDate() + i - 7); return d; });
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return (
    <PickerShell label={label} display={value}>
      {(close: any) => (<View style={s.rowWrap}>{days.map((d) => { const v = iso(d); return (
        <Pressable key={v} style={[s.chip, value === v && s.chipActive]} onPress={() => { onChange(v); close(); }}>
          <Text style={value === v ? { color: '#fff' } : {}}>{WEEKDAYS[(d.getDay() + 1) % 7]} {d.getDate()}/{d.getMonth() + 1}</Text>
        </Pressable>); })}</View>)}
    </PickerShell>
  );
}
function DaysField({ label, value, onChange }: any) {
  const selected = Array.isArray(value) ? value : String(value || '').split(/\s*[-،,]\s*/).filter(Boolean);
  const toggle = (d: string) => onChange((selected.includes(d) ? selected.filter((x: string) => x !== d) : [...selected, d]).join(' - '));
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={s.label}>{label}</Text>
      <View style={s.rowWrap}>{WEEKDAYS.map((d) => (
        <Pressable key={d} style={[s.chip, selected.includes(d) && s.chipActive]} onPress={() => toggle(d)}>
          <Text style={selected.includes(d) ? { color: '#fff' } : {}}>{d}</Text>
        </Pressable>))}</View>
    </View>
  );
}

function FormModal({ visible, title, initial, fields, onClose, onSave }: any) {
  const [v, setV] = useState<any>({});
  useEffect(() => { if (initial) setV(initial); }, [initial]);
  if (!visible) return null;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff', padding: 16 }}>
        <ScrollView>
          <Text style={s.h1}>{title}</Text>
          {fields.map(([k, label, kb]: any) => kb === 'time' ? (
            <TimeField key={k} label={label} value={v[k]} onChange={(t: string) => setV((p: any) => ({ ...p, [k]: t }))} />
          ) : kb === 'date' ? (
            <DateField key={k} label={label} value={v[k]} onChange={(t: string) => setV((p: any) => ({ ...p, [k]: t }))} />
          ) : kb === 'days' ? (
            <DaysField key={k} label={label} value={v[k]} onChange={(t: string) => setV((p: any) => ({ ...p, [k]: t }))} />
          ) : (
            <Field key={k} label={label} value={String(v[k] ?? '')} keyboard={kb}
              onChange={(t: string) => setV((p: any) => ({ ...p, [k]: t }))} />
          ))}
          <Btn title="حفظ" onPress={() => onSave(v)} />
          <Btn title="إلغاء" outline onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topbar: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
  brand: { fontSize: 20, fontWeight: 'bold', color: DARK },
  brandSub: { color: '#6b7280', fontSize: 12 },
  tabs: { backgroundColor: '#fff', maxHeight: 52, borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#eef2f1', alignSelf: 'center' },
  tabActive: { backgroundColor: GREEN },
  tabText: { fontWeight: 'bold', color: '#374151' },
  h1: { fontSize: 24, fontWeight: 'bold', color: '#111827' },
  h2: { fontSize: 17, fontWeight: 'bold', color: '#111827', marginTop: 18, marginBottom: 8 },
  muted: { color: '#6b7280', marginTop: 2 },
  label: { fontWeight: 'bold', color: '#374151', marginBottom: 4, fontSize: 13 },
  link: { color: GREEN, fontWeight: 'bold', marginVertical: 6 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#d1d5db', borderRadius: 12, paddingHorizontal: 12, height: 46, marginBottom: 12, textAlign: 'right' },
  btn: { backgroundColor: GREEN, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', marginVertical: 5 },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 12 },
  btnOutline: { backgroundColor: '#fff', borderWidth: 1, borderColor: GREEN },
  btnText: { color: '#fff', fontWeight: 'bold' },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 16, padding: 14, marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#111827' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  statCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 16, padding: 14, width: '48%' },
  statValue: { fontSize: 22, fontWeight: 'bold', color: DARK, marginTop: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6 },
  chip: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#fff' },
  chipActive: { backgroundColor: GREEN, borderColor: GREEN },
  badge: { backgroundColor: '#d1fae5', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  listRow: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, padding: 12, marginBottom: 8 },
  loginCard: { backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: '#e5e7eb', padding: 22, width: '100%', maxWidth: 420 },
  logo: { width: 96, height: 96, alignSelf: 'center', borderRadius: 24, marginBottom: 8 },
  logoSmall: { width: 44, height: 44, borderRadius: 12 },
  loginTitle: { fontSize: 28, fontWeight: 'bold', color: DARK, textAlign: 'center' },
  banner: { position: 'absolute', bottom: 70, left: 16, right: 16, borderRadius: 16, padding: 14 },
  barcodePage: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 16, padding: 10, marginVertical: 12 },
  barcodeHead: { textAlign: 'center', fontWeight: 'bold', color: DARK, fontSize: 15, marginBottom: 8 },
  barcodeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  barcodeCell: { width: '11.8%', borderWidth: 1, borderStyle: 'dashed', borderColor: '#9ca3af', borderRadius: 6, paddingVertical: 3, alignItems: 'center' },
  barcodeName: { fontSize: 7, fontWeight: 'bold', marginTop: 2 },
  barcodeCode: { fontSize: 7, color: '#374151' },
  studentBarcodeCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#d1fae5', borderRadius: 16, padding: 18, alignItems: 'center', alignSelf: 'center' },
  studentBarcodeLogo: { width: 52, height: 52, borderRadius: 12, marginBottom: 4 },
  studentBarcodeAcademy: { fontWeight: 'bold', color: DARK, fontSize: 16, marginBottom: 10 },
  studentBarcodeName: { fontWeight: 'bold', color: '#111827', fontSize: 17, marginTop: 10, textAlign: 'center' },
  studentBarcodeCode: { color: '#374151', fontSize: 15, fontFamily: 'monospace', marginTop: 2 },
  barcodeDlBtn: { backgroundColor: '#ecfdf5', borderWidth: 1, borderColor: GREEN, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, marginTop: 4 },
  pickerBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  pickerSheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: '85%' },
  barcodeDlText: { color: DARK, fontWeight: 'bold', fontSize: 11 },
});
