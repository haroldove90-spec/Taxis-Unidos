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
  status?: string;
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

  // 1. Supabase driver_accounts check (has live phone, photos, status and custom full name)
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('driver_accounts')
        .select('*')
        .eq('username', cleanUser)
        .maybeSingle();

      if (!error && data) {
        if (data.password === cleanPass) {
          const accountStatus = data.status || 'pending';

          // Verificar si la cuenta ha sido aprobada por Haroldo90
          if (accountStatus === 'pending') {
            return {
              success: false,
              error: 'Tu solicitud de registro está en revisión por la administración. Haroldo90 debe validar tus documentos antes de que puedas iniciar turno.',
            };
          }
          if (accountStatus === 'rejected') {
            return {
              success: false,
              error: 'Tu solicitud de chofer no fue aprobada por la administración. Comunícate con la central de Taxis Unidos.',
            };
          }
          if (accountStatus === 'suspended') {
            return {
              success: false,
              error: 'Tu cuenta ha sido pausada/suspendida temporalmente por la administración. Comunícate con Haroldo90.',
            };
          }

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
            status: accountStatus,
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
        status: 'approved',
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
): Promise<{ success: boolean; error?: string; pendingApproval?: boolean }> {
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

      // Insert en driver_accounts con estado 'pending' (requiere aprobación de Haroldo90)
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
        status: 'pending',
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

  return { success: true, pendingApproval: true };
}

export async function updateDriverAccountStatus(
  username: string,
  newStatus: 'approved' | 'rejected' | 'suspended' | 'pending'
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured) {
    return { success: true };
  }

  try {
    const { data: account, error: fetchErr } = await supabase
      .from('driver_accounts')
      .select('*')
      .eq('username', username)
      .maybeSingle();

    if (fetchErr || !account) {
      return { success: false, error: 'Cuenta de chofer no encontrada.' };
    }

    const { error: updateErr } = await supabase
      .from('driver_accounts')
      .update({
        status: newStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('username', username);

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    // Si es aprobado, asegurar que la unidad esté registrada y sincronizada en units
    if (newStatus === 'approved') {
      await supabase.from('units').upsert({
        unit_number: account.unit_number,
        driver_name: account.full_name,
        driver_phone: account.whatsapp_phone,
        plate: account.plate,
        avatar_url: account.avatar_url || '',
        taxi_photo_url: account.taxi_photo_url || '',
        plate_photo_url: account.plate_photo_url || '',
        status: 'offline',
        updated_at: new Date().toISOString(),
      });
    }

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al actualizar estado en Supabase.',
    };
  }
}
