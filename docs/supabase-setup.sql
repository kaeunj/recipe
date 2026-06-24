-- ================================================================
-- My Recipe Book — Supabase 초기 설정 SQL
-- 실행 위치: Supabase 대시보드 > SQL Editor
-- 실행 순서: STEP 1 → STEP 2 → (대시보드에서 버킷 생성) → STEP 4
-- DROP TABLE 사용 안 함 / 기존 데이터 삭제 없음
-- ================================================================


-- ================================================================
-- STEP 1: 테이블 생성
-- ================================================================


-- ────────────────────────────────────────────────────────────────
-- 1-A. profiles 테이블
-- ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.profiles (
  id          uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email       text,
  nickname    text,
  avatar_url  text,
  created_at  timestamp with time zone DEFAULT now() NOT NULL,
  updated_at  timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.profiles IS '사용자 공개 프로필 (auth.users 1:1)';


-- ────────────────────────────────────────────────────────────────
-- 1-B. recipes 테이블
-- ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.recipes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title       text NOT NULL,
  description text,
  category    text,
  ingredients text,
  steps       text,
  memo        text,
  image_url   text,
  image_path  text,
  is_shared   boolean DEFAULT false NOT NULL,
  share_slug  text UNIQUE,
  created_at  timestamp with time zone DEFAULT now() NOT NULL,
  updated_at  timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE  public.recipes               IS '레시피 데이터';
COMMENT ON COLUMN public.recipes.steps         IS 'JSON 문자열 배열 — recipe.js 에서 JSON.stringify/parse 처리';
COMMENT ON COLUMN public.recipes.image_path    IS 'Supabase Storage 버킷 내 상대 경로 (userId/timestamp-name.ext)';
COMMENT ON COLUMN public.recipes.share_slug    IS '공개 공유 URL slug — is_shared=true 설정 시 생성';


-- ────────────────────────────────────────────────────────────────
-- 1-C. 신규 회원가입 시 profiles 자동 생성
-- ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, nickname)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();


-- ────────────────────────────────────────────────────────────────
-- 1-D. updated_at 자동 갱신 트리거
-- ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_updated_at ON public.profiles;
CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS recipes_updated_at ON public.recipes;
CREATE TRIGGER recipes_updated_at
  BEFORE UPDATE ON public.recipes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();


-- ────────────────────────────────────────────────────────────────
-- 1-E. Data API 권한 부여
-- ────────────────────────────────────────────────────────────────
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recipes  TO authenticated;
GRANT SELECT ON public.recipes TO anon;


-- ================================================================
-- STEP 2: RLS 활성화 및 정책 설정
-- ================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes  ENABLE ROW LEVEL SECURITY;


-- ────────────────────────────────────────────────────────────────
-- 2-A. profiles RLS 정책
-- ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING  ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);


-- ────────────────────────────────────────────────────────────────
-- 2-B. recipes RLS 정책
-- ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "recipes_select_own" ON public.recipes;
CREATE POLICY "recipes_select_own"
  ON public.recipes FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "recipes_select_shared" ON public.recipes;
CREATE POLICY "recipes_select_shared"
  ON public.recipes FOR SELECT
  TO anon, authenticated
  USING (is_shared = true);

DROP POLICY IF EXISTS "recipes_insert_own" ON public.recipes;
CREATE POLICY "recipes_insert_own"
  ON public.recipes FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "recipes_update_own" ON public.recipes;
CREATE POLICY "recipes_update_own"
  ON public.recipes FOR UPDATE
  TO authenticated
  USING  ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "recipes_delete_own" ON public.recipes;
CREATE POLICY "recipes_delete_own"
  ON public.recipes FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);


-- ================================================================
-- STEP 3: Storage 버킷 생성 — 대시보드에서 직접 합니다.
-- Storage > New bucket > 이름: recipe-images > Public 체크 > 생성
-- ================================================================


-- ================================================================
-- STEP 4: Storage 정책 설정 (버킷 생성 후 실행)
-- ================================================================

DROP POLICY IF EXISTS "storage_insert_own" ON storage.objects;
CREATE POLICY "storage_insert_own"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'recipe-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS "storage_select_public" ON storage.objects;
CREATE POLICY "storage_select_public"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'recipe-images');

DROP POLICY IF EXISTS "storage_update_own" ON storage.objects;
CREATE POLICY "storage_update_own"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'recipe-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS "storage_delete_own" ON storage.objects;
CREATE POLICY "storage_delete_own"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'recipe-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );
