/**
 * API client for sign-in, registration, password reset and the profile; the token itself is handled in api.ts.
 */
import { clearSession, get, getAccessToken, isDemoMode, normalizeTokenResponse, patch, post, setAccessToken } from './api';
import { User, LoginCredentials, RegisterData, AuthResponse } from '../types/user.types';

type BackendUser = Partial<User> & {
  firstName?: string;
  lastName?: string;
  fullName?: string;
  role?: string;
  avatarUrl?: string;
  phoneNumber?: string;
};

type BackendAuthResponse = Partial<AuthResponse> & {
  access_token?: string;
  refresh_token?: string;
  user: BackendUser;
};

type ApiEnvelope<T> = T | { data: T };

const unwrapData = <T>(response: ApiEnvelope<T>): T => {
  if (response && typeof response === 'object' && 'data' in response) {
    return response.data;
  }

  return response;
};

const normalizeRole = (role: string) => (role === 'organization_admin' ? 'admin' : role);

const normalizeUser = (user: BackendUser): User => {
  const primaryRole = user.role || user.roles?.[0] || 'user';
  const roles = Array.from(new Set([normalizeRole(primaryRole), ...(user.roles || []).map(normalizeRole)]));

  return {
    id: user.id || '',
    email: user.email || '',
    name: user.name || user.fullName || [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || 'User',
    avatar: user.avatar || user.avatarUrl,
    phone: user.phone || user.phoneNumber,
    roles: roles as User['roles'],
    permissions: user.permissions || [],
    organizationId: user.organizationId,
    organization: user.organization,
    language: user.language || undefined,
    isActive: user.isActive ?? true,
    needsEmailConfirmation: user.needsEmailConfirmation ?? false,
    lastLogin: user.lastLogin ? new Date(user.lastLogin) : undefined,
    createdAt: user.createdAt ? new Date(user.createdAt) : new Date(),
    updatedAt: user.updatedAt ? new Date(user.updatedAt) : new Date(),
  };
};

const normalizeAuthResponse = (response: ApiEnvelope<BackendAuthResponse>): AuthResponse => {
  const data = unwrapData(response);

  return {
    token: data.token || data.access_token || '',
    refreshToken: data.refreshToken || data.refresh_token || '',
    user: normalizeUser(data.user),
  };
};

const toBackendRegisterPayload = (data: RegisterData) => {
  const [firstName, ...rest] = data.name.trim().split(/\s+/);

  return {
    firstName: firstName || data.name,
    lastName: rest.join(' ') || 'User',
    email: data.email,
    password: data.password,
    organizationName: data.organizationName || `${data.name} Organization`,
    phone: data.phone,
  };
};

export const authService = {
  // Нэвтрэх
  login: async (credentials: LoginCredentials): Promise<AuthResponse> => {
    return normalizeAuthResponse(await post<ApiEnvelope<BackendAuthResponse>>('/auth/login', credentials));
  },

  // Бүртгүүлэх
  register: async (data: RegisterData): Promise<AuthResponse> => {
    return normalizeAuthResponse(
      await post<ApiEnvelope<BackendAuthResponse>>('/auth/register', toBackendRegisterPayload(data)),
    );
  },

  // Гарах
  logout: async (): Promise<void> => {
    // Signed in to a real server, so it can drop the refresh cookie it set.
    // The demo workspace has nothing on a server to end.
    if (getAccessToken() && !isDemoMode()) {
      try {
        await post('/auth/logout', {});
      } catch (error) {
        console.error('Logout error:', error);
      }
    }

    clearSession();
  },

  // Token шинэчлэх
  refreshToken: async (refreshToken: string): Promise<AuthResponse> => {
    return normalizeAuthResponse(await post<ApiEnvelope<BackendAuthResponse>>('/auth/refresh', { refreshToken }));
  },

  // Өөрийн мэдээлэл авах
  getMe: async (): Promise<User> => {
    return normalizeUser(unwrapData(await get<ApiEnvelope<BackendUser>>('/auth/me')));
  },

  // Нууц үг солих
  changePassword: async (data: {
    currentPassword: string;
    newPassword: string;
  }): Promise<void> => {
    // Every token issued under the old password has just ended, this tab's too: go on with the one that came back.
    const { token } = normalizeTokenResponse(await post('/auth/change-password', data));
    if (token) setAccessToken(token);
  },

  // Бусад төхөөрөмжөөс гарах
  logoutOthers: async (): Promise<void> => {
    // This tab's token ended with the rest: go on with the one that came back.
    const { token } = normalizeTokenResponse(await post('/auth/logout-others', {}));
    if (token) setAccessToken(token);
  },

  // Нууц үг мартсан
  forgotPassword: async (email: string): Promise<void> => {
    return await post('/auth/forgot-password', { email });
  },

  // Нууц үг шинэчлэх
  resetPassword: async (data: {
    token: string;
    password: string;
  }): Promise<void> => {
    return await post('/auth/reset-password', data);
  },

  // Нэвтрэх и-мэйл хаягаа солих
  changeEmail: async (data: { currentPassword: string; email: string }): Promise<void> => {
    await post('/auth/change-email', data);
  },

  // И-мэйл хаягаа захидлын холбоосоор баталгаажуулах
  confirmEmail: async (token: string): Promise<void> => {
    await post('/auth/confirm-email', { token });
  },

  // Баталгаажуулах захидлыг дахин авах; илгээгдсэн эсэхийг хариулна
  resendEmailConfirmation: async (): Promise<boolean> => {
    const answer = unwrapData(await post<ApiEnvelope<{ sent: boolean }>>('/auth/confirm-email/resend', {}));
    return answer.sent;
  },

  // Урилгын холбоосоор орж ирсэн хүний нэр, эрхийг урьдчилан харах
  previewInvitation: async (token: string): Promise<{ email: string; role: string; firstName?: string | null; lastName?: string | null }> => {
    return await get(`/auth/invitations/token/${encodeURIComponent(token)}`);
  },

  // Урилгыг хүлээн авч нууц үгээ тохируулах
  acceptInvitation: async (
    token: string,
    data: { firstName: string; lastName: string; password: string },
  ): Promise<void> => {
    return await post(`/auth/invitations/token/${encodeURIComponent(token)}/accept`, data);
  },

  // Өөрийн нэр, утас, хэлийг засах
  updateOwnProfile: async (data: {
    firstName?: string;
    lastName?: string;
    phone?: string;
    language?: string;
  }): Promise<void> => {
    return await patch('/users/profile/me', data);
  },

  /**
   * FR-21: asks the organization's administrators to delete the signed-in
   * person's account (backend/src/operations/account.controller.ts). Nothing
   * is deleted here; each administrator gets a notification that links to the
   * user list. `administratorsTold` is 0 when there is nobody else to ask -
   * the only administrator asking about their own account.
   */
  requestAccountDeletion: async (): Promise<{ requested: boolean; administratorsTold: number }> => {
    return await post('/account/deletion-request');
  },

  // Session шалгах
  validateSession: async (): Promise<boolean> => {
    try {
      await get('/auth/me');
      return true;
    } catch {
      return false;
    }
  },
};
