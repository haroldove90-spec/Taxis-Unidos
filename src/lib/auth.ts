import { supabase, isSupabaseConfigured } from './supabase';

export interface DriverAccountConfig {
  username: string;
  unitNumber: number;
  defaultName: string;
  plate: string;
}

export const DRIVER_ACCOUNTS: Record<string, { password: string; unitNumber: number; defaultName: string; plate: string; phone: string }> = {
  'taxi-1': { password: 'Chevropar#1970', unitNumber: 1, defaultName: 'Chofer Unidad 1', plate: 'TU-101', phone: '5216567926915' },
  'taxi-2': { password: 'Chevropar#1970', unitNumber: 2, defaultName: 'Chofer Unidad 2', plate: 'TU-202', phone: '5216567926915' },
  'taxi-3': { password: 'Chevropar#1970', unitNumber: 3, defaultName: 'Chofer Unidad 3', plate: 'TU-303', phone: '5216567926915' },
  'taxi-4': { password: 'Chevropar#1970', unitNumber: 4, defaultName: 'Chofer Unidad 4', plate: 'TU-404', phone: '5216567926915' },
  'taxi-5': { password: 'Chevropar#1970', unitNumber: 5, defaultName: 'Chofer Unidad 5', plate: 'TU-505', phone: '5216567926915' },
  'taxi-6': { password: 'Chevropar#1970', unitNumber: 6, defaultName: 'Chofer Unidad 6', plate: 'TU-606', phone: '5216567926915' },
  'haroldo90': { password: 'Chevropar#1970', unitNumber: 7, defaultName: 'Haroldo Anguiano', plate: 'TU-707', phone: '5216567926915' },
};

export async function verifyDriverCredentials(
  usernameInput: string,
  passwordInput: string
): Promise<{
  success: boolean;
  unitNumber?: number;
  defaultName?: string;
  plate?: string;
  phone?: string;
  error?: string;
}> {
  const cleanUser = usernameInput.trim().toLowerCase();
  const cleanPass = passwordInput.trim();

  if (!cleanUser) {
    return { success: false, error: 'Ingresa tu usuario de chofer.' };
  }
  if (!cleanPass) {
    return { success: false, error: 'Ingresa tu contraseña.' };
  }

  const localAccount = DRIVER_ACCOUNTS[cleanUser];

  // 1. Supabase driver_accounts check (has live phone and custom full name)
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('driver_accounts')
        .select('*')
        .eq('username', cleanUser)
        .maybeSingle();

      if (!error && data) {
        if (data.password === cleanPass) {
          return {
            success: true,
            unitNumber: data.unit_number,
            defaultName: data.full_name || `Chofer Unidad ${data.unit_number}`,
            plate: data.plate || `TU-${data.unit_number}0${data.unit_number}`,
            phone: data.whatsapp_phone?.trim() || localAccount?.phone || '5216567926915',
          };
        } else {
          return { success: false, error: 'Contraseña incorrecta. Verifica tu clave.' };
        }
      }
    } catch {
      // fallback to local credentials
    }
  }

  // 2. Local accounts check
  if (localAccount) {
    if (cleanPass === localAccount.password) {
      return {
        success: true,
        unitNumber: localAccount.unitNumber,
        defaultName: localAccount.defaultName,
        plate: localAccount.plate,
        phone: localAccount.phone || '5216567926915',
      };
    } else {
      return { success: false, error: 'Contraseña incorrecta. Verifica tu clave.' };
    }
  }

  return {
    success: false,
    error: 'Usuario no reconocido. Utiliza: taxi-1 a taxi-6 o haroldo90.',
  };
}
