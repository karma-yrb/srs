/**
 * Config Expo dynamique : embarque les EXPO_PUBLIC_* dans `extra`
 * pour Constants.expoConfig (en plus de l’inline Metro de process.env).
 * Les secrets CI / .env* alimentent process.env au moment du `expo export`.
 */
module.exports = ({ config }) => {
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

  return {
    ...config,
    extra: {
      ...(config.extra ?? {}),
      supabaseUrl,
      supabaseAnonKey,
    },
  };
};
