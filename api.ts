import AsyncStorage from '@react-native-async-storage/async-storage';

export const APP_ID = '6b22b951e1bbd2019ef024f0';
const BASE = `https://app.base44.com/api/apps/${APP_ID}`;
let token: string | null = null;

export async function loadToken() {
  token = await AsyncStorage.getItem('b44_token');
  return token;
}
async function req(path: string, opts: any = {}) {
  const r = await fetch(BASE + path, {
    method: opts.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || data?.detail || `خطأ ${r.status}`);
  return data;
}
export const auth = {
  async login(email: string, password: string) {
    const d = await req('/auth/login', { method: 'POST', body: { email, password } });
    if (d.access_token) {
      token = d.access_token;
      await AsyncStorage.setItem('b44_token', token!);
    }
    return d;
  },
  async resetPassword(email: string) {
    return req('/auth/reset-password-request', { method: 'POST', body: { email } });
  },
  async me() { return req('/entities/User/me'); },
  async logout() { token = null; await AsyncStorage.removeItem('b44_token'); },
};
export function entity(name: string) {
  const p = `/entities/${name}`;
  return {
    list: async (): Promise<any[]> => { const d = await req(p); return Array.isArray(d) ? d : d.items || []; },
    create: (body: any) => req(p, { method: 'POST', body }),
    update: (id: string, body: any) => req(`${p}/${id}`, { method: 'PUT', body }),
    remove: (id: string) => req(`${p}/${id}`, { method: 'DELETE' }),
  };
}
export const money = (v: any) => `${Number(v || 0).toLocaleString('ar-EG')} ج.م`;
export const num = (v: any) => Number(v || 0).toLocaleString('ar-EG');
export const statusLabel = (s: string) =>
  s === 'paid' ? 'مدفوع' : s === 'partially_paid' || s === 'partial' ? 'مدفوع جزئياً' : 'غير مدفوع';
export const whatsappLink = (phone: string, msg: string) => {
  const d = String(phone || '').replace(/\D/g, '');
  const n = d.startsWith('20') ? d : `20${d.replace(/^0/, '')}`;
  return `https://wa.me/${n}?text=${encodeURIComponent(msg)}`;
};
export const absenceMessage = (name: string) =>
  `السلام عليكم، نحيطكم علمًا بأن الطالب ${name} لم يحضر حصة اليوم. يرجى التواصل مع إدارة Khedr Academy إذا كان هناك عذر. شكرًا لكم.`;
