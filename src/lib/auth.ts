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
  avatarUrl?: string;
  taxiPhotoUrl?: string;
  platePhotoUrl?: string;
  inePhotoUrl?: string;
  licensePhotoUrl?: string;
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

  // 1. Supabase driver_accounts check (has live phone, photos and custom full name)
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
            avatarUrl: data.avatar_url || undefined,
            taxiPhotoUrl: data.taxi_photo_url || undefined,
            platePhotoUrl: data.plate_photo_url || undefined,
            inePhotoUrl: data.ine_photo_url || undefined,
            licensePhotoUrl: data.license_photo_url || undefined,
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
    error: 'Usuario no reconocido. Utiliza tu usuario registrado o regístrate como nuevo chofer.',
  };
}

export interface RegisterDriverPayload {
  username: string;
  password: string;
  unitNumber: number;
  fullName: string;
  phone: string;
  plate: string;
  avatarUrl?: string;
  taxiPhotoUrl?: string;
  platePhotoUrl?: string;
  inePhotoUrl?: string;
  licensePhotoUrl?: string;
}

export async function registerDriverAccount(
  payload: RegisterDriverPayload
): Promise<{ success: boolean; error?: string }> {
  const username = payload.username.trim().toLowerCase();
  const password = payload.password.trim();
  const fullName = payload.fullName.trim();
  const phone = payload.phone.trim();
  const plate = payload.plate.trim().toUpperCase();
  const unitNumber = Number(payload.unitNumber);

  if (!username || username.length < 3) {
    return { success: false, error: 'El nombre de usuario debe tener al menos 3 caracteres.' };
  }
  if (!password || password.length < 4) {
    return { success: false, error: 'La contraseña debe tener al menos 4 caracteres.' };
  }
  if (!fullName) {
    return { success: false, error: 'Por favor ingresa tu nombre completo.' };
  }
  if (!phone) {
    return { success: false, error: 'Por favor ingresa tu teléfono celular / WhatsApp.' };
  }
  if (!unitNumber || unitNumber < 1 || unitNumber > 25) {
    return { success: false, error: 'El número de unidad debe ser entre 1 y 25.' };
  }
  if (!plate) {
    return { success: false, error: 'Por favor ingresa las placas oficiales de tu taxi.' };
  }

  if (isSupabaseConfigured) {
    try {
      // Verificar si el usuario ya existe
      const { data: existingUser } = await supabase
        .from('driver_accounts')
        .select('username')
        .eq('username', username)
        .maybeSingle();

      if (existingUser) {
        return { success: false, error: `El usuario "${username}" ya está registrado. Elige otro.` };
      }

      // Upsert en units
      await supabase.from('units').upsert({
        unit_number: unitNumber,
        driver_name: fullName,
        driver_phone: phone,
        plate: plate,
        status: 'offline',
        avatar_url: payload.avatarUrl || '',
        taxi_photo_url: payload.taxiPhotoUrl || '',
        plate_photo_url: payload.platePhotoUrl || '',
        updated_at: new Date().toISOString(),
      });

      // Insert en driver_accounts
      const { error: insertError } = await supabase.from('driver_accounts').insert({
        username,
        password,
        unit_number: unitNumber,
        full_name: fullName,
        whatsapp_phone: phone,
        plate: plate,
        avatar_url: payload.avatarUrl || '',
        taxi_photo_url: payload.taxiPhotoUrl || '',
        plate_photo_url: payload.platePhotoUrl || '',
        ine_photo_url: payload.inePhotoUrl || '',
        license_photo_url: payload.licensePhotoUrl || '',
        status: 'approved',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      if (insertError) {
        return { success: false, error: insertError.message || 'Error al guardar cuenta en Supabase.' };
      }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Error al conectar con la base de datos.',
      };
    }
  }

  // Guardar copia local de respaldo
  DRIVER_ACCOUNTS[username] = {
    password,
    unitNumber,
    defaultName: fullName,
    plate,
    phone,
  };

  return { success: true };
}
