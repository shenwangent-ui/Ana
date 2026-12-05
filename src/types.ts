export interface UserProfile {
  id: string;
  email: string;
  username: string;
  displayName: string;
  phone: string;
  avatarUrl: string;
  bio: string;
  createdAt: number;
}

export interface ConnectedApp {
  client_id: string;
  name: string;
  platform_type: 'web' | 'mobile' | 'multi';
  accent_color: string;
  scope: string;
  last_used_at: number;
}

export interface SessionItem {
  id: string;
  device_label: string;
  created_at: number;
  expires_at: number;
}

export interface OAuthClient {
  id: string;
  ownerUserId: string | null;
  name: string;
  description: string;
  platformType: 'web' | 'mobile' | 'multi';
  appScheme: string;
  redirectUris: string[];
  allowedScopes: string[];
  accentColor: string;
  isPublicPkce: boolean;
  isSystemDemo: boolean;
  isVerified: boolean;
  createdAt: number;
}

export interface OAuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
  id_token: string;
  user: {
    iss: string;
    sub: string;
    aud: string;
    name?: string;
    preferred_username?: string;
    picture?: string;
    bio?: string;
    email?: string;
    email_verified?: boolean;
    phone_number?: string;
  };
}

export const PRESET_AVATARS = [
  {
    id: 'portrait_1',
    label: 'โปรไฟล์ 1',
    url: '/src/assets/images/avatar_portrait_one_1796456357022.jpg',
  },
  {
    id: 'portrait_2',
    label: 'โปรไฟล์ 2',
    url: '/src/assets/images/avatar_portrait_two_1796456357406.jpg',
  },
  {
    id: 'portrait_3',
    label: 'โปรไฟล์ 3',
    url: '/src/assets/images/avatar_portrait_three_1796456358214.jpg',
  },
];

export const SCOPE_LABELS: Record<string, { title: string; detail: string }> = {
  openid: { title: 'รหัสประจำตัวสากล (OpenID)', detail: 'ยืนยันตัวตนข้ามแพลตฟอร์มอย่างปลอดภัย' },
  profile: { title: 'ชื่อและรูปโปรไฟล์', detail: 'ชื่อที่แสดง ชื่อผู้ใช้ และรูปภาพประจำตัว' },
  email: { title: 'ที่อยู่อีเมล', detail: 'อีเมลที่ยืนยันแล้วสำหรับการเข้าสู่ระบบ' },
  phone: { title: 'หมายเลขโทรศัพท์', detail: 'เบอร์ติดต่อที่บันทึกไว้ในบัญชีของคุณ' },
};
