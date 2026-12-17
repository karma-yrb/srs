# Setup Supabase (SRS)

Sync multi-appareils style **monepargne** : auth magic link / OTP email, une ligne `app_snapshots` (JSONB) par utilisateur, **RLS** par `user_id`.

Guide pas à pas détaillé (compte déjà existant) : voir le document Project  
`docs/guide-supabase-srs.md` dans le store du Project « Suivi remboursements santé ».

## Résumé

1. Créer un projet Supabase dédié SRS.
2. Auth → Email activé ; Site URL + Redirect URLs vers `https://karma-yrb.github.io/srs/**` et localhost.
3. Exécuter [`supabase-app-snapshots.sql`](./supabase-app-snapshots.sql) dans le SQL Editor.
4. Copier **Project URL** + clé **anon** / **publishable** (jamais `service_role`).
   L’URL doit être `https://<ref>.supabase.co` **sans** suffixe `/rest/v1`.
5. Local : `.env.local` depuis [`.env.example`](../.env.example).
6. Pages : secrets Actions `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

## Variables

| Variable | Où |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | `.env.local` + secret GitHub Actions (+ `app.config.js` → `extra`) |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | idem |

Sans ces variables, l’app reste **local-first** (`localStorage` clé `srs.v1`) ; l’UI Sync l’indique clairement (Profils → Sync multi-appareils).

## Modèle de données syncé

Snapshot versionné (`schemaVersion: 1`) : bénéficiaires, soins, CPAM, mutuelle, virements, lots / lignes **minimisées** (pas de `rawText` ni fichiers). Last-write-wins via upsert sur `user_id`.

Avant chaque push, l’app lit `updated_at` remote :
- s’il est **plus récent** et qu’il n’y a **pas** de mutations locales non syncées → **recharge le remote** + bandeau « conflit » ;
- s’il est **plus récent** mais que le store local est **dirty** (ex. suppression groupée) → **force le push local** (LWW local-first) pour ne pas réintroduire les lignes effacées par un push concurrent obsolète ;
- sinon → upsert normal.

Le push est **sérialisé** et lit toujours le snapshot le plus récent au moment du save (pas la closure du debounce).

## Préférences UI locales (hors snapshot)

Les sections repliables de l’onglet Preuves (`CollapsibleSection`, clés `srs.ui.preuves.*.expanded`) vivent en `localStorage` **par appareil**. Elles ne font **pas** partie du snapshot syncé — ne pas les ajouter à `AppSnapshot` par erreur.
