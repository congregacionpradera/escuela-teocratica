/* Conexión con la base de datos compartida (Supabase).
   La clave "publishable" está hecha para ir dentro de la app: la seguridad la pone la base de datos.
   Nunca pongas aquí la clave secreta (sb_secret_...).
   activa: false → la app usa la clave y los datos cifrados de siempre.
   activa: true  → cada superintendente entra con su correo y contraseña, y todo se guarda en la nube. */
window.ETP_NUBE = {
  url: "https://puadsjtwiwedbymcogxy.supabase.co",
  key: "sb_publishable_CFcvdSNudgVJvYPufp-49w_MhOUuiCA",
  activa: false
};
